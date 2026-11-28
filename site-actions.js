// Registers SpendLens Desk's local browser actions with the Open Agentic Web runtime.
import { App } from "./js/spendlens-page.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.getDeskStateAction());
    actions.register(SiteActions.auditAllOptionsAction());
    actions.register(SiteActions.applyPresetAction());
    actions.register(SiteActions.configureWorkloadAction());
    actions.register(SiteActions.setPrivateBudgetAction());
    actions.register(SiteActions.saveScenarioAction());
    actions.register(SiteActions.lockBudgetPlanAction());
  }

  static getDeskStateAction() {
    return {
      name: "get_desk_state",
      description:
        "Read the current SpendLens workload, selected compute and LLM stack, monthly cost, 2x surge cost, private budget status (UNDER_BUDGET/OVER_BUDGET and headroom), saved scenarios, partner Pricing Beacon URL, and current stateVersion. Call in each turn that needs current state or before locking a plan.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      execute: () => App.page.getDeskState(),
    };
  }

  static auditAllOptionsAction() {
    return {
      name: "audit_all_options",
      description:
        "Compare all compute and LLM combinations against the visitor's browser-local private monthly budget cap and return ranked combinations, headroom, and a SHA-256 quote hash. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      execute: () => App.page.auditAllOptions(),
    };
  }

  static applyPresetAction() {
    return {
      name: "apply_workload_preset",
      description:
        "Load a named workload preset (indie_saas, growth_ai, or scale_api) onto the visible SpendLens form. Reversible. Returns updated stateVersion and stack estimate.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["presetId"],
        properties: {
          presetId: {
            type: "string",
            enum: App.page.presetIds(),
            description: "Preset ID from website_get_desk_state.",
          },
        },
      },
      execute: (args) => App.page.applyWorkloadPreset(args.presetId),
    };
  }

  static configureWorkloadAction() {
    return {
      name: "configure_workload",
      description:
        "Update workload numbers and/or selected computeProvider and llmProvider on the visible form. Reversible. Call only when the visitor asks to change workload or provider selection.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          monthlyRequests: { type: "number", minimum: 0, maximum: 5_000_000_000 },
          avgCpuMs: { type: "number", minimum: 0.1, maximum: 300_000 },
          avgWallMs: { type: "number", minimum: 0.1, maximum: 900_000 },
          memoryMb: { type: "number", minimum: 128, maximum: 10_240 },
          monthlyEgressGb: { type: "number", minimum: 0, maximum: 1_000_000 },
          monthlyInputTokensM: { type: "number", minimum: 0, maximum: 1_000_000 },
          monthlyOutputTokensM: { type: "number", minimum: 0, maximum: 1_000_000 },
          cacheHitRatio: { type: "number", minimum: 0, maximum: 1 },
          seats: { type: "integer", minimum: 1, maximum: 500 },
          computeProvider: { type: "string", enum: App.page.computeIds() },
          llmProvider: { type: "string", enum: App.page.llmIds() },
        },
      },
      execute: (args) => App.page.configureWorkload(args),
    };
  }

  static setPrivateBudgetAction() {
    return {
      name: "set_private_budget",
      description:
        "Update the visitor's browser-local private monthly budget cap (USD) or internal project codename. Stays strictly inside this browser tab and is never sent to partner sites. Reversible.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          monthlyCapUsd: { type: "number", minimum: 1, maximum: 1_000_000 },
          projectCodename: { type: "string", minLength: 1, maxLength: 60 },
        },
      },
      execute: (args) => App.page.setPrivateBudget(args),
    };
  }

  static saveScenarioAction() {
    return {
      name: "save_scenario",
      description:
        "Save the current stack estimate to the visible comparison board on this page. Reversible.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["name"],
        properties: {
          name: {
            type: "string",
            minLength: 1,
            maxLength: 80,
            description: "Short scenario name.",
          },
        },
      },
      execute: (args) => App.page.saveScenario(args),
    };
  }

  static lockBudgetPlanAction() {
    return {
      name: "lock_and_export_budget_plan",
      description:
        "Lock the current architecture stack and generate a SHA-256 verifiable Architecture Budget Receipt. In the same turn, first call website_get_desk_state to get the latest stateVersion and selectedMonthlyTotalUsd. The browser asks the visitor to confirm before locking.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["planName", "expectedMonthlyUsd", "expectedVersion"],
        properties: {
          planName: {
            type: "string",
            minLength: 1,
            maxLength: 80,
            description: "Title for the locked budget plan.",
          },
          expectedMonthlyUsd: {
            type: "number",
            minimum: 0,
            description: "Exact selectedMonthlyTotalUsd from website_get_desk_state in this turn.",
          },
          expectedVersion: {
            type: "integer",
            minimum: 0,
            description: "Exact stateVersion from website_get_desk_state in this turn.",
          },
        },
      },
      execute: (args) => App.page.lockAndExportBudgetPlan(args),
    };
  }
}

export const registerActions = SiteActions.registerActions;
