import { DurableObject } from 'cloudflare:workers'
import { createHash } from 'node:crypto'

const hour = 3600000
const day = 24 * hour
// Reserve conservatively for the bounded prompt and completion, even on timeout.
export const reservation = 64
// URL canonicalizes embedded IPv4 and alternate spellings before prefix extraction.
function rateKey(ip: string) {
  if (!ip.includes(':')) return ip
  const address = new URL('http://[' + ip + ']/').hostname.slice(1, -1)
  const [left, right] = address.split('::')
  const head = left ? left.split(':') : []
  const tail = right ? right.split(':') : []
  const groups = [...head, ...Array<string>(8 - head.length - tail.length).fill('0'), ...tail]
  return groups.slice(0, 4).join(':') + '::/64'
}
export class BudgetGuard extends DurableObject {
  private get db() {
    return this.ctx.storage.sql
  }
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS attempts (ip TEXT, action TEXT, expires INTEGER);
      CREATE INDEX IF NOT EXISTS rate ON attempts(ip, action, expires);
      CREATE INDEX IF NOT EXISTS expiry ON attempts(expires);
      CREATE TABLE IF NOT EXISTS charges (id TEXT PRIMARY KEY, game TEXT, day INTEGER, cost REAL, pending INTEGER, expires INTEGER);
      CREATE INDEX IF NOT EXISTS games ON charges(game);
      CREATE INDEX IF NOT EXISTS days ON charges(day);
    `)
  }
  private schedule() {
    const { next } = this.db
      .exec<{ next: number | null }>(
        `SELECT min(t) AS next FROM
      (SELECT min(expires) t FROM attempts UNION ALL SELECT min(expires) t FROM charges)`,
      )
      .one()
    if (next !== null) return this.ctx.storage.setAlarm(next)
  }
  async alarm() {
    const now = Date.now()
    this.db.exec('DELETE FROM attempts WHERE expires<=?', now)
    this.db.exec('DELETE FROM charges WHERE expires<=?', now)
    await this.schedule()
  }
  async allow(ip: string, action: 'create' | 'join') {
    const kv = this.ctx.storage.kv
    const salt = kv.get<string>('salt') ?? crypto.randomUUID()
    kv.put('salt', salt)
    const key = createHash('sha256')
      .update(salt + rateKey(ip))
      .digest('hex')
    const now = Date.now()
    const today = Math.floor(now / day)
    const create = action === 'create'
    const total = kv.get<number>('day') === today ? (kv.get<number>('total') ?? 0) : 0
    if (create && total >= 200) return false
    const { n } = this.db
      .exec<{
        n: number
      }>('SELECT count(*) n FROM attempts WHERE ip=? AND action=? AND expires>?', key, action, now)
      .one()
    if (n >= (create ? 10 : 20)) return false
    this.db.exec('INSERT INTO attempts VALUES (?,?,?)', key, action, now + (create ? hour : 60000))
    if (create) {
      kv.put('day', today)
      kv.put('total', total + 1)
    }
    await this.schedule()
    return true
  }
  async reserve(game: string) {
    const now = Date.now()
    const today = Math.floor(now / day)
    const { daily } = this.db
      .exec<{ daily: number }>('SELECT coalesce(sum(cost),0) daily FROM charges WHERE day=?', today)
      .one()
    const { spent } = this.db
      .exec<{ spent: number }>('SELECT coalesce(sum(cost),0) spent FROM charges WHERE game=?', game)
      .one()
    if (daily + reservation > 20000 || spent + reservation > 2500) return null
    const id = crypto.randomUUID()
    // Retain the whole game's ledger across UTC midnight and until room expiry.
    this.db.exec('UPDATE charges SET expires=max(expires,?) WHERE game=?', now + 6 * hour, game)
    this.db.exec(
      'INSERT INTO charges VALUES (?,?,?,?,1,?)',
      id,
      game,
      today,
      reservation,
      Math.max((today + 1) * day, now + 6 * hour),
    )
    await this.schedule()
    return id
  }
  settle(id: string, cost: number) {
    if (Number.isFinite(cost) && cost >= 0)
      this.db.exec('UPDATE charges SET cost=?,pending=0 WHERE id=? AND pending=1', cost, id)
  }
}
