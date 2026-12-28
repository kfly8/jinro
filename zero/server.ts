import { createFactory } from 'hono/factory'

type WorkerEnv = { Bindings: { AI: Ai; ASSETS: Fetcher } }
export const { createApp, defineHandler, defineMiddleware } = createFactory<WorkerEnv>()
