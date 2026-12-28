import type { ClientMessage, JoinResponse, RoomView, ServerMessage } from '../shared/protocol'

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
export function connect(
  seat: JoinResponse,
  show: (v: RoomView) => void,
  status: (s: string) => void,
  error: (s: string) => void,
) {
  let socket: WebSocket | undefined,
    attempt = 0,
    retry: number | undefined,
    stopped = false,
    synced = false
  let away = false
  function open() {
    if (away || stopped || (socket && socket.readyState < 2)) return
    window.clearTimeout(retry)
    status(attempt ? 'つなぎ直しています…' : '村につないでいます…')
    const url = new URL('/api/socket', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('room', seat.roomId)
    synced = false
    const ws = new WebSocket(url.href, ['jinro', seat.token])
    socket = ws
    ws.onmessage = (e) => {
      if (ws !== socket) return
      const msg: ServerMessage = JSON.parse(e.data)
      if (msg.type === 'error') {
        error(msg.message)
        if (['closed', 'not_found'].includes(msg.code) || (!synced && msg.code === 'forbidden')) {
          stopped = true
          ws.close()
        }
        return
      }
      synced = true
      attempt = 0
      status('')
      show(msg.view)
    }
    ws.onclose = () => {
      if (ws !== socket) return
      synced = false
      if (stopped) {
        status('部屋から出ました')
        return
      }
      status(
        attempt > 3
          ? 'つながりません。合言葉を確認して入り直すか、そのまま待ってね。'
          : 'つなぎ直しています…',
      )
      retry = window.setTimeout(open, backoff(attempt++))
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) open()
  })
  window.addEventListener('online', open)
  window.addEventListener('pagehide', () => {
    away = true
    window.clearTimeout(retry)
    socket?.close()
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
      localStorage.removeItem(key(seat.passphrase))
      location.assign('/')
    }
  }
}
