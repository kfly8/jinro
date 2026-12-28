import { DurableObject } from 'cloudflare:workers'
import { Hono } from 'hono'
import { registerPages } from './pages'
export class GameRoom extends DurableObject {}
export class BudgetGuard extends DurableObject {}
const app = new Hono()
registerPages(app)
export default app
