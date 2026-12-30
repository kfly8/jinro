import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { afterEach, it, expect, vi } from 'vitest'
import { BudgetGuard, reservation } from '../server/budget'
import { GameRoom } from '../server/room'
import app from '../server'
import * as phrases from '../server/passphrase'
import config from '../cloudflare.config'
import type { Session } from '../application/director'
import { lobby, seat } from '../application/state'
import { CLOSE_REPLACED, CLOSE_FLOODING, CLOSE_SEAT_REMOVED, type JoinResponse } from '../shared/protocol'

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(
      public ctx: DurableObjectState,
      public env: unknown,
    ) {}
  },
}))
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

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
  vi.stubGlobal(
    'WebSocketRequestResponsePair',
    class {
      constructor(
        public request: string,
        public response: string,
      ) {}
    },
  )
  const ctx = {
    setWebSocketAutoResponse: vi.fn(),
    getWebSocketAutoResponseTimestamp: vi.fn(() => null),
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
  for (const action of ['room', 'join'] as const) {
    for (let i = 0; i < (action === 'room' ? 10 : 20); i++)
      expect(await b.attempt('192.0.2.1', action)).toBe(0)
    expect(await b.attempt('192.0.2.1', action)).toBeGreaterThan(0)
  }
  expect(JSON.stringify(db.prepare('SELECT * FROM attempts').all())).not.toContain('192.0.2.1')
  time.mockReturnValue(60000)
  await b.alarm()
  expect(await b.attempt('192.0.2.1', 'join')).toBe(0)
  expect(db.prepare('SELECT * FROM creations').all()).toHaveLength(0)
  time.mockReturnValue(3660000)
  await b.alarm()
  expect(db.prepare('SELECT * FROM attempts').all()).toHaveLength(0)
})
const env = { AI: {} as Ai }
const input = { passphrase: 'あさひ・うみ・ねこ', name: 'あき' }
it('serves both HTTP routes, normalizes the DO name, restores tokens and expires after six hours', async () => {
  const { state, kv, setAlarm, db } = context()
  const time = vi.spyOn(Date, 'now').mockReturnValue(10)
  const idFromName = vi.fn()
  const ctx = {
    exports: {
      GameRoom: { idFromName, get: () => new GameRoom(state, env) },
      BudgetGuard: { getByName: () => new BudgetGuard(state, {}) },
    },
  } as unknown as ExecutionContext
  const post = (body: unknown, path = '', headers: Record<string, string> = { Origin: 'http://localhost' }) =>
    app.request('/api/rooms' + path, { method: 'POST', headers, body: JSON.stringify(body) }, {}, ctx)
  for (const path of ['', '/join']) {
    expect((await post(input, path, {})).status).toBe(403)
    const foreign = await post(input, path, { Origin: 'https://elsewhere.org' })
    expect(await foreign.json()).toMatchObject({ error: 'forbidden' })
  }
  for (const avatar of [-1, 17, 1.5, '1', null, true]) {
    const invalid = await post({ ...input, avatar }, '/join')
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toMatchObject({ error: 'invalid' })
  }
  const res = await post({ ...input, avatar: 16 })
  expect(res.status).toBe(200)
  expect(idFromName).toHaveBeenCalledWith('あさひうみねこ')
  const data = (await res.json()) as JoinResponse
  expect(data.passphrase).toBe(input.passphrase)
  // This stub routes every name to the same occupied room.
  const failed = await post(input)
  expect(failed.status).toBe(503)
  expect(await failed.json()).toEqual({
    error: 'unavailable',
    message: '部屋をつくれませんでした。もう一度試してね',
  })
  expect(idFromName).toHaveBeenCalledTimes(4)
  expect(
    await (await post({ ...input, avatar: 3, name: 'ふゆ', token: data.token }, '/join')).json(),
  ).toEqual(data)
  expect((kv.get('room') as Session).state.players[0]).toMatchObject({ name: input.name, avatar: 16 })
  const guest = { ...input, name: 'まめ太' }
  const stale = await post({ ...guest, token: 'stale' }, '/join')
  expect(stale.status).toBe(403)
  expect(await stale.json()).toMatchObject({ error: 'forbidden' })
  expect((await post(guest, '/join')).status).toBe(200)
  expect((await post({ ...input, name: '' })).status).toBe(400)
  expect((await post({ ...input, name: 'あ'.repeat(800) })).status).toBe(413)
  expect(db.prepare('SELECT * FROM creations').all()).toHaveLength(1)
  expect(db.prepare("SELECT * FROM attempts WHERE action='room'").all()).toHaveLength(6)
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
it('silently replaces taken or non-generated phrases and charges once per room', async () => {
  const { state, db } = context()
  const rooms = new Map<string, GameRoom>()
  const get = (id: string) => {
    if (!rooms.has(id)) rooms.set(id, new GameRoom(context().state, env))
    return rooms.get(id)
  }
  const budget = new BudgetGuard(state, {})
  const reserve = vi.spyOn(budget, 'reserveRoom')
  const ctx = {
    exports: {
      GameRoom: { idFromName: (name: string) => name, get },
      BudgetGuard: { getByName: () => budget },
    },
  } as unknown as ExecutionContext
  const create = async (passphrase: string) => {
    const res = await app.request(
      '/api/rooms',
      {
        method: 'POST',
        headers: { Origin: 'http://localhost' },
        body: JSON.stringify({ ...input, passphrase }),
      },
      {},
      ctx,
    )
    expect(res.status).toBe(200)
    return res.json() as Promise<JoinResponse>
  }
  const suggest = vi.spyOn(phrases, 'suggest')
  await create(input.passphrase)
  for (const [submitted, replacement] of [
    [input.passphrase, 'ねこ・ねこ・ねこ'],
    ['ひみつ・うみ・ねこ', 'そら・うみ・ねこ'],
    [' あさひ・ねこ・うみ ', 'うみ・ねこ・そら'],
    ['', 'あさひ・そら・ねこ'],
  ]) {
    suggest.mockReturnValueOnce(replacement)
    expect((await create(submitted)).passphrase).toBe(replacement)
  }
  expect(reserve).toHaveBeenCalledTimes(5)
  expect(db.prepare('SELECT * FROM creations').all()).toHaveLength(5)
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
  let data = { id, lastMessage: Date.now(), times: [], strikes: 0, closed: false }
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
  s.phase = 'day'
  s.day = 1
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
  const { state, kv, setAlarm, sockets } = context()
  const time = vi.spyOn(Date, 'now').mockReturnValue(1000)
  sockets.push(connection('a') as unknown as WebSocket)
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
it('says how long to wait and ignores records of the former hourly limit', async () => {
  const { state, db } = context()
  const b = new BudgetGuard(state, {})
  const time = vi.spyOn(Date, 'now')
  for (let i = 0; i < 10; i++) {
    time.mockReturnValue(i * 1000)
    expect(await b.attempt('192.0.2.1', 'room')).toBe(0)
  }
  expect(await b.attempt('192.0.2.1', 'room')).toBe(591000)
  time.mockReturnValue(600000)
  expect(await b.attempt('192.0.2.1', 'room')).toBe(0)
  expect(await b.attempt('192.0.2.1', 'room')).toBe(1000)
  db.exec("UPDATE attempts SET action='create', expires=9000000000")
  expect(await b.attempt('192.0.2.1', 'room')).toBe(0)
})
it('shares limits within a canonical IPv6 /64 but not across prefixes or IPv4 hosts', async () => {
  const { state } = context()
  const b = new BudgetGuard(state, {})
  for (let i = 0; i < 10; i++) expect(await b.attempt('2001:0db8:0:0001::' + i, 'room')).toBe(0)
  expect(await b.attempt('2001:db8:0:1:ffff:ffff:ffff:ffff', 'room')).toBeGreaterThan(0)
  expect(await b.attempt('2001:db8:0:2::1', 'room')).toBe(0)
  for (let i = 1; i <= 20; i++) expect(await b.attempt('2001:db8::' + i, 'join')).toBe(0)
  expect(await b.attempt('2001:db8:0:0:1234::1', 'join')).toBeGreaterThan(0)
  expect(await b.attempt('2001:db8:0:1::1', 'join')).toBe(0)
  for (let i = 0; i < 20; i++) await b.attempt('192.0.2.1', 'join')
  expect(await b.attempt('192.0.2.2', 'join')).toBe(0)
})

function connectedRoom(lifetime = 10000) {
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
    expires: Date.now() + lifetime,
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
it('gives up the seat when leaving at the moment a phase ends', async () => {
  const time = vi.spyOn(Date, 'now').mockReturnValue(1000)
  const { room, guest, kv } = connectedRoom()
  const saved = kv.get('room') as Session & { tokens: Record<string, string>; expires: number }
  saved.state.players.push(seat('c', 'う', 2, true), seat('d', 'え', 3, true))
  saved.state.phase = 'morning'
  saved.state.endsAt = 2000
  saved.expires = 1e9
  for (const p of saved.state.players) p.role = p.id === 'b' ? 'werewolf' : 'villager'
  kv.put('room', saved)
  time.mockReturnValue(2000)
  await room.webSocketMessage(guest, '{"type":"leave"}')
  const after = kv.get('room') as typeof saved
  expect(after.state.phase).toBe('day')
  expect(after.tokens).not.toHaveProperty('b')
  expect(after.state.players.find((p) => p.id === 'b')).toMatchObject({ gone: true, connected: false })
})
it('closes only the replaced connection with 1000 and keeps the new seat online', async () => {
  const { room, state, host, guest, kv, sockets } = connectedRoom()
  const replacement = connection('b') as unknown as WebSocket
  Object.assign(state, {
    getWebSockets: (id?: string) => sockets.filter((ws) => !id || ws.deserializeAttachment().id === id),
    acceptWebSocket: (ws: WebSocket) => sockets.push(ws),
  })
  const req = upgrade('guest')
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

it('reserves only available daily slots across concurrent requests, refunds and UTC rollover', async () => {
  const { state, db } = context()
  const time = vi.spyOn(Date, 'now').mockReturnValue(1)
  const b = new BudgetGuard(state, {})
  const local = await Promise.all(Array.from({ length: 51 }, () => b.reserveRoom('192.0.2.1')))
  expect(local.filter(Boolean)).toHaveLength(50)
  expect(JSON.stringify(db.prepare('SELECT * FROM creations').all())).not.toContain('192.0.2.1')
  b.releaseRoom(local[0]!)
  expect(await b.reserveRoom('192.0.2.1')).toBeTruthy()
  const others = await Promise.all(Array.from({ length: 151 }, (_, i) => b.reserveRoom('client' + i)))
  expect(others.filter(Boolean)).toHaveLength(150)
  b.releaseRoom(others[0]!)
  b.releaseRoom(others[0]!)
  expect(await b.reserveRoom('extra')).toBeTruthy()
  expect(await b.reserveRoom('extra')).toBeNull()
  time.mockReturnValue(86400000)
  await b.alarm()
  expect(db.prepare('SELECT * FROM creations').all()).toHaveLength(0)
  expect(await b.reserveRoom('192.0.2.1')).toBeTruthy()
})

it('keeps error logs without invocation records or raw exception data', async () => {
  expect(config.worker.observability.logs).toMatchObject({ enabled: true, invocationLogs: false })
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const getByName = () => {
    throw Error('private token')
  }
  const ctx = { exports: { BudgetGuard: { getByName } } }
  const response = await app.request(
    '/api/rooms',
    { method: 'POST', headers: { Origin: 'http://localhost' } },
    {},
    ctx as unknown as ExecutionContext,
  )
  expect(response.status).toBe(500)
  expect(log.mock.calls).toEqual([['Worker request failed']])
})

it('uses auto-response times, message times and restored sockets without extending room expiry', async () => {
  const time = vi.spyOn(Date, 'now').mockReturnValue(0)
  const { state, kv, host, guest, sockets } = connectedRoom()
  expect(state.setWebSocketAutoResponse).toHaveBeenCalledWith({ request: 'ping', response: 'pong' })
  const r = kv.get('room') as Session & { expires: number }
  r.expires = 900000
  r.state.phase = 'day'
  r.state.endsAt = 180000
  kv.put('room', r)
  vi.mocked(state.getWebSocketAutoResponseTimestamp).mockImplementation((ws) =>
    ws === host ? new Date(40000) : null,
  )
  time.mockReturnValue(20000)
  const room = new GameRoom(state, env)
  await room.webSocketMessage(guest, '{"type":"readyToVote","ready":false}')
  const expiry = (kv.get('room') as typeof r).expires
  time.mockReturnValue(60000)
  await new GameRoom(state, env).alarm()
  expect(state.storage.setAlarm).toHaveBeenLastCalledWith(80000)
  expect((kv.get('room') as typeof r).expires).toBe(expiry)
  expect((kv.get('room') as Session).state.players.every((p) => p.connected)).toBe(true)
  time.mockReturnValue(80000)
  await new GameRoom(state, env).alarm()
  expect(guest.close).toHaveBeenCalledOnce()
  expect(host.close).not.toHaveBeenCalled()
  expect(state.storage.setAlarm).toHaveBeenLastCalledWith(100000)
  sockets.length = 0
  await new GameRoom(state, env).alarm()
  expect((kv.get('room') as Session).state.players.every((p) => !p.connected)).toBe(true)
})

it('hands over a silent host before deciding readiness and polls the lobby once per minute', async () => {
  const time = vi.spyOn(Date, 'now').mockReturnValue(0)
  const { state, room, kv, host, guest } = connectedRoom(900000)
  await room.webSocketMessage(guest, '{"type":"chat","channel":"public","text":"やあ"}')
  expect(guest.send).toHaveBeenCalledWith(expect.stringContaining('"forbidden"'))
  await room.alarm()
  expect(state.storage.setAlarm).toHaveBeenLastCalledWith(60000)
  const r = kv.get('room') as Session
  r.state.phase = 'day'
  r.state.endsAt = 180000
  kv.put('room', r)
  time.mockReturnValue(60000)
  await room.webSocketMessage(guest, '{"type":"readyToVote","ready":true}')
  const after = (kv.get('room') as Session).state
  expect(after.phase).toBe('vote')
  expect(after.players[0].connected).toBe(false)
  expect(after.players[1].isHost).toBe(true)
  expect(host.close).toHaveBeenCalledOnce()
})

function upgrade(token: string) {
  return new Request('https://example.org/api/socket', {
    headers: {
      Origin: 'https://example.org',
      Upgrade: 'websocket',
      'Sec-WebSocket-Protocol': 'jinro, ' + token,
    },
  })
}

it('persists a flood block for ten seconds and permits only ten upgrades per seat in a rolling minute', async () => {
  const time = vi.spyOn(Date, 'now').mockReturnValue(0)
  const { state, room, guest, sockets, kv } = connectedRoom(900000)
  for (let i = 0; i < 15; i++) await room.webSocketMessage(guest, 'ping')
  expect(guest.deserializeAttachment().times).toHaveLength(0)
  for (let i = 0; i < 13; i++)
    await room.webSocketMessage(guest, '{"type":"chat","channel":"public","text":"やあ"}')
  const req = upgrade('guest')
  time.mockReturnValue(9999)
  expect((await new GameRoom(state, env).fetch(req)).status).toBe(429)
  Object.assign(state, {
    getWebSockets: (id?: string) => sockets.filter((ws) => !id || ws.deserializeAttachment().id === id),
    acceptWebSocket: (ws: WebSocket) => sockets.push(ws),
  })
  vi.stubGlobal(
    'WebSocketPair',
    class {
      0 = {}
      1 = connection('b')
    },
  )
  vi.stubGlobal(
    'Response',
    class {
      status: number
      constructor(_body: null, init: ResponseInit) {
        this.status = init.status!
      }
    },
  )
  time.mockReturnValue(10000)
  for (let i = 0; i < 10; i++) expect((await new GameRoom(state, env).fetch(req)).status).toBe(101)
  expect((await room.fetch(req)).status).toBe(429)
  time.mockReturnValue(69999)
  expect((await room.fetch(req)).status).toBe(429)
  expect((kv.get('room') as Session).state.players[0].connected).toBe(false)
  time.mockReturnValue(70000)
  expect((await room.fetch(req)).status).toBe(101)
})

it('does not start inference for a silent phone or keep waking an empty lobby', async () => {
  const time = vi.spyOn(Date, 'now').mockReturnValue(0)
  const { state, room, kv } = connectedRoom()
  const r = kv.get('room') as Session & { expires: number }
  r.expires = 900000
  r.state.phase = 'day'
  r.state.endsAt = 180000
  r.state.players.push(seat('npc', 'ゲン', 2, true))
  r.next = 60000
  r.publish = 65000
  kv.put('room', r)
  time.mockReturnValue(60000)
  await room.alarm()
  expect(state.waitUntil).not.toHaveBeenCalled()
  expect((kv.get('room') as Session).state.players.slice(0, 2).every((p) => !p.connected)).toBe(true)
  r.state.phase = 'lobby'
  r.state.endsAt = null
  r.next = undefined
  kv.put('room', r)
  await room.alarm()
  expect(state.storage.setAlarm).toHaveBeenLastCalledWith(r.expires)
})

it('broadcasts vote counts without exposing ballots or who is ready', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(1000)
  const { room, host, guest, kv } = connectedRoom()
  const saved = kv.get('room') as Session
  saved.state.phase = 'vote'
  saved.state.endsAt = 45000
  saved.state.players[0].role = 'werewolf'
  saved.state.players[1].role = 'villager'
  kv.put('room', saved)
  await room.webSocketMessage(host, '{"type":"vote","playerId":"b"}')
  const view = JSON.parse(vi.mocked(guest.send).mock.calls.at(-1)![0] as string).view
  expect(view.waiting).toBe(1)
  expect(view.lastVote).toBeNull()
  expect(view.players[0]).toMatchObject({ ready: false, role: null })
  expect(view.prompts[0].chosen).toBeNull()
})

it('restores the choice for a seer who slept under the old first-night rules', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(9000)
  const { room, host, kv } = connectedRoom()
  const saved = kv.get('room') as Session
  saved.state.phase = 'night'
  saved.state.endsAt = 60000
  saved.state.players.forEach((p) => (p.ready = true))
  saved.state.players[0].role = 'seer'
  saved.state.players[1].role = 'werewolf'
  kv.put('room', saved)
  await room.webSocketMessage(host, '{"type":"target","playerId":"b"}')
  const after = (kv.get('room') as Session).state
  expect(after.phase).toBe('morning')
  expect(after.players[0].results).toEqual([{ id: 'b', wolf: true, day: 0 }])
})
