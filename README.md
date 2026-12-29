# 人狼 霧と鐘の村

A web werewolf game for a family, with AI players: https://jinro.kobaken.co

- 1 to 12 people. Empty seats are filled by AI players, so one person can play too.
- No account. Share a passphrase (or a QR code) to open the same room.
- Ten roles: 村人, 人狼, 狂人, 占い師, 霊媒師, 騎士, てるてる坊主, 妖狐, ハンター, 猫又.
- Installable on iPhone, iPad, Android and desktop. Play requires a connection.
- Japanese only, with furigana that can be turned off.
- Optional music and sound effects, on by default only for the host.

Rules, limits and architecture are in [docs/spec.md](docs/spec.md). Notes for contributors and coding agents are in [AGENTS.md](AGENTS.md).

## Host your own

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/kfly8/jinro)

The button copies this repository to your GitHub or GitLab account and runs it on your Cloudflare account, at a `workers.dev` address.

- The AI players' free talk needs the Workers Paid plan or prepaid AI Gateway credits, because Cloudflare asks for them for this model. Without them the AI players use built-in lines and the game still works.
- AI use is capped per day, see [Cost control](#cost-control).
- To use your own domain, set the build variable `JINRO_DOMAIN`, for example `jinro.example.com`. The domain must be on the same Cloudflare account.

## Stack

Cloudflare Workers, Durable Objects (one per room), Workers AI (DeepSeek V4.1 Flash), Hono, BarefootJS, TypeScript.

## Development

Requires Node.js 22.18 or later and a login with `npx cf auth login`.

```sh
npm install
npm run dev        # http://localhost:8787
npm run typecheck
npx vitest run test/game.test.ts
```

`/preview` (localhost only) shows every screen with sample data, without playing.

Local development calls the real Workers AI, so it uses the account's allowance. Each checkout keeps its own local counters.

## Deployment of jinro.kobaken.co

Merging does not deploy. From a clean checkout of a pushed commit on `main`:

```sh
npm ci && npm run deploy
```

Use this script and not `cf deploy`: it sets the domain and the account. Everyone else runs `npx cf deploy`.

## Cost control

All AI calls share a hard daily limit of 20,000 neurons (about $0.22 at most). When it is used up the game goes on with built-in lines. To change it, edit the limit in `server/budget.ts` and the table in `docs/spec.md`.

## License

[MIT](LICENSE)
