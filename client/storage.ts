import { isAvatar, NAME_MAX, type JoinResponse, type RoomView } from '../shared/protocol'
import { key } from './connection'

type Profile = { name: string; avatar: number }

export function profile(value?: Profile): Partial<Profile> {
  try {
    if (value) {
      localStorage.setItem('jinro:profile', JSON.stringify(value))
      return value
    }
    const saved = JSON.parse(localStorage.getItem('jinro:profile') || '{}')
    const result: Partial<Profile> = {}
    const name = saved?.name
    if (
      typeof name === 'string' &&
      name.trim() &&
      [...name].length <= NAME_MAX &&
      !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(name)
    )
      result.name = name.trim()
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

export function storedSeat() {
  const id = sessionStorage.getItem('jinro:current')
  const seat: (JoinResponse & { name?: string }) | null = id
    ? JSON.parse(localStorage.getItem(id) || 'null')
    : null
  if (!seat || key(seat.passphrase) !== id) throw Error()
  return seat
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

export function soundChoice(value?: boolean) {
  try {
    if (value === undefined) {
      const saved = localStorage.getItem('jinro-sound')
      return saved === 'on' ? true : saved === 'off' ? false : undefined
    }
    localStorage.setItem('jinro-sound', value ? 'on' : 'off')
  } catch {
    // The toolbar keeps the choice for this page.
  }
  return value
}
