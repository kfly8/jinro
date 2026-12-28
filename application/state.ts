import { MAX_SEATS, MIN_SEATS, preset, type RoomSettings, type RoomView } from '../shared/protocol'
import type { Game, GamePlayer } from '../domain/game'
import type { Random } from '../domain/random'
import { roleErrors } from '../domain/roles'

export type Clock = { now: number; random: Random; id?: () => string }

export interface Player extends GamePlayer {
  avatar: number
  connected: boolean
  isHost: boolean
  ready: boolean
  offline: number | null
  gone?: boolean
  /** Has not confirmed the role card of this game yet. */
  unseen?: boolean
}

export interface State extends Game {
  players: Player[]
  settings: RoomSettings
  passphrase: string
  endsAt: number | null
  started: number
  ai: RoomView['ai']
}

export function lobby(passphrase: string): State {
  return {
    passphrase,
    settings: preset(),
    players: [],
    claims: [],
    phase: 'lobby',
    day: 0,
    endsAt: null,
    log: [],
    summary: [],
    lastVote: null,
    result: null,
    ai: 'on',
    started: 0,
    round: [],
    hunter: null,
    afterHunter: 'morning',
    serial: 0,
  }
}
export function seat(id: string, name: string, avatar: number, isNpc = false): Player {
  return {
    id,
    name,
    avatar,
    isNpc,
    isHost: false,
    connected: isNpc,
    alive: true,
    left: null,
    role: null,
    ready: false,
    claim: null,
    choice: null,
    guard: null,
    offline: null,
    results: [],
  }
}
export const humans = (s: State) => s.players.filter((p) => !p.isNpc)
export function settingsErrors(s: State) {
  const { seats, roles } = s.settings
  const errors: string[] = []
  if (seats < MIN_SEATS || seats > MAX_SEATS || seats < humans(s).length)
    errors.push('参加者が入れる人数にしてね')
  return errors.concat(roleErrors(roles, seats))
}

export function restore(s: State) {
  s.claims ??= []
  for (const p of s.players) {
    p.results ??= []
    // Before selectable first readings, a seer could already have pressed sleep.
    if (s.phase === 'night' && !s.day && s.settings.firstNightSeer && p.role === 'seer' && !p.choice)
      p.ready = false
  }
}
