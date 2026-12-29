# jinro

A web werewolf ("人狼") game for one family: children aged 10+ and adults, playing together with AI players. Japanese UI only.

- `docs/spec.md` is the source of truth for rules, limits and architecture. Change it in the same PR as the behavior.
- `shared/protocol.ts` is the contract between the server and the UI. The server is authoritative; the client only renders the `RoomView` it receives.

## Layout

- `domain/` — werewolf rules, visibility and NPC reasoning. Imports only domain code.
- `application/` — rooms, timers, messages, projection, NPC scheduling and speech. May use domain and shared code.
- `shared/protocol.ts` — browser contract composed from domain types.
- `server/` — Durable Objects, storage, sockets, alarms, Workers AI and budget.
- `components/`, `client/` — browser UI. Use shared and domain code only for game data. `public/` holds static files.
- `routes/` — HTTP handlers. `zero/server.ts` supplies the Worker factory and `zero/shared.ts` supplies typed client paths.
- `server.tsx` — Worker entrypoint (Hono). `cloudflare.config.ts` — Worker config, used through the `cf` CLI.

## Rules

- Default-export `defineHandler(...middleware, handler)` in each route. Keep shared middleware outside `routes/`. Use `routeOf` for client API calls.
- Run `npm run build` after route changes and commit `route-table.gen.ts`.
- Keep domain pure: pass in time, randomness and IDs. Application code reaches storage or the network only through functions passed in, as `enterRoom` does.
- Extend `Game` and `GamePlayer` in the application. Preserve the stored JSON shape across deployments.
- Cognitive complexity is at most 15 per function (`npm run complexity`, checked in CI). When a function grows past it, give its rules a structure that can be tested one by one instead of cutting it into pieces.
- Code comments and docs are in English. Every string a player sees is in Japanese.
- Never send a player information their role may not know (roles, night actions, wolf chat). All output goes through one projection function, which has tests.
- Every Workers AI call goes through `BudgetGuard`. The game must stay playable with AI turned off.
- Wording is for children: 「追放」 not 「処刑」, 「おそう」 not 「殺す」. No gore.
- BarefootJS: stateful components start with `'use client'` and call signal getters in JSX. Destructure props in the parameter list, except in a component with an object prop that can be null, such as `view`: read `props.view` there, because BarefootJS 0.47 compiles the destructured one to `view ?? {}`, so `view?.prompts.find()` throws. Derive values with `createMemo` or inline in JSX; a plain local is evaluated once. Run `npx bf guide <topic>` and `npx bf guide error-codes` when unsure.

## Commands

- `npm run format` (Oxfmt) and `npm run lint` (Oxlint), both checked in CI, `npm run build`, `npm run typecheck`, `npx vitest run <files>`, `npm run dev`
- Run only the test files related to a change; never run coverage locally. CI runs everything.
- `test/properties.test.ts` plays random whole games with fast-check. State a new rule of the game as a property there when it must hold in every game; `await` every `fc.assert`. A failure prints a seed and path to replay.
- Deploy only a commit that is pushed, from a clean checkout: `npm ci && npm run deploy`. A plain `cf deploy` leaves out the domain. Keep account IDs and domains out of `cloudflare.config.ts`, which the deploy button builds for anyone.
