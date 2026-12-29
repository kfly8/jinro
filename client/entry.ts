import { routeOf } from '../zero/shared'
import { AVATAR_COUNT, type JoinRequest, type JoinResponse, type ApiError } from '../shared/protocol'

import { key, lastSeat, profile, rememberChoice } from './storage'

export function returnOption() {
  if (!new URLSearchParams(location.hash.slice(1)).has('p')) return lastSeat()
}

export function returnToRoom(playerId: string | undefined) {
  const seat = returnOption()
  if (!seat || seat.playerId !== playerId) return false
  try {
    sessionStorage.setItem('jinro:current', seat.id)
    location.assign('/r')
    return true
  } catch {
    return false
  }
}

export async function suggest() {
  try {
    const res = await fetch(routeOf('GET /api/passphrase'))
    if (!res.ok) throw Error()
    return ((await res.json()) as { passphrase: string }).passphrase
  } catch {
    return ''
  }
}

/** Puts text into the box at `at` and the ones after it. A whole passphrase always starts at the first box. */
export function spread(words: string[], at: number, text: string) {
  const parts = text.split(/[\s・･、。,.]+/)
  while (parts.length > 1 && !parts[0]) parts.shift()
  if (parts.filter(Boolean).length >= words.length) at = 0
  return words.map((word, i) => (i < at ? word : parts[i - at] || (i === at ? '' : word)))
}

export function initialProfile() {
  const saved = profile()
  return { name: saved.name ?? '', avatar: saved.avatar ?? Math.floor(Math.random() * AVATAR_COUNT) }
}

export async function joinRoom(creating: boolean, passphrase: string, name: string, avatar: number) {
  try {
    const prior: JoinResponse | null = creating
      ? null
      : JSON.parse(localStorage.getItem(key(passphrase)) || 'null')
    async function submit(body: JoinRequest) {
      const res = await fetch(creating ? routeOf('POST /api/rooms') : routeOf('POST /api/rooms/join'), {
        method: 'POST',
        // Keep Origin on same-origin POSTs despite the page's no-referrer policy.
        referrerPolicy: 'strict-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      return (await res.json()) as JoinResponse | ApiError
    }
    let result = await submit({ passphrase, name, avatar, token: prior?.token })
    if (prior?.token !== undefined && 'error' in result && result.error === 'forbidden') {
      result = await submit({ passphrase, name, avatar })
    }
    if ('message' in result) {
      return result.message
    }
    const id = key(result.passphrase)
    localStorage.setItem(id, JSON.stringify({ ...result, name }))
    sessionStorage.setItem('jinro:current', id)
    const newSeat = !creating && result.token !== prior?.token
    rememberChoice(name, avatar, newSeat ? result.playerId : undefined)
    location.assign('/r')
    return ''
  } catch {
    return '入れませんでした。通信とブラウザの保存設定を確認してね。'
  }
}
