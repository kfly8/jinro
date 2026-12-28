import { bodyLimit } from 'hono/body-limit'
import type { MiddlewareHandler } from 'hono'
import { workerExports } from './worker-exports'

export function checkRateAndOrigin(action: 'room' | 'join'): MiddlewareHandler {
  return async (c, next) => {
    const { BudgetGuard } = workerExports(c)
    const wait = await BudgetGuard.getByName('global').attempt(
      c.req.header('CF-Connecting-IP') ?? 'local',
      action,
    )
    if (c.req.header('Origin') !== new URL(c.req.url).origin)
      return c.json({ error: 'forbidden', message: 'このページからは入れません' }, 403)
    if (wait) {
      const minutes = Math.ceil(wait / 60000)
      const message =
        action === 'room'
          ? `部屋をたくさんつくったので、ひと休み。あと${minutes}分でつくれるよ`
          : '何度も試したので、ひと休み。1分たったら、また試してね'
      return c.json({ error: 'rate_limited', message }, 429)
    }
    await next()
  }
}

export const roomBodyLimit = bodyLimit({
  maxSize: 2048,
  onError: (c) => c.json({ error: 'invalid', message: '入力が長すぎます' }, 413),
})
