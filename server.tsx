import { createApp } from './zero/server'
import { routes } from './route-table.gen'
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
const app = createApp()
app.onError((_error, c) => {
  console.error('Worker request failed')
  return c.text('通信エラーが発生しました', 500)
})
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

for (const { method, path, handler } of routes) app.on(method, path, handler)
export default app
