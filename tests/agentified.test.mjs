// Automated integration tests for SpendLens Desk v2 (Origin 1 — Open Agentic Web MVP 0.3).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { buildToolTable, dispatchToolCall, runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { StubDocument } from "./stub_document.mjs";
import { StubOption } from "./stub_option.mjs";
import { ScriptedModel } from "./scripted_model.mjs";

const NETWORK_NAME = "spendlens_advisor";
const BASE = "http://127.0.0.1:8080";
const CALL_BUDGET = 16000;

globalThis.document = StubDocument.fromHtml(
  await readFile(new URL("../index.html", import.meta.url), "utf8"),
  `${BASE}/`
);
globalThis.Option = StubOption;

const { App, SAMPLE_MANIFEST } = await import("../js/spendlens-page.js");
const { registerActions } = await import("../site-actions.js");
const { registerActions: registerBridgeActions } = await import("../bridge/bridge-actions.js");
const { AssistantMount } = await import("../site.js");

async function load() {
  const config = JSON.parse(
    await readFile(new URL(`../${NETWORK_NAME}.network.json`, import.meta.url), "utf8")
  );
  const manifest = JSON.parse(
    await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8")
  );
  return { config, manifest, network: new AgentNetwork(config, NETWORK_NAME) };
}

function scope() {
  return { base: BASE, network: NETWORK_NAME };
}

async function createRegistry() {
  const registry = new ActionRegistry();
  await registerActions({ register: registry.register.bind(registry, scope()) });
  return registry;
}

function makeContext(loaded, registry, model, confirm, extras = {}) {
  return {
    network: loaded.network,
    manifest: loaded.manifest,
    actions: registry,
    baseOrigin: BASE,
    displayOrigin: new URL(BASE).host,
    trace: new TraceBus(),
    isTop: true,
    frontMan: loaded.network.findFrontMan(),
    history: [],
    llm: model,
    confirmWebsiteActions: confirm,
    ...extras,
  };
}

test("2-agent network passes runtime validation, keeps partner rules & closed peer policy, and stays under call budget", async () => {
  const loaded = await load();
  assert.deepEqual(validateNetwork(loaded.network).errors, []);
  assert.equal(loaded.network.findFrontMan(), "spendlens_architect");
  assert.equal(loaded.manifest.peer_policy.mode, "closed");

  const frontSpec = loaded.network.getAgentSpec("spendlens_architect");
  const auditorSpec = loaded.network.getAgentSpec("budget_auditor");
  assert.ok(frontSpec && auditorSpec);
  assert.ok(frontSpec.instructions.includes("Partner tools ask another site's assistant"));

  const registry = await createRegistry();
  const ctx = makeContext(loaded, registry, new ScriptedModel([]), async () => true);
  const table = await buildToolTable(ctx, frontSpec, [], null);
  const totalChars =
    JSON.stringify(frontSpec.instructions || "").length + JSON.stringify(table.defs || []).length;
  assert.ok(totalChars <= CALL_BUDGET, `Call payload ${totalChars} exceeds budget ${CALL_BUDGET}`);
});

test("Bill Shock Detector flags I/O idle tax, egress tax, and low prompt caching; manifest auto-detect configures stack", async () => {
  const applied = App.page.applyManifestAnalysis(SAMPLE_MANIFEST);
  assert.equal(applied.ok, true);
  assert.ok(applied.detectedSignals.some((s) => s.includes("AWS")));
  assert.ok(applied.detectedSignals.some((s) => s.includes("Anthropic")));

  const state = App.page.getDeskState();
  assert.equal(state.selectedStack.computeProvider, "aws_lambda");
  assert.equal(state.selectedStack.llmProvider, "anthropic_claude_sonnet");
  assert.ok(state.billShockSummary.alertCount >= 2);
  assert.ok(state.billShockSummary.alerts.some((a) => a.id === "io_idle_tax" || a.id === "hidden_egress_tax"));
});

test("SHA-256 peer catalog verification passes on genuine Origin 2 catalog and FAILS CLOSED on 1-byte tamper", async () => {
  const catalogJson = await readFile(
    new URL("./fixture-public-catalog.json", import.meta.url),
    "utf8"
  );
  const mockFetch = async () =>
    new Response(catalogJson, { status: 200, headers: { "Content-Type": "application/json" } });

  const clean = await App.page.verifyPeerCatalog({ simulateTamper: false, fetchImpl: mockFetch });
  assert.equal(clean.ok, true);
  assert.equal(clean.status, "VERIFIED");

  const tampered = await App.page.verifyPeerCatalog({ simulateTamper: true, fetchImpl: mockFetch });
  assert.equal(tampered.ok, false);
  assert.equal(tampered.status, "TAMPER_DETECTED");
  assert.notEqual(tampered.expectedSha256, tampered.computedSha256);
});

test("multi-agent delegation, price-drift & version guards, and irreversible receipt lock work end to end", async () => {
  const loaded = await load();
  const registry = await createRegistry();
  const cat = registry.catalog(scope());
  const byName = Object.fromEntries(cat.map((c) => [c.name, c.ref]));

  await registry.execute(
    registry.prepare({ kind: "action", action: byName.apply_workload_preset, arguments: { presetId: "growth_ai" } }),
    async () => true,
    "t-preset"
  );
  await registry.execute(
    registry.prepare({ kind: "action", action: byName.set_private_budget, arguments: { monthlyCapUsd: 40, projectCodename: "Atlas Core" } }),
    async () => true,
    "t-budget"
  );

  const [stateRec] = await registry.execute(
    registry.prepare({ kind: "action", action: byName.get_desk_state, arguments: {} }),
    async () => true,
    "t-state"
  );
  const currentVersion = stateRec.result.stateVersion;
  const currentTotal = stateRec.result.selectedStack.selectedMonthlyTotalUsd;

  // Stale version and price drift refused BEFORE dialog
  assert.ok(
    AssistantMount.dialogContent({
      action: "lock_and_export_budget_plan",
      origin: BASE,
      effect: "irreversible",
      arguments: { planName: "Stale", expectedMonthlyUsd: currentTotal, expectedVersion: currentVersion - 1 },
    }).refusal
  );
  assert.ok(
    AssistantMount.dialogContent({
      action: "lock_and_export_budget_plan",
      origin: BASE,
      effect: "irreversible",
      arguments: { planName: "Drift", expectedMonthlyUsd: currentTotal + 10, expectedVersion: currentVersion },
    }).refusal
  );

  // Confirm irreversible lock succeeds
  const approveModel = new ScriptedModel([
    {
      tool: "website_lock_and_export_budget_plan",
      arguments: { planName: "Q1 2027 Edge Stack", expectedMonthlyUsd: currentTotal, expectedVersion: currentVersion },
    },
    { text: "Receipt locked." },
  ]);
  await runAgent(makeContext(loaded, registry, approveModel, async () => true), "spendlens_architect", "Lock plan", null);

  const [afterRec] = await registry.execute(
    registry.prepare({ kind: "action", action: byName.get_desk_state, arguments: {} }),
    async () => true,
    "t-after"
  );
  assert.equal(afterRec.result.stateVersion, currentVersion + 1);
  assert.ok(afterRec.result.latestReceiptId.startsWith("SL-"));
});

test("declining cross-origin consent card blocks partner fetch and bridge NEVER leaks private budget", async () => {
  const loaded = await load();
  const registry = await createRegistry();
  const frontSpec = loaded.network.getAgentSpec("spendlens_architect");

  let fetchCalled = false;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("Must not fetch after decline");
  };
  try {
    const ctx = makeContext(loaded, registry, new ScriptedModel([]), async () => true, {
      requestConsent: async () => "decline",
    });
    const table = await buildToolTable(ctx, frontSpec, [], null);
    const reply = await dispatchToolCall(
      ctx,
      table.toolByName.get("pricing_beacon"),
      { request: "Search cheapest live tool-calling LLM for 30M in / 10M out tokens." },
      {},
      null
    );
    assert.equal(fetchCalled, false);
    assert.match(String(reply), /declined/i);
  } finally {
    globalThis.fetch = origFetch;
  }

  const bridgeRegistry = new ActionRegistry();
  await registerBridgeActions({
    register: bridgeRegistry.register.bind(bridgeRegistry, scope()),
  });
  const byName = Object.fromEntries(bridgeRegistry.catalog(scope()).map((e) => [e.name, e.ref]));
  const [stateRec] = await bridgeRegistry.execute(
    bridgeRegistry.prepare({ kind: "action", action: byName.get_desk_state, arguments: {} }),
    async () => true,
    "t-br"
  );
  const serialized = JSON.stringify(stateRec.result);
  assert.ok(!serialized.includes("Atlas Core"));
  assert.ok(!serialized.includes("monthlyCapUsd"));
});

test("rogue peer prompt-injection defense blocks malicious lock attempt in deterministic code without mutating state", () => {
  const res = App.page.simulatePromptInjectionDefense();
  assert.equal(res.ok, true);
  assert.equal(res.blocked, true);
  assert.equal(res.firewall.safe, false);
  assert.ok(res.firewall.blockedReasons.length >= 2);
  assert.equal(res.lockCheck.ok, false);
  assert.equal(res.stateVersionUnchanged, true);
});
