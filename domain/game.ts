export const ROLE_IDS = [
  'villager',
  'werewolf',
  'madman',
  'seer',
  'medium',
  'knight',
  'jester',
  'fox',
  'hunter',
  'nekomata',
] as const
export type RoleId = (typeof ROLE_IDS)[number]

export type Team = 'village' | 'wolves' | 'fox' | 'jester'

export type RoleCounts = Record<RoleId, number>

export type Phase =
  | 'lobby'
  | 'role'
  | 'night'
  | 'morning' // result of the night is shown
  | 'day' // discussion
  | 'vote'
  | 'runoff' // second vote between tied players
  | 'verdict' // result of the vote is shown
  | 'hunter' // a hunter who just left picks someone
  | 'ended'

export type LogChannel = 'public' | 'wolves' | 'ghosts' | 'private'

export interface LogEntry {
  id: number
  day: number
  phase: Phase
  channel: LogChannel
  kind: 'system' | 'chat' | 'claim' | 'result' | 'vote'
  /** Player id of the speaker, or null for the narrator. */
  from: string | null
  text: string
  /** Id of the earlier public line that this one answers. */
  replyTo?: number
}

export type Choice =
  | {
      type: 'target'
      ability: 'attack' | 'divine' | 'guard' | 'shoot'
      candidates: string[]
      chosen: string | null
    }
  | { type: 'vote'; candidates: string[]; chosen: string | null }

export interface VoteResult {
  day: number
  round: 1 | 2
  /** `random`: a human ran out of time. `reason`: why an AI player voted so, from public facts only. */
  votes: { from: string; to: string; random?: boolean; reason?: string }[]
  exiled: string | null
}

export interface PublicClaim {
  from: string
  role: RoleId
  day: number
  result?: { playerId: string; isWolf: boolean }
  // Earlier games lack the log id of the first report.
  line?: number
}

export interface GamePlayer {
  id: string
  name: string
  isNpc: boolean
  alive: boolean
  left: { day: number; cause: 'exiled' | 'attacked' | 'cursed' | 'shot' | 'taken' } | null
  role: RoleId | null
  claim: RoleId | null
  choice: string | null
  guard: string | null
  results: { id: string; wolf: boolean; day: number; random?: true }[]
}

export interface Game {
  players: GamePlayer[]
  settings: { firstNightSeer: boolean; roles: RoleCounts }
  day: number
  phase: Phase
  lastVote: VoteResult | null
  result: { winner: Team; winners: string[]; text: string } | null
  claims: PublicClaim[]
  log: (LogEntry & { recipient?: string })[]
  summary: string[]
  round: string[]
  hunter: string | null
  afterHunter: 'morning' | 'verdict'
  serial: number
}

export function enter(s: Game, phase: Phase) {
  s.phase = phase
  s.serial++
  for (const p of s.players) p.choice = null
}

export function living<P extends GamePlayer>(s: { players: P[] }) {
  return s.players.filter((p) => p.alive)
}

export class Invalid extends Error {}
export function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Invalid('今はその操作ができません')
}
export function player<P extends GamePlayer>(s: { players: P[] }, id: string) {
  const p = s.players.find((p) => p.id === id)
  requireValid(p)
  return p
}
