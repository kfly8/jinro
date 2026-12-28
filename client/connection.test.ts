import { it, expect, vi, afterEach } from 'vitest'
import { remaining, invite, key, connect, backoff } from './connection'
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
  const show = vi.fn(),
    error = vi.fn()
  const send = connect(
    { token: 'secret', roomId: 'abc', playerId: 'me', passphrase: 'test' },
    show,
    vi.fn(),
    error,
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
  first.close()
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
function network() {
  vi.useFakeTimers()
  const sockets: Socket[] = []
  class Socket {
    readyState = 1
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
  connect(seat, vi.fn(), status, vi.fn(), takeover)
  return { sockets, status, takeover, doc }
}
it('pauses on a normal server close until takeover is requested', () => {
  const { sockets, status, takeover, doc } = network()
  sockets[0].close(1000)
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
