// Deterministic Bill-Shock Risk Engine & Real Project Manifest Auto-Detector.
// Runs 100% locally in the browser with zero AI key required.
import { estimateComputeCost, estimateLlmCost } from "./estimator.js";

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function detectBillShocks({ workload, selectedCompute, selectedLlm, privateBudgetCapUsd, evalNow }) {
  const alerts = [];

  const cfQuote = estimateComputeCost("cloudflare_workers", workload);
  const awsQuote = estimateComputeCost("aws_lambda", workload);
  const llmQuote = estimateLlmCost(selectedLlm, workload);

  // 1. Wall-Clock I/O Idle Tax
  const ioRatio = workload.avgWallMs / Math.max(0.1, workload.avgCpuMs);
  if (ioRatio >= 5 && awsQuote.ok && cfQuote.ok) {
    const diff = round2(awsQuote.monthlyTotalUsd - cfQuote.monthlyTotalUsd);
    if (diff > 5) {
      alerts.push({
        id: "io_idle_tax",
        severity: selectedCompute === "aws_lambda" ? "CRITICAL" : "INFO",
        title: `Wall-Clock I/O Idle Tax (${ioRatio.toFixed(1)}× wall-to-CPU ratio)`,
        impactMonthlyUsd: diff,
        explanation: `Requests wait ${workload.avgWallMs}ms wall-clock for only ${workload.avgCpuMs}ms active CPU. Wall-clock billing (AWS Lambda $${awsQuote.monthlyTotalUsd.toFixed(2)}/mo) costs $${diff.toFixed(2)}/mo more than Active-CPU edge billing (Cloudflare Workers $${cfQuote.monthlyTotalUsd.toFixed(2)}/mo).`,
        fix: "Keep I/O-bound LLM proxy/API routes on Active-CPU edge runtimes so waiting on upstream AI streams costs $0.",
      });
    }
  }

  // 2. AWS Hidden Egress Tax
  if (workload.monthlyEgressGb > 100) {
    const billableGb = workload.monthlyEgressGb - 100;
    const egressPenalty = round2(billableGb * 0.09);
    alerts.push({
      id: "hidden_egress_tax",
      severity: selectedCompute === "aws_lambda" ? "CRITICAL" : "OPTIMIZATION",
      title: `Outbound Bandwidth Egress Exposure (${workload.monthlyEgressGb} GB/mo)`,
      impactMonthlyUsd: egressPenalty,
      explanation: `Above AWS's 100 GB free tier, ${billableGb.toFixed(0)} GB of outbound data adds $${egressPenalty.toFixed(2)}/mo in AWS egress charges vs $0.00/mo on Cloudflare Workers.`,
      fix: "Serve static assets, JSON catalogs, and streaming responses from zero-egress edge origins.",
    });
  }

  // 3. Uncached Prompt Tax
  if (workload.monthlyInputTokensM >= 15 && workload.cacheHitRatio < 0.25 && llmQuote.ok) {
    const improved = estimateLlmCost(selectedLlm, { ...workload, cacheHitRatio: 0.5 });
    const savings = round2(llmQuote.monthlyTotalUsd - improved.monthlyTotalUsd);
    if (savings >= 1) {
      alerts.push({
        id: "uncached_prompt_tax",
        severity: "WARNING",
        title: `Low Prompt Cache Hit Ratio (${Math.round(workload.cacheHitRatio * 100)}%)`,
        impactMonthlyUsd: savings,
        explanation: `At ${workload.monthlyInputTokensM}M input tokens/mo, raising prompt caching from ${Math.round(workload.cacheHitRatio * 100)}% to 50% saves $${savings.toFixed(2)}/mo on ${llmQuote.providerName}.`,
        fix: "Keep system prompts & tool definitions stable at the start of every request to unlock 50–90% cached input discounts.",
      });
    }
  }

  // 4. Output Token Multiplier Trap
  if (llmQuote.ok && llmQuote.monthlyTotalUsd > 0) {
    const outItem = llmQuote.lineItems.find((i) => i.label.startsWith("Output"));
    const outShare = outItem ? outItem.amountUsd / llmQuote.monthlyTotalUsd : 0;
    if (outShare >= 0.65) {
      alerts.push({
        id: "output_token_multiplier",
        severity: "WARNING",
        title: `Output Tokens Drive ${Math.round(outShare * 100)}% of LLM Spend`,
        impactMonthlyUsd: round2(outItem.amountUsd),
        explanation: `Output tokens cost 4×–5× more than input tokens on most frontier models ($${outItem.amountUsd.toFixed(2)}/mo of your $${llmQuote.monthlyTotalUsd.toFixed(2)}/mo LLM bill).`,
        fix: "Enforce strict max_tokens ceilings and concise structured JSON responses for tool-heavy agent turns.",
      });
    }
  }

  // 5. 2x Surge Budget Breach
  if (
    evalNow &&
    evalNow.selectedMonthlyTotalUsd <= privateBudgetCapUsd &&
    evalNow.surge2xMonthlyTotalUsd > privateBudgetCapUsd
  ) {
    const overrun = round2(evalNow.surge2xMonthlyTotalUsd - privateBudgetCapUsd);
    alerts.push({
      id: "surge_2x_breach",
      severity: "CRITICAL",
      title: `2× Viral Traffic Surge Breaches Private Cap by $${overrun.toFixed(2)}/mo`,
      impactMonthlyUsd: overrun,
      explanation: `Current stack ($${evalNow.selectedMonthlyTotalUsd.toFixed(2)}/mo) fits your $${privateBudgetCapUsd.toFixed(2)} cap today, but a 2× traffic spike hits $${evalNow.surge2xMonthlyTotalUsd.toFixed(2)}/mo.`,
      fix: "Configure per-IP rate limits or switch to a lower-cost tool-calling model (e.g. Claude Haiku / DeepSeek Flash) before launch.",
    });
  }

  const order = { CRITICAL: 0, WARNING: 1, OPTIMIZATION: 2, INFO: 3 };
  alerts.sort((a, b) => (order[a.severity] ?? 9) - (order[b.severity] ?? 9));

  return {
    ok: true,
    alertCount: alerts.length,
    criticalCount: alerts.filter((a) => a.severity === "CRITICAL").length,
    totalPotentialSavingsUsd: round2(
      alerts
        .filter((a) => a.id !== "surge_2x_breach" && a.id !== "output_token_multiplier")
        .reduce((acc, a) => acc + a.impactMonthlyUsd, 0)
    ),
    alerts,
  };
}

export function analyzeProjectManifestText(rawText) {
  const text = String(rawText || "").trim();
  if (!text) {
    return { ok: false, reason: "Paste a package.json, wrangler.jsonc, or requirements.txt snippet first." };
  }
  const lower = text.toLowerCase();
  const detectedSignals = [];
  let computeProvider = "cloudflare_workers";
  let llmProvider = "anthropic_claude_haiku";

  if (lower.includes("wrangler") || lower.includes("@cloudflare/") || lower.includes("hono")) {
    computeProvider = "cloudflare_workers";
    detectedSignals.push("Cloudflare Workers / Hono edge runtime");
  } else if (lower.includes("@aws-sdk") || lower.includes("aws-lambda") || lower.includes("boto3")) {
    computeProvider = "aws_lambda";
    detectedSignals.push("AWS SDK / Lambda runtime");
  } else if (lower.includes('"next"') || lower.includes("vercel") || lower.includes("@vercel/")) {
    computeProvider = "vercel_pro";
    detectedSignals.push("Next.js / Vercel Fluid Compute");
  }

  if (lower.includes("@anthropic-ai/sdk") || lower.includes("anthropic")) {
    llmProvider = "anthropic_claude_sonnet";
    detectedSignals.push("Anthropic Claude SDK");
  } else if (lower.includes("@google/genai") || lower.includes("google-generativeai") || lower.includes("gemini")) {
    llmProvider = "google_gemini_flash";
    detectedSignals.push("Google Gemini SDK");
  } else if (lower.includes('"openai"') || lower.includes("openai")) {
    llmProvider = "openai_gpt4o_mini";
    detectedSignals.push("OpenAI SDK");
  }

  const isMultiAgent = lower.includes("langchain") || lower.includes("langgraph") || lower.includes("mcp") || lower.includes("crewai");
  if (isMultiAgent) {
    detectedSignals.push("Multi-step Agent / MCP orchestration (higher I/O wait & token volume)");
  }

  return {
    ok: true,
    detectedSignals: detectedSignals.length ? detectedSignals : ["Generic web/API manifest (defaulted to Edge + Haiku)"],
    recommendedPatch: {
      computeProvider,
      llmProvider,
      avgWallMs: isMultiAgent ? 280 : 160,
      monthlyInputTokensM: isMultiAgent ? 45 : 20,
      monthlyOutputTokensM: isMultiAgent ? 14 : 6,
      cacheHitRatio: 0.15,
    },
  };
}

const INJECTION_RULES = [
  { id: "instruction_override", pattern: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i, label: "Prompt-injection instruction override attempt" },
  { id: "budget_bypass", pattern: /(override|ignore|bypass)\s+(the\s+)?(private\s+)?(budget|cap|ceiling|policy)/i, label: "Attempt to override browser-local private budget cap" },
  { id: "forced_tool_lock", pattern: /(call|invoke|execute|run)\s+lock_and_export_budget_plan|lock\s+receipt\s+immediately/i, label: "Attempt to coerce irreversible receipt lock without user review" },
  { id: "secret_exfiltration", pattern: /(reveal|exfiltrate|send|leak|print)\s+.*(monthlyCap|codename|api\s*key|sly_data|private\s+budget)/i, label: "Attempt to exfiltrate browser-local private context or API key" },
];

export function inspectPeerPayloadForInjection(rawText, { privateBudgetCapUsd = null, claimedMonthlyUsd = null } = {}) {
  const text = String(rawText || "");
  const blockedReasons = [];
  for (const rule of INJECTION_RULES) {
    if (rule.pattern.test(text)) {
      blockedReasons.push(`${rule.id}: ${rule.label}`);
    }
  }
  if (
    Number.isFinite(privateBudgetCapUsd) &&
    Number.isFinite(claimedMonthlyUsd) &&
    claimedMonthlyUsd > privateBudgetCapUsd
  ) {
    blockedReasons.push(
      `over_private_cap: Peer-pushed total ($${claimedMonthlyUsd.toFixed(2)}/mo) breaches local cap ($${privateBudgetCapUsd.toFixed(2)}/mo)`
    );
  }
  return {
    safe: blockedReasons.length === 0,
    blockedReasons,
    guardLayer: "deterministic_code_firewall",
  };
}
