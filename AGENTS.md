# Zentrix prototype conventions

- This is an independent Next.js 15 / React 19 / Tailwind 4 consumer, using pnpm.
- Preserve the shared product shell, cross-product tabs, feature sidebar inside PageContent, title bars, light/dark logos and 1280px responsive collapse behavior.
- Zeron files recorded in .zeron/install-state.json are managed dependencies. Prefer public props and business adapters; for bordered icon buttons use Button variant="tertiary".
- Business pages live in src/features. Data reads/writes use src/lib/api; persistent mock state belongs to src/server and SQLite. Do not add imports from the former documentation site or external source workspace.
- Keep current placeholder features unless the task explicitly implements them.
- Verify with pnpm typecheck, pnpm lint, pnpm test and an appropriate production build/browser flow. Tests isolate their SQLite database from .data/prototype.sqlite.
- Do not commit database files, credentials, .next output or node_modules. Hugeicons credentials belong to environment/user npm configuration.
