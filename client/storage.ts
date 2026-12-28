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
