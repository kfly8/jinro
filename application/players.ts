import { isAvatar, preset, ROLE_IDS, MAX_SEATS, type ApiError, type JoinRequest } from '../shared/protocol'
import type { Random } from '../domain/random'
import { requireValid } from '../domain/game'
import { humans, lobby, seat, type Player, type State } from './state'

export const npcNames = [
  'ソラ',
  'モモ',
  'ゲン',
  'ココ',
  'リク',
  'ユズ',
  'リン',
  'フク',
  'アオ',
  'ナナ',
  'ムギ',
  'ハナ',
  'モカ',
  'ウタ',
  'マル',
  'チコ',
  'ミケ',
]
function freeAvatars(s: State) {
  return npcNames.map((_, i) => i).filter((i) => !s.players.some((p) => p.avatar === i))
}
function add(s: State, id: string, name: string, avatar: number, npc = false) {
  requireValid(avatar >= 0 && !s.players.some((p) => p.name === name || p.id === id))
  const p = seat(id, name, avatar, npc)
  p.isHost = !s.players.length
  s.players.push(p)
  return p
}

export function joinError(s: State, input: JoinRequest, create: boolean): ApiError | undefined {
  if (!create && input.token !== undefined) return { error: 'forbidden', message: 'この席には戻れません' }
  if (s.phase !== 'lobby') return { error: 'in_progress', message: 'ゲームは始まっています' }
  if (humans(s).length >= MAX_SEATS) return { error: 'full', message: '部屋がいっぱいです' }
  if (s.players.some((p) => p.name === input.name)) return { error: 'invalid', message: '別の名前にしてね' }
}

export function join(s: State, id: string, name: string, now: number, avatar?: number) {
  requireValid(s.phase === 'lobby')
  const free = freeAvatars(s)
  add(s, id, name, isAvatar(avatar) && free.includes(avatar) ? avatar : free[0]).offline = now
  if (s.settings.seats < s.players.length) {
    const standard = preset(s.settings.seats).roles
    const wasPreset = ROLE_IDS.every((role) => s.settings.roles[role] === standard[role])
    s.settings.seats++
    if (wasPreset) s.settings.roles = preset(s.settings.seats).roles
    else s.settings.roles.villager++
  }
}

export function fillSeats(s: State, random: Random) {
  const free = freeAvatars(s)
  while (s.players.length < s.settings.seats) {
    const [i] = free.splice(Math.floor(random() * free.length), 1)
    let name = npcNames[i]
    while (s.players.some((q) => q.name === name)) name += 'ん'
    add(s, 'npc' + i, name, i, true)
  }
}

export function rematch(s: State) {
  const players = humans(s)
    .filter((q) => !q.gone)
    .map((q) => ({
      ...seat(q.id, q.name, q.avatar),
      connected: q.connected,
      isHost: q.isHost,
      offline: q.offline,
    }))
  Object.assign(s, lobby(s.passphrase), { players, settings: s.settings, serial: s.serial + 1 })
}

export function leave(s: State, q: Player, now: number) {
  if (s.phase === 'lobby') {
    s.players = s.players.filter((r) => r !== q)
    if (q.isHost && humans(s).length) (humans(s).find((r) => r.connected) ?? humans(s)[0]).isHost = true
  } else {
    q.gone = true
    q.isHost = false
    q.connected = false
    q.offline = now
  }
}

export function disconnectStale(s: State, seen: Map<string, number>, now: number, timeout: number) {
  let changed = false
  for (const p of humans(s)) {
    const last = seen.get(p.id)
    if (!p.connected || (last !== undefined && last + timeout > now)) continue
    p.connected = false
    // A silent host has already been absent for the handover period.
    p.offline = last ?? now
    changed = true
  }
  return changed
}
