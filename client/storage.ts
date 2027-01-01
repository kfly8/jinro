import { isAvatar, NAME_MAX, type JoinResponse, type RoomView } from '../shared/protocol'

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

type Profile = { name: string; avatar: number }

function validName(name: unknown): name is string {
  return (
    typeof name === 'string' &&
    !!name.trim() &&
    [...name].length <= NAME_MAX &&
    !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(name)
  )
}

export function profile(value?: Profile): Partial<Profile> {
  try {
    if (value) {
      localStorage.setItem('jinro:profile', JSON.stringify(value))
      return value
    }
    const saved = JSON.parse(localStorage.getItem('jinro:profile') || '{}')
    const result: Partial<Profile> = {}
    const name = saved?.name
    if (validName(name)) result.name = name.trim()
    if (isAvatar(saved?.avatar)) result.avatar = saved.avatar
    return result
  } catch {
    return {}
  }
}

export function rememberChoice(name: string, avatar: number, newSeat?: string) {
  profile({ name, avatar })
  try {
    if (newSeat) sessionStorage.setItem('jinro:newSeat', newSeat)
    else sessionStorage.removeItem('jinro:newSeat')
  } catch {
    // The lobby hint is optional.
  }
}

// Only a new seat can have a conflict. Consume the hint on its first snapshot.
export function faceChanged(view: RoomView) {
  try {
    if (sessionStorage.getItem('jinro:newSeat') !== view.you.id) return false
    sessionStorage.removeItem('jinro:newSeat')
    const wanted = profile().avatar
    const me = view.players.find((p) => p.id === view.you.id)
    return view.phase === 'lobby' && wanted !== undefined && !!me && me.avatar !== wanted
  } catch {
    return false
  }
}

export function storedSeat(id = sessionStorage.getItem('jinro:current')) {
  const seat: (JoinResponse & { name?: string }) | null = id
    ? JSON.parse(localStorage.getItem(id) || 'null')
    : null
  if (!seat || key(seat.passphrase) !== id) throw Error()
  return seat
}

const lastKey = 'jinro:lastSeat'
const lifetime = 6 * 60 * 60 * 1000

export function trackSeat({ passphrase, roomId, playerId }: JoinResponse) {
  const id = key(passphrase)
  let next = 0
  return (view: RoomView) => {
    const at = Date.now()
    if (at < next || document.hidden) return
    next = at + 60_000
    // Joining with an existing token keeps the original nickname.
    const name = view.players.find((p) => p.id === view.you.id)?.name
    try {
      localStorage.setItem(lastKey, JSON.stringify({ id, roomId, playerId, name, at }))
    } catch {
      // Playing does not require the shortcut.
    }
  }
}

export function lastSeat() {
  try {
    const { id, roomId, playerId, name, at } = JSON.parse(localStorage.getItem(lastKey) || 'null')
    const age = Date.now() - at
    if (!Number.isSafeInteger(at) || age < 0 || age >= lifetime || !validName(name)) return
    if (![id, roomId, playerId].every((v) => typeof v === 'string' && v.trim())) return
    const seat = storedSeat(id)
    if (
      seat.roomId !== roomId ||
      seat.playerId !== playerId ||
      typeof seat.token !== 'string' ||
      !/^[\w-]+$/.test(seat.token)
    )
      return
    return { id: key(seat.passphrase), playerId: seat.playerId, name, expires: at + lifetime }
  } catch {
    return
  }
}

export function reading(value?: boolean) {
  let enabled = value ?? true
  try {
    if (value === undefined) enabled = localStorage.getItem('jinro-ruby') !== 'off'
    else localStorage.setItem('jinro-ruby', value ? 'on' : 'off')
  } catch {
    /* Reading aids work without persistent storage. */
  }

  return enabled
}

export function roomPromise(roomId?: string) {
  const key = 'jinro:promise:' + roomId
  let acknowledged = false
  try {
    if (roomId) acknowledged = localStorage.getItem(key) === 'yes'
  } catch {
    // Keep the acknowledgement in memory for this page.
  }
  return {
    acknowledged: () => acknowledged,
    accept() {
      acknowledged = true
      try {
        if (roomId) localStorage.setItem(key, 'yes')
      } catch {
        // Storage may be read-only.
      }
    },
  }
}

function preference(key: string, value?: boolean) {
  try {
    if (value === undefined) {
      const saved = localStorage.getItem(key)
      return saved === 'on' ? true : saved === 'off' ? false : undefined
    }
    localStorage.setItem(key, value ? 'on' : 'off')
  } catch {
    // The toolbar keeps the choice for this page.
  }
  return value
}

export function soundChoice(value?: boolean) {
  return preference('jinro-sound', value)
}

// A computer's own keyboard cannot type on the pad, so only touch screens start with it.
export function kanaChoice(value?: boolean) {
  return preference('jinro-kana', value) ?? matchMedia('(pointer: coarse)').matches
}
