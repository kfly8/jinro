import { routeOf } from '../zero/shared'
import { CLOSE_REPLACED, CLOSE_FLOODING, CLOSE_SEAT_REMOVED } from '../shared/protocol'
import type { ApiError, ClientMessage, JoinResponse, RoomView, ServerMessage } from '../shared/protocol'

export function key(phrase: string) {
  return (
    'jinro:' +
    phrase
      .normalize('NFKC')
      .trim()
      .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
      .toLowerCase()
      .replace(/[\s・]/g, '')
  )
}
export function invite(origin: string, phrase: string) {
  return origin + '/#p=' + encodeURIComponent(phrase)
}
export function remaining(v: Pick<RoomView, 'now' | 'endsAt'>, elapsed: number) {
  if (v.endsAt === null) return ''
  const n = Math.max(0, Math.ceil((v.endsAt - v.now - elapsed) / 1000))
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
}
export function backoff(attempt: number) {
  return Math.min(15000, 500 * 2 ** attempt)
}
function forgetSeat(seat: JoinResponse) {
  const id = key(seat.passphrase)
  try {
    const saved: JoinResponse | null = JSON.parse(localStorage.getItem(id) || 'null')
    // A different tab may already have joined a new game with this passphrase.
    if (saved?.token === seat.token) localStorage.removeItem(id)
    if (sessionStorage.getItem('jinro:current') === id) sessionStorage.removeItem('jinro:current')
  } catch {
    // Storage can become unavailable after joining.
  }
}

export function connect(
  seat: JoinResponse & { name?: string },
  show: (v: RoomView) => void,
  status: (s: string) => void,
  error: (s: string) => void,
  takeover: (resume: () => void) => void = () => {},
  removed: () => void = () => {},
  disconnected: () => void = () => {},
) {
  let socket: WebSocket | undefined,
    attempt = 0,
    retry: number | undefined,
    stopped = false,
    synced = false
  let retryAfter = 0
  let away = false
  let checking = false
  let verified = false
  let pingTimer: number | undefined
  let pongTimer: number | undefined
  function stopHeartbeat() {
    window.clearTimeout(pingTimer)
    window.clearTimeout(pongTimer)
  }
  function ping() {
    const ws = socket
    if (document.hidden || !ws || ws.readyState !== 1 || stopped) return
    ws.send('ping')
    pongTimer = window.setTimeout(() => {
      if (socket !== ws) return
      stopHeartbeat()
      // A dead network may never deliver a close event.
      socket = undefined
      disconnected()
      synced = false
      ws.close()
      open()
    }, 10_000)
    pingTimer = window.setTimeout(ping, 20_000)
  }
  function seatGone() {
    stopped = true
    forgetSeat(seat)
    removed()
    status('席がなくなったか、部屋が閉じられました。')
  }
  async function verify() {
    checking = true
    try {
      const res = await fetch(routeOf('POST /api/rooms/join'), {
        method: 'POST',
        // Keep Origin on same-origin POSTs despite the page's no-referrer policy.
        referrerPolicy: 'strict-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: seat.name || '村人', passphrase: seat.passphrase, token: seat.token }),
      })
      const reply = (await res.json()) as JoinResponse | ApiError
      if ('message' in reply) {
        if (reply.error === 'forbidden') return seatGone()
        stopped = true
        status(reply.message + '。ホームから入り直してね。')
        return
      }
      if (reply.token !== seat.token || reply.playerId !== seat.playerId || reply.roomId !== seat.roomId) {
        stopped = true
        status('この席には戻れません。ホームから入り直してね。')
        return
      }
      attempt = 0
      verified = true
    } catch {
      stopped = true
      status('部屋を確認できません。通信を確認してホームから入り直してね。')
      return
    } finally {
      checking = false
    }
    open()
  }
  function open() {
    if (checking || document.hidden || away || stopped || (socket && socket.readyState < 2)) return
    window.clearTimeout(retry)
    const delay = retryAfter - Date.now()
    if (delay > 0) {
      retry = window.setTimeout(open, delay)
      return
    }
    status(attempt ? 'つなぎ直しています…' : '村につないでいます…')
    const url = new URL(routeOf('GET /api/socket'), location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('room', seat.roomId)
    synced = false
    // The former socket may still be closing, and its close event no longer counts.
    disconnected()
    const ws = new WebSocket(url.href, ['jinro', seat.token])
    socket = ws
    ws.onopen = () => {
      if (socket === ws && !document.hidden) pingTimer = window.setTimeout(ping, 20_000)
    }
    ws.onmessage = (e) => {
      if (ws !== socket) return
      if (e.data === 'pong') {
        window.clearTimeout(pongTimer)
        return
      }
      const msg: ServerMessage = JSON.parse(e.data)
      if (msg.type === 'error') {
        error(msg.message)
        if (['closed', 'not_found'].includes(msg.code) || (!synced && msg.code === 'forbidden')) {
          stopped = true
          ws.close()
        }
        return
      }
      verified = false
      synced = true
      attempt = 0
      status('')
      show(msg.view)
    }
    ws.onclose = (event) => {
      if (ws !== socket) return
      stopHeartbeat()
      socket = undefined
      disconnected()
      const hadView = synced
      synced = false
      if (away) return
      if (event?.code === CLOSE_SEAT_REMOVED) return seatGone()
      if (!stopped && event?.code === CLOSE_FLOODING) {
        status('少しゆっくり操作してね。10秒後につなぎ直します。')
        retryAfter = Date.now() + 10_000
        retry = window.setTimeout(open, 10_000)
        return
      }
      if (!stopped && event?.code === CLOSE_REPLACED) {
        stopped = true
        status('別の画面で開いています')
        takeover(() => {
          stopped = false
          attempt = 0
          open()
        })
        return
      }
      if (!stopped && !hadView && verified) {
        stopped = true
        status('部屋につながりません。ホームから入り直してね。')
        return
      }
      if (!stopped && !hadView && attempt >= 2) {
        void verify()
        return
      }
      if (stopped) {
        status('部屋から出ました')
        return
      }
      status('つなぎ直しています…')
      retry = window.setTimeout(open, backoff(attempt))
      if (!hadView) attempt++
    }
  }
  document.addEventListener('visibilitychange', () => {
    stopHeartbeat()
    if (document.hidden) return
    if (socket?.readyState === 1) ping()
    else open()
  })
  window.addEventListener('online', open)
  window.addEventListener('pagehide', () => {
    away = true
    stopHeartbeat()
    window.clearTimeout(retry)
    const leaving = socket
    socket = undefined
    disconnected()
    leaving?.close()
  })
  window.addEventListener('pageshow', () => {
    away = false
    open()
  })
  open()
  return (message: ClientMessage) => {
    if (!synced || socket?.readyState !== 1) {
      error('つながるまで待ってね。')
      return
    }
    socket.send(JSON.stringify(message))
    if (message.type === 'leave') {
      stopped = true
      forgetSeat(seat)
      location.assign('/')
    }
  }
}
