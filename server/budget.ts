import { DurableObject } from 'cloudflare:workers'
import { createHash } from 'node:crypto'

const minute = 60000
const hour = 60 * minute
const day = 24 * hour
// A household shares one address, so leave room for retries. The AI budget is what limits the cost.
// Records named 'create' date from an hourly limit and no longer count.
const attempts = {
  room: { limit: 10, window: 10 * minute },
  join: { limit: 20, window: minute },
}
type Attempt = keyof typeof attempts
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
      CREATE TABLE IF NOT EXISTS creations (id TEXT PRIMARY KEY, ip TEXT, expires INTEGER);
      CREATE TABLE IF NOT EXISTS charges (id TEXT PRIMARY KEY, game TEXT, day INTEGER, cost REAL, pending INTEGER, expires INTEGER);
      CREATE INDEX IF NOT EXISTS games ON charges(game);
      CREATE INDEX IF NOT EXISTS days ON charges(day);
    `)
  }
  private schedule() {
    const { next } = this.db
      .exec<{ next: number | null }>(
        `SELECT min(t) AS next FROM
      (SELECT min(expires) t FROM attempts UNION ALL SELECT min(expires) FROM creations UNION ALL SELECT min(expires) FROM charges)`,
      )
      .one()
    if (next !== null) return this.ctx.storage.setAlarm(next)
  }
  async alarm() {
    const now = Date.now()
    this.db.exec('DELETE FROM attempts WHERE expires<=?', now)
    this.db.exec('DELETE FROM creations WHERE expires<=?', now)
    this.db.exec('DELETE FROM charges WHERE expires<=?', now)
    await this.schedule()
  }
  private hash(ip: string) {
    const kv = this.ctx.storage.kv
    let salt = kv.get<string>('salt')
    if (!salt) {
      salt = crypto.randomUUID()
      kv.put('salt', salt)
    }
    return createHash('sha256')
      .update(salt + rateKey(ip))
      .digest('hex')
  }
  // Records an attempt and returns 0, or returns how long to wait in ms.
  async attempt(ip: string, action: Attempt) {
    const key = this.hash(ip)
    const now = Date.now()
    const { limit, window } = attempts[action]
    // The attempt that has to expire before another one fits.
    const { until } = this.db
      .exec<{ until: number | null }>(
        `SELECT (SELECT expires FROM attempts WHERE ip=? AND action=? AND expires>?
        ORDER BY expires DESC LIMIT 1 OFFSET ?) AS until`,
        key,
        action,
        now,
        limit - 1,
      )
      .one()
    if (until !== null) return until - now
    this.db.exec('INSERT INTO attempts VALUES (?,?,?)', key, action, now + window)
    await this.schedule()
    return 0
  }
  async reserveRoom(ip: string) {
    const now = Date.now()
    const key = this.hash(ip)
    // No await between checking both limits and recording the reservation.
    const { total, local } = this.db
      .exec<{ total: number; local: number }>(
        'SELECT count(*) total, count(*) FILTER (WHERE ip=?) local FROM creations WHERE expires>?',
        key,
        now,
      )
      .one()
    if (total >= 200 || local >= 50) return null
    const id = crypto.randomUUID()
    this.db.exec('INSERT INTO creations VALUES (?,?,?)', id, key, (Math.floor(now / day) + 1) * day)
    await this.schedule()
    return id
  }
  releaseRoom(id: string) {
    this.db.exec('DELETE FROM creations WHERE id=?', id)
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
