import { faceChanged, profile, storedSeat, trackSeat } from './storage'
import { initialProfile, joinRoom, returnOption, returnToRoom } from './entry'
import { it, expect, vi, afterEach } from 'vitest'
import { remaining, invite, key, connect, backoff } from './connection'
import { CLOSE_REPLACED, CLOSE_FLOODING, CLOSE_SEAT_REMOVED } from '../shared/protocol'
import { fixture } from '../components/fixtures'

it('uses server time with local elapsed time and stops at zero', () => {
  expect(remaining({ now: 273, endsAt: 60374 }, 100)).toBe('1:01')
  expect(remaining({ now: 273, endsAt: 60374 }, 101)).toBe('1:00')
  expect(remaining({ now: 273, endsAt: 60374 }, 90000)).toBe('0:00')
  expect(remaining({ now: 273, endsAt: null }, 0)).toBe('')
})
it('keeps equivalent phrases together and escapes the fragment', () => {
  expect(key(' Ａ・ｷﾂﾈ　いど')).toBe(key('aきつねいど'))
  expect(invite('https://local', 'あ#&')).toBe('https://local/#p=%E3%81%82%23%26')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
it('waits for a complete view, reconnects once, and never puts a token in the URL', () => {
  vi.useFakeTimers()
  const sockets: MockSocket[] = []
  class MockSocket {
    readyState = 1
    send = vi.fn()
    onclose = () => {}
    onmessage = (_e: { data: string }) => {}
    constructor(
      public url: string,
      public protocols: string[],
    ) {
      sockets.push(this)
    }
    close() {
      this.readyState = 3
      this.onclose()
    }
  }
  const doc = new EventTarget()
  vi.stubGlobal('document', doc)
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout }))
  vi.stubGlobal('location', new URL('https://example.test/r'))
  vi.stubGlobal('WebSocket', MockSocket)
  const disconnected = vi.fn()
  const show = vi.fn(),
    error = vi.fn()
  const send = connect(
    { token: 'secret', roomId: 'abc', playerId: 'me', passphrase: 'test' },
    show,
    vi.fn(),
    error,
    undefined,
    undefined,
    disconnected,
  )
  const first = sockets[0]
  expect(first.url).toBe('wss://example.test/api/socket?room=abc')
  expect(first.protocols).toEqual(['jinro', 'secret'])
  send({ type: 'sleep' })
  expect(first.send).not.toHaveBeenCalled()
  const view = fixture('night')
  first.onmessage({ data: JSON.stringify({ type: 'view', view }) })
  expect(show).toHaveBeenCalledWith(view)
  send({ type: 'sleep' })
  expect(first.send).toHaveBeenCalledWith('{"type":"sleep"}')
  disconnected.mockClear()
  first.close()
  expect(disconnected).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(499)
  expect(sockets).toHaveLength(1)
  vi.advanceTimersByTime(1)
  sockets[1].close()
  doc.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(10000)
  expect(sockets).toHaveLength(3)
  expect(backoff(1)).toBe(1000)
  expect(backoff(30)).toBe(15000)
})

const seat = { token: 'abc', playerId: 'p', passphrase: 'あおい・きつね', roomId: 'room', name: 'まめ' }
function network(removed = vi.fn()) {
  vi.useFakeTimers()
  const sockets: Socket[] = []
  class Socket {
    readyState = 1
    send = vi.fn()
    onopen = () => {}
    onmessage = (_e: { data: string }) => {}
    constructor() {
      sockets.push(this)
    }
    onclose = (_e: { code: number }) => {}
    close(code = 1006) {
      this.readyState = 3
      this.onclose({ code })
    }
  }
  const doc = new EventTarget()
  vi.stubGlobal('document', doc)
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout }))
  vi.stubGlobal('location', new URL('https://example.test/r'))
  vi.stubGlobal('WebSocket', Socket)
  const status = vi.fn()
  const takeover = vi.fn<(resume: () => void) => void>()
  connect(seat, vi.fn(), status, vi.fn(), takeover, removed)
  return { sockets, status, takeover, doc }
}
it('pauses on a replacement close until takeover is requested', () => {
  const { sockets, status, takeover, doc } = network()
  sockets[0].close(CLOSE_REPLACED)
  expect(status).toHaveBeenLastCalledWith('別の画面で開いています')
  doc.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('online'))
  vi.advanceTimersByTime(60000)
  expect(sockets).toHaveLength(1)
  takeover.mock.calls[0][0]()
  expect(sockets).toHaveLength(2)
})
it.each([{ message: '期限切れ' }, { ...seat, playerId: 'replacement' }, seat])(
  'checks the original seat after three consecutive failed opens (%o)',
  async (reply) => {
    const request = vi.fn(async () => ({ json: async () => reply }))
    vi.stubGlobal('fetch', request)
    const { sockets, status } = network()
    sockets[0].close()
    await vi.advanceTimersByTimeAsync(500)
    sockets[1].close()
    await vi.advanceTimersByTimeAsync(1000)
    expect(request).not.toHaveBeenCalled()
    sockets[2].close()
    await vi.advanceTimersByTimeAsync(1000)
    expect(request).toHaveBeenCalledWith(
      '/api/rooms/join',
      expect.objectContaining({
        method: 'POST',
        referrerPolicy: 'strict-origin',
        body: JSON.stringify({ name: seat.name, passphrase: seat.passphrase, token: seat.token }),
      }),
    )
    if (reply === seat) {
      expect(sockets).toHaveLength(4)
      sockets[3].close()
    } else expect(sockets).toHaveLength(3)
    await vi.advanceTimersByTimeAsync(60000)
    expect(vi.getTimerCount()).toBe(0)
    expect(status).toHaveBeenLastCalledWith(expect.stringContaining('ホーム'))
  },
)

it('waits ten seconds after flooding, including visibility and network changes', () => {
  const { sockets, doc, status } = network()
  sockets[0].close(CLOSE_FLOODING)
  expect(status).toHaveBeenLastCalledWith(expect.stringContaining('ゆっくり'))
  vi.advanceTimersByTime(4000)
  doc.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('online'))
  vi.advanceTimersByTime(5999)
  expect(sockets).toHaveLength(1)
  vi.advanceTimersByTime(1)
  expect(sockets).toHaveLength(2)
})
it('resumes the last active seat after a cold start, except on invitations', () => {
  const { sockets } = network()
  const data = new Map([[key(seat.passphrase), JSON.stringify(seat)]])
  const save = vi.fn(data.set.bind(data))
  vi.stubGlobal('localStorage', { getItem: data.get.bind(data), setItem: save })
  const view = fixture('night')
  const update = () => sockets[0].onmessage({ data: JSON.stringify({ type: 'view', view }) })
  update()
  update()
  expect(save).toHaveBeenCalledOnce()
  const hours = 3600_000
  vi.setSystemTime(Date.now() + 5 * hours)
  update()
  vi.setSystemTime(Date.now() + hours)
  vi.stubGlobal('location', { hash: '', assign: vi.fn() })
  const session = new Map<string, string>()
  vi.stubGlobal('sessionStorage', { getItem: session.get.bind(session), setItem: session.set.bind(session) })
  expect(returnOption()?.name).toBe(view.players[0].name)
  expect(location.assign).not.toHaveBeenCalled()
  location.hash = '#p=あさひ・うみ・ねこ'
  expect(returnOption()).toBeUndefined()
  expect(returnToRoom(seat.playerId)).toBe(false)
  location.hash = ''
  expect(returnToRoom(seat.playerId)).toBe(true)
  expect(location.assign).toHaveBeenCalledWith('/r')
  expect(storedSeat()).toEqual(seat)
  vi.setSystemTime(Date.now() + 5 * hours)
  expect(returnOption()).toBeUndefined()
})

it('ignores missing, broken and mismatched seat data and unavailable storage', () => {
  network()
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: data.get.bind(data), setItem: data.set.bind(data) })
  const remember = trackSeat(seat)
  remember(fixture('day'))
  expect(returnOption()).toBeUndefined()
  for (const raw of [
    '{',
    ...[{ token: '' }, { playerId: 'other' }, { passphrase: 'other' }, { roomId: 1 }].map((change) =>
      JSON.stringify({ ...seat, ...change }),
    ),
  ]) {
    data.set(key(seat.passphrase), raw)
    expect(returnOption()).toBeUndefined()
  }
  data.set(key(seat.passphrase), JSON.stringify(seat))
  vi.stubGlobal('sessionStorage', undefined)
  expect(returnToRoom(seat.playerId)).toBe(false)
  data.set('jinro:lastSeat', '{')
  expect(returnOption()).toBeUndefined()
  vi.stubGlobal('localStorage', undefined)
  trackSeat(seat)(fixture('day'))
  expect(returnOption()).toBeUndefined()
})

it.each([seat.token, 'new-token'])('stops retrying and only forgets the removed seat (%s)', (token) => {
  const { sockets, doc, status, takeover } = network()
  const id = key(seat.passphrase)
  const local = new Map([[id, JSON.stringify({ ...seat, token })]])
  const session = new Map([['jinro:current', id]])
  vi.stubGlobal('localStorage', {
    getItem: local.get.bind(local),
    setItem: local.set.bind(local),
    removeItem: local.delete.bind(local),
  })
  vi.stubGlobal('sessionStorage', {
    getItem: session.get.bind(session),
    removeItem: session.delete.bind(session),
  })
  trackSeat({ ...seat, token })(fixture('day'))
  expect(returnOption()).toBeDefined()
  sockets[0].close(CLOSE_SEAT_REMOVED)
  expect(!!returnOption()).toBe(token !== seat.token)
  expect(status).toHaveBeenLastCalledWith(expect.stringContaining('席がなくなった'))
  expect(local.has(id)).toBe(token !== seat.token)
  expect(session.has('jinro:current')).toBe(false)
  expect(takeover).not.toHaveBeenCalled()
  window.dispatchEvent(new Event('online'))
  doc.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(60000)
  expect(sockets).toHaveLength(1)
})

it('retries a forbidden home join once without the saved token', async () => {
  const save = vi.fn()
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(seat), setItem: save })
  const request = vi.fn(async () => ({ json: async () => ({ error: 'forbidden', message: '入れません' }) }))
  vi.stubGlobal('fetch', request)
  expect(await joinRoom(false, seat.passphrase, seat.name, 7)).toBe('入れません')
  expect(save).not.toHaveBeenCalled()
  const body = { passphrase: seat.passphrase, name: seat.name, avatar: 7 }
  expect(request).toHaveBeenCalledTimes(2)
  expect(request).toHaveBeenNthCalledWith(
    1,
    '/api/rooms/join',
    expect.objectContaining({
      referrerPolicy: 'strict-origin',
      body: JSON.stringify({ ...body, token: seat.token }),
    }),
  )
  expect(request).toHaveBeenNthCalledWith(
    2,
    '/api/rooms/join',
    expect.objectContaining({ body: JSON.stringify(body) }),
  )
})

it('treats forbidden verification as a removed seat without trying a new join', async () => {
  const request = vi.fn(async () => ({ json: async () => ({ error: 'forbidden', message: '入れません' }) }))
  vi.stubGlobal('fetch', request)
  const removed = vi.fn()
  const { sockets, status } = network(removed)
  for (const delay of [500, 1000, 60000]) {
    sockets.at(-1)!.close()
    await vi.advanceTimersByTimeAsync(delay)
  }
  expect(request).toHaveBeenCalledTimes(1)
  expect(removed).toHaveBeenCalledOnce()
  expect(status).toHaveBeenLastCalledWith(expect.stringContaining('席がなくなった'))
  expect(sockets).toHaveLength(3)
})

it('pings only while visible and replaces an unresponsive socket without waiting for close', () => {
  const { sockets, doc } = network()
  const first = sockets[0]
  first.onopen()
  vi.advanceTimersByTime(19999)
  expect(first.send).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(first.send).toHaveBeenCalledWith('ping')
  first.onmessage({ data: 'pong' })
  vi.advanceTimersByTime(20000)
  expect(first.send).toHaveBeenCalledTimes(2)
  Object.assign(doc, { hidden: true })
  doc.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(60000)
  expect(first.send).toHaveBeenCalledTimes(2)
  expect(sockets).toHaveLength(1)
  Object.assign(doc, { hidden: false })
  doc.dispatchEvent(new Event('visibilitychange'))
  expect(first.send).toHaveBeenCalledTimes(3)
  first.close = vi.fn()
  vi.advanceTimersByTime(9999)
  expect(sockets).toHaveLength(1)
  vi.advanceTimersByTime(1)
  expect(first.close).toHaveBeenCalledOnce()
  expect(sockets).toHaveLength(2)
  first.onclose({ code: 1006 })
  vi.advanceTimersByTime(20000)
  expect(sockets).toHaveLength(2)
})

it.each([true, false])('prefills and submits the chosen face (create=%s)', async (creating) => {
  const data = new Map<string, string>()
  const storage = {
    getItem: data.get.bind(data),
    setItem: data.set.bind(data),
    removeItem: data.delete.bind(data),
  }
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('sessionStorage', storage)
  vi.stubGlobal('location', { assign: vi.fn() })
  const request = vi.fn(async () => ({ json: async () => ({ ...seat, playerId: '0' }) }))
  vi.stubGlobal('fetch', request)
  profile({ name: seat.name, avatar: 0 })
  expect(initialProfile()).toEqual({ name: seat.name, avatar: 0 })
  expect(await joinRoom(creating, seat.passphrase, initialProfile().name, 11)).toBe('')
  expect(request).toHaveBeenCalledWith(
    creating ? '/api/rooms' : '/api/rooms/join',
    expect.objectContaining({
      body: JSON.stringify({ passphrase: seat.passphrase, name: seat.name, avatar: 11 }),
    }),
  )
  const view = fixture('lobby')
  expect(faceChanged(view)).toBe(!creating)
  expect(faceChanged(view)).toBe(false)
  expect(initialProfile()).toEqual({ name: seat.name, avatar: 11 })
})
