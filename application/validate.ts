import {
  CHAT_MAX,
  isAvatar,
  MAX_SEATS,
  MIN_SEATS,
  NAME_MAX,
  PASSPHRASE_MIN,
  PASSPHRASE_MAX,
  ROLE_IDS,
  type ClientMessage,
  type JoinRequest,
  type Phase,
  type RoomSettings,
  type RoleId,
} from '../shared/protocol'
import { normalize } from './passphrase'

export function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
function short(v: unknown, max: number): v is string {
  return typeof v === 'string' && !!v.trim() && [...v].length <= max && !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(v)
}
export function join(v: unknown): JoinRequest | null {
  if (
    !record(v) ||
    (v.avatar !== undefined && !isAvatar(v.avatar)) ||
    !short(v.name, NAME_MAX) ||
    !short(v.passphrase, PASSPHRASE_MAX) ||
    (v.token !== undefined && !short(v.token, 100))
  )
    return null
  const length = [...normalize(v.passphrase)].length
  if (length < PASSPHRASE_MIN || length > PASSPHRASE_MAX) return null
  return { name: v.name.trim(), avatar: v.avatar, passphrase: v.passphrase.trim(), token: v.token }
}
function role(v: unknown): v is RoleId {
  return ROLE_IDS.some((r) => r === v)
}
function settings(v: unknown): v is RoomSettings {
  if (!record(v)) return false
  const { roles, seats, daySeconds, firstNightSeer } = v
  return (
    typeof seats === 'number' &&
    Number.isInteger(seats) &&
    seats >= MIN_SEATS &&
    seats <= MAX_SEATS &&
    typeof daySeconds === 'number' &&
    [120, 180, 300].includes(daySeconds) &&
    typeof firstNightSeer === 'boolean' &&
    record(roles) &&
    Object.keys(roles).length === ROLE_IDS.length &&
    ROLE_IDS.every((r) => {
      const n = roles[r]
      return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_SEATS
    }) &&
    Object.keys(v).length === 4
  )
}
function chat(v: Record<string, unknown>): ClientMessage | null {
  const channel = v.channel
  if (channel !== 'public' && channel !== 'ghosts' && channel !== 'wolves') return null
  return short(v.text, CHAT_MAX) ? { type: 'chat', channel, text: v.text.trim() } : null
}

function claim(v: Record<string, unknown>): ClientMessage | null {
  const { result } = v
  const type = 'claim'
  if (!role(v.role)) return null
  if (result === undefined) return { type, role: v.role }
  if (
    (v.role === 'seer' || v.role === 'medium') &&
    record(result) &&
    short(result.playerId, 64) &&
    typeof result.isWolf === 'boolean'
  )
    return { type, role: v.role, result: { playerId: result.playerId, isWolf: result.isWolf } }
  return null
}

export function parse(text: string): ClientMessage | null {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return null
  }
  if (!record(v)) return null
  const { type, playerId } = v
  switch (type) {
    case 'settings':
      return settings(v.settings) ? { type, settings: v.settings } : null
    case 'kick':
    case 'vote':
    case 'target':
      return short(playerId, 64) ? { type, playerId } : null
    case 'readyToVote':
      return typeof v.ready === 'boolean' ? { type, ready: v.ready } : null
    case 'chat':
      return chat(v)
    case 'claim':
      return claim(v)
    case 'hurry':
      return typeof v.phase === 'string' && Object.keys(v).length === 2
        ? { type, phase: v.phase as Phase }
        : null
    case 'next':
      return Object.keys(v).length === 1 ? { type } : null
    case 'start':
    case 'confirmRole':
    case 'sleep':
    case 'rematch':
    case 'leave':
      return { type }
    default:
      return null
  }
}
