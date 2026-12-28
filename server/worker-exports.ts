import type { Context } from 'hono'

export function workerExports(c: Context) {
  return c.executionCtx.exports as Cloudflare.Exports
}
