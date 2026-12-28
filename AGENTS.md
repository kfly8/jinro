# jinro

A web werewolf ("人狼") game for one family: children aged 10+ and adults, playing together with AI players. Japanese UI only.

- `docs/spec.md` is the source of truth for rules, limits and architecture. Change it in the same PR as the behavior.
- `shared/protocol.ts` is the contract between the server and the UI. The server is authoritative; the client only renders the `RoomView` it receives.

## Layout

- `engine/` — pure game rules. No I/O, no `Date.now()`, no `Math.random()`: time and randomness are passed in.
- `server/` — Durable Objects (`GameRoom`, `BudgetGuard`), HTTP routes, NPC strategy and Workers AI calls.
- `components/` — BarefootJS components. `public/` — static files and CSS.
- `server.tsx` — Worker entrypoint (Hono). `cloudflare.config.ts` — Worker config, used through the `cf` CLI.

## Rules

- Code comments and docs are in English. Every string a player sees is in Japanese.
- Never send a player information their role may not know (roles, night actions, wolf chat). All output goes through one projection function, which has tests.
- Every Workers AI call goes through `BudgetGuard`. The game must stay playable with AI turned off.
- Wording is for children: 「追放」 not 「処刑」, 「おそう」 not 「殺す」. No gore.
- BarefootJS: stateful components start with `'use client'`, read `props.x` (no destructuring), call signal getters in JSX. Run `npx bf guide <topic>` and `npx bf guide error-codes` when unsure.

## Commands

- `npm run build`, `npm run typecheck`, `npx vitest run <files>`, `npm run dev`
- Run only the test files related to a change; never run coverage locally. CI runs everything.
- `test/properties.test.ts` plays random whole games with fast-check. State a new rule of the game as a property there when it must hold in every game; `await` every `fc.assert`. A failure prints a seed and path to replay.
- Deploy only a commit that is pushed, from a clean checkout: `npm ci && npm run deploy`.
