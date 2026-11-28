// Public read-only bridge actions shared by SpendLens Desk with other agentic websites.
// Strictly exposes ONLY public workload presets and public stack math — NEVER exposes any visitor's private budget or saved scenarios.
import { estimateWorkloadCost } from "../js/estimator.js";

const PUBLIC_PRESETS = [
  { id: "indie_saas", label: "Indie Micro-SaaS (2M req/mo)", monthlyRequests: 2_000_000, avgCpuMs: 6, avgWallMs: 110, memoryMb: 256, monthlyEgressGb: 60, monthlyInputTokensM: 8, monthlyOutputTokensM: 2.5, cacheHitRatio: 0.3 },
  { id: "growth_ai", label: "Growth AI App (15M req/mo)", monthlyRequests: 15_000_000, avgCpuMs: 8, avgWallMs: 180, memoryMb: 256, monthlyEgressGb: 250, monthlyInputTokensM: 30, monthlyOutputTokensM: 10, cacheHitRatio: 0.25 },
  { id: "scale_api", label: "Scale Platform (50M req/mo)", monthlyRequests: 50_000_000, avgCpuMs: 12, avgWallMs: 220, memoryMb: 512, monthlyEgressGb: 1200, monthlyInputTokensM: 120, monthlyOutputTokensM: 35, cacheHitRatio: 0.35 },
];

class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "get_desk_state",
      description:
        "Read SpendLens Desk's public workload presets and public Cloud/AI comparison catalog (never returns any private budget or visitor state). Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      execute: () => ({
        ok: true,
        mode: "public-bridge",
        availablePresets: PUBLIC_PRESETS,
        privacyNote: "Private visitor budget caps and saved scenarios are never accessible over the cross-origin bridge.",
      }),
    });

    actions.register({
      name: "audit_all_options",
      description:
        "Run a public Cloud compute and LLM cost ranking using SpendLens Desk's default growth_ai reference workload (no private budget data). Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      execute: async () => {
        const quotes = await estimateWorkloadCost(PUBLIC_PRESETS[1]);
        return {
          ok: true,
          referencePreset: PUBLIC_PRESETS[1].id,
          lowestCombination: quotes.lowestCombination,
          computeQuotes: quotes.computeQuotes,
          llmQuotes: quotes.llmQuotes,
          quoteSha256: quotes.quoteSha256,
        };
      },
    });
  }
}

export const registerActions = BridgeActions.registerActions;
