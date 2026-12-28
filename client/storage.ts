import type { JoinResponse } from '../shared/protocol'
import { key } from './connection'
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
