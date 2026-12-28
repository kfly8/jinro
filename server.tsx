import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { registerPages } from './pages'
import { isSuggestion, normalize } from './application/passphrase'
import { suggest } from './server/passphrase'
import { join, record } from './application/validate'
import type { ErrorCode } from './shared/protocol'
export { GameRoom } from './server/room'
export { BudgetGuard } from './server/budget'

declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof import('./server')
      durableNamespaces: 'GameRoom' | 'BudgetGuard'
    }
  }
}
const app = new Hono()
app.onError((_error, c) => {
  console.error('Worker request failed')
  return c.text('通信エラーが発生しました', 500)
})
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
app.use('*', async (c, next) => {
  const url = new URL(c.req.url)
  const socketOrigin = (url.protocol === 'https:' ? 'wss://' : 'ws://') + url.host
  c.header('X-Robots-Tag', 'noindex')
  c.header(
    'Content-Security-Policy',
    `default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' ${socketOrigin}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
  )
  c.header('Referrer-Policy', 'no-referrer')
  c.header('X-Content-Type-Options', 'nosniff')
  await next()
})
app.get('/api/passphrase', (c) => c.json({ passphrase: suggest() }, 200, { 'Cache-Control': 'no-store' }))
const roomRoutes = ['/api/rooms', '/api/rooms/join']
app.on('POST', roomRoutes, async (c, next) => {
  const { BudgetGuard } = c.executionCtx.exports as Cloudflare.Exports
  const wait = await BudgetGuard.getByName('global').attempt(
    c.req.header('CF-Connecting-IP') ?? 'local',
    c.req.path === '/api/rooms' ? 'room' : 'join',
  )
  if (c.req.header('Origin') !== new URL(c.req.url).origin)
    return c.json({ error: 'forbidden', message: 'このページからは入れません' }, 403)
  if (wait) {
    const minutes = Math.ceil(wait / 60000)
    const message =
      c.req.path === '/api/rooms'
        ? `部屋をたくさんつくったので、ひと休み。あと${minutes}分でつくれるよ`
        : '何度も試したので、ひと休み。1分たったら、また試してね'
    return c.json({ error: 'rate_limited', message }, 429)
  }
  await next()
})
app.on(
  'POST',
  roomRoutes,
  bodyLimit({
    maxSize: 2048,
    onError: (c) => c.json({ error: 'invalid', message: '入力が長すぎます' }, 413),
  }),
)
app.on('POST', roomRoutes, async (c) => {
  const create = c.req.path === '/api/rooms'
  const { BudgetGuard, GameRoom } = c.executionCtx.exports as Cloudflare.Exports
  const body = await c.req.json<unknown>().catch(() => null)
  if (create && record(body) && !isSuggestion(body.passphrase)) body.passphrase = suggest()
  const input = join(body)
  if (!input) return c.json({ error: 'invalid', message: '名前と合言葉を確認してね' }, 400)
  const budget = BudgetGuard.getByName('global')
  const ticket = create ? await budget.reserveRoom(c.req.header('CF-Connecting-IP') ?? 'local') : null
  // The limit counts UTC days, and those begin at nine in Japan.
  if (create && !ticket)
    return c.json({ error: 'rate_limited', message: '今日つくれる部屋はここまで。朝の9時から、またつくれるよ' }, 429)
  c.header('Cache-Control', 'no-store')
  // A call that throws may still have created the room, so only a definite refusal gives the slot back.
  const release = () => (ticket ? budget.releaseRoom(ticket) : undefined)
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) input.passphrase = suggest()
    const room = GameRoom.get(GameRoom.idFromName(normalize(input.passphrase)))
    const result = await room.enter(input, create)
    if (!result) continue
    if ('error' in result) {
      await release()
      return c.json(result, status[result.error])
    }
    return c.json(result)
  }
  await release()
  return c.json({ error: 'unavailable', message: '部屋をつくれませんでした。もう一度試してね' }, 503)
})
app.get('/api/socket', (c) => {
  const { GameRoom } = c.executionCtx.exports as Cloudflare.Exports
  let id: DurableObjectId
  try {
    id = GameRoom.idFromString(c.req.query('room') ?? '')
  } catch {
    return c.text('部屋が見つかりません', 404)
  }
  return GameRoom.get(id).fetch(c.req.raw)
})
registerPages(app)
export default app
