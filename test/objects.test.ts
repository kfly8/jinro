import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { afterEach, it, expect, vi } from 'vitest'
import { BudgetGuard, reservation } from '../server/budget'
import { GameRoom } from '../server/room'
import app from '../server'
import type { Session } from '../server/npc/director'
import { lobby, seat } from '../engine/state'
import { CLOSE_REPLACED, CLOSE_FLOODING, CLOSE_SEAT_REMOVED, type JoinResponse } from '../shared/protocol'

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(
      public ctx: DurableObjectState,
      public env: unknown,
    ) {}
  },
}))
afterEach(() => vi.restoreAllMocks())

function context() {
  const db = new DatabaseSync(':memory:')
  const cache = new Map<string, unknown>()
  const kv = {
    get: (key: string) => structuredClone(cache.get(key)),
    put: (key: string, v: unknown) => cache.set(key, structuredClone(v)),
    delete: (key: string) => cache.delete(key),
  }
  const sql = {
    exec: (query: string, ...values: SQLInputValue[]) => {
      if (!values.length && query.includes('CREATE TABLE')) return db.exec(query)
      const rows = db.prepare(query).all(...values)
      return { one: () => rows[0] }
    },
  }
  const setAlarm = vi.fn()
  const sockets: WebSocket[] = []
  const ctx = {
    storage: { sql, kv, setAlarm, deleteAlarm: vi.fn() },
    getWebSockets: () => sockets,
    id: { toString: () => 'room' },
    exports: {},
    waitUntil: vi.fn(),
  }
  return { state: ctx as unknown as DurableObjectState, kv, db, setAlarm, sockets }
}
it('reserves against the game and UTC day, settles once and retains unpaid reservations', async () => {
  const { state } = context()
  const b = new BudgetGuard(state, {})
  const time = vi.spyOn(Date, 'now').mockReturnValue(86400000 - 1)
  const id = await b.reserve('g')
  b.settle(id!, 4)
  b.settle(id!, 0)
  for (let i = 0; i < 39; i++) expect(await b.reserve('g')).toBeTruthy()
  expect(await b.reserve('g')).toBeNull()
  const remaining = Math.floor((20000 - 2500) / reservation)
  for (let i = 0; i < remaining; i++) expect(await b.reserve('other' + i)).toBeTruthy()
  expect(await b.reserve('fresh')).toBeNull()
  time.mockReturnValue(86400000)
  await b.alarm()
  expect(await b.reserve('g')).toBeNull()
  expect(await b.reserve('fresh')).toBeTruthy()
})
it('limits attempts, stores only salted hashes and expires them on alarm', async () => {
  const { state, db } = context()
  const b = new BudgetGuard(state, {})
  const time = vi.spyOn(Date, 'now').mockReturnValue(0)
  for (const action of ['create', 'join'] as const) {
    for (let i = 0; i < (action === 'create' ? 10 : 20); i++)
      expect(await b.allow('192.0.2.1', action)).toBe(true)
    expect(await b.allow('192.0.2.1', action)).toBe(false)
  }
  expect(JSON.stringify(db.prepare('SELECT * FROM attempts').all())).not.toContain('192.0.2.1')
  time.mockReturnValue(60000)
  await b.alarm()
  expect(await b.allow('192.0.2.1', 'join')).toBe(true)
  for (let i = 0; i < 190; i++) expect(await b.allow('client' + i, 'create')).toBe(true)
  expect(await b.allow('extra', 'create')).toBe(false)
  time.mockReturnValue(3660000)
  await b.alarm()
  expect(db.prepare('SELECT * FROM attempts').all()).toHaveLength(0)
})
const env = { AI: {} as Ai }
const input = { passphrase: 'あおい・うみ', name: 'あき' }
it('serves both HTTP routes, normalizes the DO name, restores tokens and expires after six hours', async () => {
  const { state, kv, setAlarm } = context()
  const time = vi.spyOn(Date, 'now').mockReturnValue(10)
  const idFromName = vi.fn()
  const ctx = {
    exports: {
      GameRoom: { idFromName, get: () => new GameRoom(state, env) },
      BudgetGuard: { getByName: () => new BudgetGuard(state, {}) },
    },
  } as unknown as ExecutionContext
  const post = (body: unknown, path = '') =>
    app.request('/api/rooms' + path, { method: 'POST', body: JSON.stringify(body) }, {}, ctx)
  const res = await post(input)
  expect(res.status).toBe(200)
  expect(idFromName).toHaveBeenCalledWith('あおいうみ')
  const data = (await res.json()) as JoinResponse
  expect((await post(input)).status).toBe(409)
  expect(await (await post({ ...input, token: data.token }, '/join')).json()).toEqual(data)
  const guest = { ...input, name: 'まめ太' }
  const stale = await post({ ...guest, token: 'stale' }, '/join')
  expect(stale.status).toBe(403)
  expect(await stale.json()).toMatchObject({ error: 'forbidden' })
  expect((await post(guest, '/join')).status).toBe(200)
  expect((await post({ name: 'a' })).status).toBe(400)
  expect((await post({ ...input, name: 'あ'.repeat(800) })).status).toBe(413)
  expect(setAlarm).toHaveBeenCalledWith(21600010)
  const room = new GameRoom(state, env)
  const socket = (origin: string, token: string) =>
    room.fetch(
      new Request('https://example.org/api/socket', {
        headers: {
          Origin: origin,
          Upgrade: 'websocket',
          'Sec-WebSocket-Protocol': 'jinro, ' + token,
        },
      }),
    )
  expect((await socket('https://elsewhere.org', data.token)).status).toBe(403)
  expect((await socket('https://example.org', 'fake')).status).toBe(403)
  time.mockReturnValue(21600010)
  await room.alarm()
  expect(kv.get('room')).toBeUndefined()
})
it('recovers a pending line once after eviction and ignores duplicate alarms', async () => {
  const { state, kv } = context()
  vi.spyOn(Date, 'now').mockReturnValue(20000)
  const s = lobby('てすと')
  s.phase = 'day'
  s.endsAt = 50000
  s.players = [{ ...seat('a', 'あ', 0), connected: true }, seat('b', 'い', 1, true)]
  kv.put('room', {
    state: s,
    tokens: { a: 'token' },
    expires: 99999,
    game: 'g',
    counts: {},
    hints: {},
    pending: { expires: 15000, key: 'k', speaker: 'b', intent: { kind: 'greet' } },
  })
  await new GameRoom(state, env).alarm()
  await new GameRoom(state, env).alarm()
  const r = kv.get('room') as Session
  expect(r.state.log.filter((e) => e.kind === 'chat')).toHaveLength(1)
  expect(r.state.ai).toBe('on')
  expect(r.failures).toBe(1)
})

function connection(id: string) {
  let data = { id, times: [], strikes: 0, closed: false }
  return {
    deserializeAttachment: () => structuredClone(data),
    serializeAttachment: (next: typeof data) => {
      data = next
    },
    close: vi.fn(),
    send: vi.fn(),
  }
}
it('handles a human command during inference and discards the late line after a phase change', async () => {
  const { state, kv, sockets } = context()
  const time = vi.spyOn(Date, 'now').mockReturnValue(1000)
  const waitUntil = vi.fn()
  const settle = vi.fn()
  Object.assign(state, {
    waitUntil,
    exports: { BudgetGuard: { getByName: () => ({ reserve: async () => 'ticket', settle }) } },
  })
  const deferred = Promise.withResolvers<unknown>()
  const run = vi.fn(() => deferred.promise)
  const room = new GameRoom(state, { AI: { run } as unknown as Ai })
  const s = lobby('あいことば')
  s.phase = 'day'
  s.endsAt = 120000
  s.players = [
    seat('a', 'あ', 0),
    seat('b', 'い', 1, true),
    seat('c', 'う', 2, true),
    seat('d', 'え', 3, true),
  ]
  s.players.forEach((p, i) => {
    p.connected = true
    p.role = i === 0 ? 'werewolf' : 'villager'
  })
  const ws = connection('a') as unknown as WebSocket
  sockets.push(ws)
  kv.put('room', {
    state: s,
    tokens: { a: 'token' },
    expires: 999999,
    game: 'g',
    counts: {},
    hints: {},
    next: 1000,
    publish: 5000,
  })
  await room.alarm()
  expect(run).toHaveBeenCalledOnce()
  time.mockReturnValue(2000)
  await room.webSocketMessage(ws, '{"type":"readyToVote","ready":true}')
  expect((kv.get('room') as Session).state.phase).toBe('vote')
  deferred.resolve({ choices: [{ message: { content: '{"say":"遅れたよ"}' } }], usage: { neurons: 5 } })
  await waitUntil.mock.calls[0][0]
  expect(settle).toHaveBeenCalledWith('ticket', 5)
  expect((kv.get('room') as Session).state.log).toHaveLength(0)
})
it('persists the frame limiter on the socket and closes repeat violators', async () => {
  const { state, kv, sockets } = context()
  const ws = connection('a') as unknown as WebSocket
  sockets.push(ws)
  const s = lobby('あいことば')
  s.players = [{ ...seat('a', 'あ', 0), connected: true }]
  kv.put('room', {
    state: s,
    tokens: { a: 'token' },
    expires: Date.now() + 999999,
    game: '',
    counts: {},
    hints: {},
  })
  for (let i = 0; i < 13; i++)
    await new GameRoom(state, env).webSocketMessage(ws, '{"type":"chat","channel":"public","text":"やあ"}')
  expect((kv.get('room') as Session).state.log).toHaveLength(10)
  expect(ws.close).toHaveBeenCalledOnce()
  expect(CLOSE_FLOODING).toBe(1008)
  expect(ws.close).toHaveBeenCalledWith(CLOSE_FLOODING, expect.any(String))
  expect((kv.get('room') as Session).state.players[0].connected).toBe(false)
})
it('holds a fast answer until its speaking time even across eviction', async () => {
  const { state, kv, setAlarm } = context()
  const time = vi.spyOn(Date, 'now').mockReturnValue(1000)
  const waitUntil = vi.fn()
  Object.assign(state, {
    waitUntil,
    exports: { BudgetGuard: { getByName: () => ({ reserve: async () => 'ticket', settle: vi.fn() }) } },
  })
  const ai = {
    run: async () => ({ choices: [{ message: { content: '{"say":"こんにちは"}' } }], usage: { neurons: 4 } }),
  } as unknown as Ai
  const s = lobby('てすと')
  s.phase = 'day'
  s.endsAt = 50000
  s.players = [{ ...seat('a', 'あ', 0), connected: true }, seat('b', 'い', 1, true)]
  kv.put('room', {
    state: s,
    tokens: { a: 'token' },
    expires: 99999,
    game: 'g',
    counts: {},
    hints: {},
    next: 1000,
    publish: 6000,
  })
  await new GameRoom(state, { AI: ai }).alarm()
  await waitUntil.mock.calls[0][0]
  expect(setAlarm).toHaveBeenLastCalledWith(6000)
  expect((kv.get('room') as Session).state.log).toHaveLength(0)
  time.mockReturnValue(6000)
  await new GameRoom(state, env).alarm()
  expect((kv.get('room') as Session).state.log.at(-1)?.text).toBe('こんにちは')
})
it('shares limits within a canonical IPv6 /64 but not across prefixes or IPv4 hosts', async () => {
  const { state } = context()
  const b = new BudgetGuard(state, {})
  for (let i = 0; i < 10; i++) expect(await b.allow('2001:0db8:0:0001::' + i, 'create')).toBe(true)
  expect(await b.allow('2001:db8:0:1:ffff:ffff:ffff:ffff', 'create')).toBe(false)
  expect(await b.allow('2001:db8:0:2::1', 'create')).toBe(true)
  for (let i = 1; i <= 20; i++) expect(await b.allow('2001:db8::' + i, 'join')).toBe(true)
  expect(await b.allow('2001:db8:0:0:1234::1', 'join')).toBe(false)
  expect(await b.allow('2001:db8:0:1::1', 'join')).toBe(true)
  for (let i = 0; i < 20; i++) await b.allow('192.0.2.1', 'join')
  expect(await b.allow('192.0.2.2', 'join')).toBe(true)
})

function connectedRoom() {
  const { state, kv, sockets } = context()
  const s = lobby('あいことば')
  s.players = [
    { ...seat('a', 'あ', 0), connected: true, isHost: true },
    { ...seat('b', 'い', 1), connected: true },
  ]
  const room = new GameRoom(state, env)
  const host = connection('a') as unknown as WebSocket
  const guest = connection('b') as unknown as WebSocket
  sockets.push(host, guest)
  kv.put('room', {
    state: s,
    tokens: { a: 'host', b: 'guest' },
    expires: Date.now() + 10000,
    game: '',
    counts: {},
    hints: {},
  })
  return { state, kv, room, host, guest, sockets }
}

it.each(['kick', 'leave', 'expire'])('closes removed seats with 4001 on %s', async (reason) => {
  const time = vi.spyOn(Date, 'now').mockReturnValue(1000)
  const { room, host, guest } = connectedRoom()
  if (reason === 'expire') {
    time.mockReturnValue(11000)
    await room.alarm()
    expect(host.close).toHaveBeenCalledWith(CLOSE_SEAT_REMOVED, expect.any(String))
  } else {
    if (reason === 'kick') await room.webSocketMessage(host, '{"type":"kick","playerId":"b"}')
    else await room.webSocketMessage(guest, '{"type":"leave"}')
    expect(host.close).not.toHaveBeenCalled()
  }
  expect(CLOSE_SEAT_REMOVED).toBe(4001)
  expect(guest.close).toHaveBeenCalledWith(CLOSE_SEAT_REMOVED, expect.any(String))
})
it('closes only the replaced connection with 1000 and keeps the new seat online', async () => {
  const { room, state, host, guest, kv, sockets } = connectedRoom()
  const replacement = connection('b') as unknown as WebSocket
  Object.assign(state, {
    getWebSockets: (id?: string) => sockets.filter((ws) => !id || ws.deserializeAttachment().id === id),
    acceptWebSocket: (ws: WebSocket) => sockets.push(ws),
  })
  const req = new Request('https://example.org/api/socket', {
    headers: {
      Origin: 'https://example.org',
      Upgrade: 'websocket',
      'Sec-WebSocket-Protocol': 'jinro, guest',
    },
  })
  vi.stubGlobal(
    'WebSocketPair',
    class {
      0 = {}
      1 = replacement
    },
  )
  // Node's Response constructor does not support WebSocket upgrades.
  vi.stubGlobal('Response', class {})
  try {
    await room.fetch(req)
  } finally {
    vi.unstubAllGlobals()
  }
  expect(CLOSE_REPLACED).toBe(1000)
  expect(guest.close).toHaveBeenCalledWith(CLOSE_REPLACED, expect.any(String))
  expect(host.close).not.toHaveBeenCalled()
  await room.webSocketClose(guest)
  expect((kv.get('room') as Session).state.players[1].connected).toBe(true)
  expect(replacement.close).not.toHaveBeenCalled()
  await room.webSocketClose(replacement)
  expect(replacement.close).not.toHaveBeenCalled()
  expect((kv.get('room') as Session).state.players[1].connected).toBe(false)
})
