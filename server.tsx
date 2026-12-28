import { DurableObject } from 'cloudflare:workers'
import { Hono } from 'hono'
export class GameRoom extends DurableObject {}
export class BudgetGuard extends DurableObject {}
const app = new Hono()
app.get('/', (c) => c.text('ok'))
export default app
