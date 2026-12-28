import type { Context } from 'hono'
import { enterRoom } from '../application/enter-room'
import { isSuggestion, normalize } from '../application/passphrase'
import { join, record } from '../application/validate'
import type { ErrorCode } from '../shared/protocol'
import { suggest } from './passphrase'
import { workerExports } from './worker-exports'

const status = {
  invalid: 400,
  forbidden: 403,
  not_found: 404,
  in_progress: 409,
  full: 409,
  closed: 410,
  unavailable: 503,
  rate_limited: 429,
} as const satisfies Record<ErrorCode, number>

export async function roomEntry(c: Context, create: boolean) {
  const { BudgetGuard, GameRoom } = workerExports(c)
  const body = await c.req.json<unknown>().catch(() => null)
  if (create && record(body) && !isSuggestion(body.passphrase)) body.passphrase = suggest()
  const input = join(body)
  if (!input) return c.json({ error: 'invalid', message: '名前と合言葉を確認してね' }, 400)
  const budget = BudgetGuard.getByName('global')
  const result = await enterRoom(input, create, c.req.header('CF-Connecting-IP') ?? 'local', {
    reserveRoom: (ip) => budget.reserveRoom(ip),
    releaseRoom: (ticket) => budget.releaseRoom(ticket),
    suggest,
    enter(candidate, creating) {
      c.header('Cache-Control', 'no-store')
      const room = GameRoom.get(GameRoom.idFromName(normalize(candidate.passphrase)))
      return room.enter(candidate, creating)
    },
  })
  return 'error' in result ? c.json(result, status[result.error]) : c.json(result)
}
