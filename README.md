# SpendLens Desk — Private Cloud & AI Cost Workbench (Open Agentic Web)

Live site (Origin 1): https://lenhihaoseo.github.io/spendlens-desk/
Network URL: `https://lenhihaoseo.github.io/spendlens-desk/spendlens_advisor`
Independent Cross-Origin Peer (Origin 2): [Pricing Beacon](https://pricing-beacon-hub.github.io/) (`https://pricing-beacon-hub.github.io/pricing_beacon`)
Live Streamable HTTP MCP Server (Origin 3): `https://pricing-beacon-mcp.vercel.app/mcp` ([Source](https://github.com/lenhihaoseo/pricing-beacon-mcp))

## What It Does
- **Zero-Key Deterministic Workbench:** Estimate Cloud compute (Cloudflare Workers, AWS Lambda, Vercel Pro) + LLM API monthly costs, paste a real `package.json` / `requirements.txt` to auto-detect your stack, and run the **Bill-Shock Detector** (I/O idle tax, hidden AWS egress, low prompt caching, 2x viral surge breaches).
- **Browser-Local Private Budget Vault:** Your private monthly budget cap and internal project codename stay inside your browser tab and are never sent to external peer sites or exposed via the bridge.
- **Cross-Origin Federation with Consent Card:** Links to an independent HTTPS origin (`https://pricing-beacon-hub.github.io`) with `peer_policy.mode: "closed"`, triggering a visitor Consent Card before any peer call and SHA-256 verification (fail-closed on 1-byte tampering).
- **2-Agent Neuro SAN Network + CRUSE UI:** `spendlens_architect` delegates private headroom & 2x surge audits to `budget_auditor`, queries Pricing Beacon for 470+ live AI models, and guards `lock_and_export_budget_plan` with version + price-drift checks and a confirmation dialog.

## Privacy & BYOK Notice
Your messages and the page data read by the assistant go only to the LLM provider you select in **AI model settings**. Your API key and private budget are never sent to peer sites.
