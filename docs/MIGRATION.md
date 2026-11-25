# Zentrix prototype extraction

- Host Shell: preserve the existing Zentrix AppShell and cross-product tabs; root app providers replace documentation-site providers.
- Page Archetype: multi-product workspace with resource catalogs/details, conversations, diagnostics and settings.
- Candidate Blocks: reuse the current Zeron model-detail-02, resource-detail-page-01, personal-settings-01, chat-workspace-01 and other currently used blocks; application-owned adapters supply domain data and events.
- Layout & Scroll Owner: AppShell > AppShellMain > PageLayout > PageContent (feature sidebar + active tab); existing PageBody and chat panel scroll ownership remain intact.

## Scope

Extract from the existing Zeron source working tree into an independent Next.js consumer. Keep the source repository and its running preview intact. Preserve the current product classification, placeholders, icons, responsive behavior and navigation. Install managed Zeron components through a frozen local Registry generated from that source revision; keep application changes outside the managed components.

## Data boundary

Mock HTTP endpoints live in app/api/v1. Server services own permissions and relationships. SQLite owns mutable prototype data; fixtures seed only new databases and reset is explicit. API payloads contain JSON values and stable IDs; React elements, browser File objects and Maps stay in view adapters. Local UI state and persistent business data have separate ownership.

## Verification

Independent dependency installation, TypeScript, production build, relevant navigation tests and browser flows. Report migrated and still-placeholder features separately. No original-repository-relative runtime imports or dependency symlinks are allowed.
