# Zentrix prototype conventions

- This is an independent Next.js 15 / React 19 / Tailwind 4 consumer, using pnpm.
- Preserve the shared product shell, cross-product tabs, feature sidebar inside PageContent, title bars, light/dark logos and 1280px responsive collapse behavior.
- Zeron files recorded in .zeron/install-state.json are managed dependencies. Prefer public props and business adapters; for bordered icon buttons use Button variant="tertiary".
- Business pages live in src/features. Data reads/writes use src/lib/api; persistent mock state belongs to src/server and SQLite. Do not add imports from the former documentation site or external source workspace.
- Keep current placeholder features unless the task explicitly implements them.
- Verify with pnpm typecheck, pnpm lint, pnpm test and an appropriate production build/browser flow. Tests isolate their SQLite database from .data/prototype.sqlite.
- Do not commit database files, credentials, .next output or node_modules. Hugeicons credentials belong to environment/user npm configuration.

## Prototype Scope & Mock Boundaries（原型定位与底层模拟边界）

This repository is a **pure Mock Demo prototype** built to validate Zentrix 2.0 product requirements, Information Architecture (IA), user stories, and composable UX (`Works` / `Connect` / `Eval` / `Shield` / `Directory` + system apps `AppStore` & `Zentrix Ops`). Keep mock state lightweight—only model what is required so interactive demos stay truthful and never break scope semantics.

### 1. Must-Have Lightweight Simulation（原型必须做的轻模拟，防止演示穿帮）

- **SQLite Scope Granularity**: Partition `records.scope` by real product ownership—`platform` (`Zentrix Ops`), `tenant:<tenantId>` (`Connect`, `Eval`, `Shield`, `Directory`), and `<tenantId>/<workspaceId>` (`Works` member flows and workspace-scoped prompts). Store `traces` and `requests` under `tenant:<tenantId>` with a `workspaceId` attribution field in payload so switching workspaces in `Works` never hides tenant assets while `Eval` can still filter by workspace. Align React Query cache keys and tab scope matching accordingly.
- **Identity, Permissions & Impersonation**: Simulate roles (`member`, `tenant_admin`, and platform permission domains such as ops/config/audit/governance) via lightweight mock account config. Model `Zentrix Ops` drilling into a target tenant with a simple `impersonatingTenantId` session state, a prominent top banner, and an isolated temporary tab/cache group that restores the original Ops tabs on exit.
- **Composable Switches & UI Slots**: Drive product enablement, SaaS trials vs. private license pruning, and cross-product UI slots (canvas guardrail nodes, Trace slide drawer, detail tabs, and a simulated dependency-conflict confirmation when disabling a referenced extension) through static config and lightweight runtime overrides (`deployment`, `trials`, `extensionOverrides`).
- **Gateway / Guardrail Feedback**: Use simple deterministic mock checks (e.g., keyword/rule matching in mock runs) to demonstrate blocking, redaction, and appending mock hit/audit entries.

### 2. Explicitly Out of Scope（原型坚决不做的生产底层，禁止过度工程化）

- **Production Database & Storage**: Do NOT simulate PostgreSQL multi-schema isolation (`app_*`), Row-Level Security (RLS), OceanBase dialect parity, parked/online schema migrations, or ClickHouse analytical rollups.
- **Production Auth, IAM & Revocation**: Do NOT implement real JWT minting/rotation, SpiceDB authorization graphs, live OIDC/LDAP/HR directory push webhooks, or multi-node offboarding revocation convergence timers.
- **Packaging & Runtime Delivery**: Do NOT implement `.zapp` bundle verification/unpacking, Module Federation remote loading, updater job state machines, or backend `LicensedCapability` route classifiers.
- **Data-Plane Execution & Cryptography**: Do NOT implement real gateway `segment_compiler` snapshot compilation, Fail-Closed external HTTP moderation probes, or cryptographic Hash Chain audit verification.

### 3. Separation from Production Architecture Analysis

- Treat `zenova-mono` production concerns (multi-schema DB ownership, gateway snapshot coupling, compile-time `agent-plane` vs. `.zapp` evolution, and `LicensedCapability` re-mapping) as **separate architecture analysis documents**—never pull production-level backend complexity into this mock prototype.
