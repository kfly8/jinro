import { DurableObject } from 'cloudflare:workers'
import {
  MAX_SEATS,
  CLOSE_REPLACED,
  CLOSE_FLOODING,
  CLOSE_SEAT_REMOVED,
  type JoinRequest,
  type ApiError,
  type JoinResponse,
  type ServerMessage,
} from '../shared/protocol'
import { deadline, Invalid } from '../engine/game'
import { humans, lobby, type Clock } from '../engine/state'
import { project } from '../engine/project'
import { apply, begin, complete, speak, type Session } from './npc/director'
import { parse } from './validate'

interface Room extends Session {
  tokens: Record<string, string>
  expires: number
}
interface Attachment {
  id: string
  times: number[]
  strikes: number
  closed: boolean
}
const lifetime = 6 * 3600000
const clock = (): Clock => ({ now: Date.now(), random: Math.random })
const attachment = (ws: WebSocket): Attachment => ws.deserializeAttachment()
function send(ws: WebSocket, msg: ServerMessage) {
  try {
    ws.send(JSON.stringify(msg))
  } catch {
    ws.close(1011, '通信が切れました')
  }
}
function close(ws: WebSocket, code: number) {
  const a = attachment(ws)
  if (a.closed) return
  ws.serializeAttachment({ ...a, closed: true })
  ws.close(code, '接続を終了しました')
}
export class GameRoom extends DurableObject<{ AI: Ai }> {
  private remove() {
    for (const ws of this.ctx.getWebSockets()) close(ws, CLOSE_SEAT_REMOVED)
    this.ctx.storage.kv.delete('room')
    return this.ctx.storage.deleteAlarm()
  }
  private load(now: number) {
    const r = this.ctx.storage.kv.get<Room>('room')
    if (r) r.state.claims ??= []
    if (r && r.expires <= now) {
      void this.remove()
      return
    }
    return r
  }
  private save(r: Room, now: number, audience?: (id: string) => boolean) {
    if (!Object.keys(r.tokens).length) return this.remove()
    this.ctx.storage.kv.put('room', r)
    const alarm = this.ctx.storage.setAlarm(
      Math.min(r.expires, deadline(r.state), r.next ?? Infinity, r.pending?.expires ?? Infinity),
    )
    for (const ws of this.ctx.getWebSockets()) {
      const { id, closed } = attachment(ws)
      if (closed) continue
      if (!r.tokens[id]) {
        close(ws, CLOSE_SEAT_REMOVED)
        continue
      }
      if (!audience || audience(id)) send(ws, { type: 'view', view: project(r.state, id, now) })
    }
    return alarm
  }
  async enter(input: JoinRequest, create: boolean): Promise<JoinResponse | ApiError> {
    const c = clock()
    let r = this.load(c.now)
    if (create) {
      if (r) return { error: 'already_exists', message: 'この合言葉は使われています' }
      r = { tokens: {}, state: lobby(input.passphrase), expires: 0, game: '', counts: {}, hints: {} }
    }
    if (!r) return { error: 'not_found', message: '部屋が見つかりません' }
    let id = Object.keys(r.tokens).find((k) => r.tokens[k] === input.token)
    if (!id) {
      if (!create && input.token !== undefined) return { error: 'forbidden', message: 'この席には戻れません' }
      if (r.state.phase !== 'lobby') return { error: 'in_progress', message: 'ゲームは始まっています' }
      if (humans(r.state).length >= MAX_SEATS) return { error: 'full', message: '部屋がいっぱいです' }
      if (r.state.players.some((p) => p.name === input.name))
        return { error: 'invalid', message: '別の名前にしてね' }
      id = crypto.randomUUID()
      apply(r, { type: 'join', name: input.name, id }, c)
      r.tokens[id] = crypto.randomUUID()
    }
    r.expires = c.now + lifetime
    await this.save(r, c.now)
    return {
      playerId: id,
      roomId: this.ctx.id.toString(),
      passphrase: r.state.passphrase,
      token: r.tokens[id],
    }
  }
  async fetch(request: Request) {
    const c = clock()
    const r = this.load(c.now)
    const protocols = request.headers
      .get('Sec-WebSocket-Protocol')
      ?.split(',')
      .map((s) => s.trim())
    const id = r && Object.keys(r.tokens).find((k) => protocols?.[1] === r.tokens[k])
    if (
      !r ||
      !id ||
      protocols?.[0] !== 'jinro' ||
      protocols.length !== 2 ||
      request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Upgrade')?.toLowerCase() !== 'websocket'
    )
      return new Response(null, { status: 403 })
    for (const ws of this.ctx.getWebSockets(id)) close(ws, CLOSE_REPLACED)
    const [client, ws] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(ws, [id])
    ws.serializeAttachment({ id, times: [], strikes: 0, closed: false })
    apply(r, { type: 'connection', id, connected: true }, c)
    r.expires = c.now + lifetime
    await this.save(r, c.now)
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { 'Sec-WebSocket-Protocol': 'jinro' },
    })
  }
  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const a = attachment(ws)
    const c = clock()
    if (a.closed) return
    a.times = a.times.filter((t) => t > c.now - 5000)
    if (a.times.length >= 10) {
      a.strikes++
      ws.serializeAttachment(a)
      if (a.strikes >= 3) {
        close(ws, CLOSE_FLOODING)
        return this.disconnect(a.id)
      }
      return send(ws, { type: 'error', code: 'rate_limited', message: '少し待ってね' })
    }
    a.times.push(c.now)
    ws.serializeAttachment(a)
    const m =
      typeof data === 'string' && data.length <= 2048 && new TextEncoder().encode(data).length <= 2048
        ? parse(data)
        : null
    if (!m) return send(ws, { type: 'error', code: 'invalid', message: '送れない内容です' })
    const r = this.load(c.now)
    const id = a.id
    if (!r?.tokens[id]) return close(ws, CLOSE_SEAT_REMOVED)
    const old = r.state.serial
    const due = deadline(r.state) <= c.now
    if (due) {
      apply(r, { type: 'tick' }, c)
      if (old !== r.state.serial) return this.save(r, c.now)
    }
    try {
      apply(r, { type: 'message', id, message: m }, c)
    } catch (e) {
      if (!(e instanceof Invalid)) throw e
      if (due) await this.save(r, c.now)
      return send(ws, { type: 'error', code: 'forbidden', message: e.message })
    }
    if (m.type === 'leave' || m.type === 'kick') delete r.tokens[m.type === 'leave' ? id : m.playerId]
    r.expires = c.now + lifetime
    const audience = (viewer: string) => {
      if (due || viewer === id || old !== r.state.serial) return true
      const p = r.state.players.find((q) => q.id === viewer)!
      if (!p.alive) return true
      if (m.type === 'chat')
        return m.channel === 'public' || (m.channel === 'wolves' && p.role === 'werewolf')
      return !['target', 'sleep', 'vote'].includes(m.type)
    }
    await this.save(r, c.now, audience)
  }
  async webSocketClose(ws: WebSocket) {
    const a = attachment(ws)
    if (a.closed) return
    ws.serializeAttachment({ ...a, closed: true })
    return this.disconnect(a.id)
  }
  private async disconnect(id: string) {
    const c = clock()
    const r = this.load(c.now)
    if (!r?.tokens[id]) return
    apply(r, { type: 'connection', id, connected: false }, c)
    await this.save(r, c.now)
  }
  webSocketError(ws: WebSocket) {
    return this.webSocketClose(ws)
  }
  async alarm() {
    const c = clock()
    const r = this.load(c.now)
    if (!r) return
    apply(r, { type: 'tick' }, c)
    if (r.pending && r.pending.expires <= c.now) {
      const ready = r.pending.ready
      complete(r, c, ready ?? { kind: 'failure' })
    }
    const job = r.next !== undefined && r.next <= c.now ? begin(r, c) : undefined
    await this.save(r, c.now, job ? () => false : undefined)
    if (job) this.ctx.waitUntil(this.respond(job))
  }
  private async respond(job: NonNullable<ReturnType<typeof begin>>) {
    const budget = this.ctx.exports.BudgetGuard.getByName('global')
    const reply = await speak(job, this.env.AI, budget)
    // Never write a snapshot from before the asynchronous call.
    const c = clock()
    const r = this.load(c.now)
    if (!r || r.pending?.key !== job.key || deadline(r.state) <= c.now || r.pending.expires <= c.now) return
    if (r.publish && c.now < r.publish) {
      r.pending.ready = reply
      r.pending.expires = r.publish
      await this.save(r, c.now, () => false)
      return
    }
    complete(r, c, reply)
    await this.save(r, c.now)
  }
}
