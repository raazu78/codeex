# Gym Coach development guide

Read [info.md](info.md) for the repository map, integration contracts and current verification status.

Use Node 24 and npm. Run `npm ci` from the repository root, then
`npm run dev`. Check that / renders Gym Coach. The initial shell needs
no credentials. Run `npm run lint`, `npm run typecheck` and `npm run build`
before merging. Use `npm start` to smoke-test the production build.

## Ownership for the 90-minute demo

| Developer | Owns | Responsibility |
| --- | --- | --- |
| 1 (integrator) | app/ except app/api/, root config, package files | Compose pages, maintain global styles, coordinate merges |
| 2 (UI) | components/ | Accessible views with typed props and callbacks |
| 3 (client) | hooks/, types/ | Client state, fetch calls and shared request/response contracts |
| 4 (server) | app/api/, lib/, .env.example | Route handlers, validation and server-side OpenAI access |

Agree on cross-directory edits with the owner. Only the integrator changes
dependencies and commits package.json and package-lock.json together.

## Parallel workflow

- Minutes 0–10: Start from the same scaffold commit. Claim one branch per
  developer (e.g. feat/ui). Agree on endpoint paths, payloads, errors and
  component props. Developer 3 lands shared contracts first.
- Minutes 10–60: Pull the contracts into each branch. Work independently
  using typed fixtures where dependencies are unfinished. Keep commits
  focused and flag contract changes immediately.
- Minutes 60–75: The integrator merges reviewed changes one branch at a
  time, connects the UI and hooks, and verifies the API boundary.
- Minutes 75–90: Freeze scope, run the checks above, rehearse the demo
  and verify loading and error states. Report any remaining gaps.

## Architecture and conventions

Use App Router Server Components by default. Add "use client" only at
interactive boundaries. Keep UI in PascalCase components and client logic
in useCamelCase hooks. Use Tailwind utilities and Lucide icons with accessible
labels on icon-only controls. Use strict TypeScript, named types, two spaces,
double quotes and @/ imports across directories.

Keep browser-safe Zod schemas in types/ and infer types with z.infer.
Validate untrusted input and model output on the server. Return typed JSON
and safe errors. Never import server helpers in client code. Read model
names and OPENAI_API_KEY on the server at request time. Copy .env.example
to .env.local only when needed. Never commit secrets, expose them through
NEXT_PUBLIC_ variables, or log credentials or personal health data.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
