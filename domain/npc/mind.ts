import type { Topic } from './questions'
import type { Choice, Game, GamePlayer, LogEntry, Phase, PublicClaim, RoleCounts, VoteResult } from '../game'
export interface NpcView {
  phase: Phase
  day: number
  now: number
  you: Pick<GamePlayer, 'id' | 'role'>
  players: (Pick<GamePlayer, 'id' | 'name' | 'alive' | 'isNpc' | 'role' | 'claim'> & { avatar: number })[]
  log: LogEntry[]
  lastVote: VoteResult | null
  settings: { roles: Pick<RoleCounts, 'seer' | 'werewolf'> }
  prompts: (Choice | { type: string })[]
}

export type DayRecord = {
  said: Record<string, string>
  trusted: Record<string, Record<string, number>>
  missed: string[]
}
export type Mind = {
  history?: Record<number, DayRecord>
  hunch?: string
  available?: string[]
  view: NpcView
  results: GamePlayer['results']
  claims: PublicClaim[]
  departures: { id: string; day: number; night: boolean }[]
  hint?: string
  closing?: boolean
  duration: number
  readonly remaining: number | null
  votes?: VoteResult[]
  turns?: Turn[]
  asked?: string[]
  // Who has just called this NPC a wolf, until it answers.
  accuser?: string
}
export type Turn = {
  line: number
  from: string
  kind: Intent['kind']
  name?: string
  topic?: Topic
  at?: number
  human?: boolean
  target?: string
  why?: string
  scores?: Record<string, number>
}
export type Intent =
  | { kind: 'hello' | 'greet' | 'defend' }
  | { kind: 'support'; name: string }
  | { kind: 'answer'; name: string; source?: string; candidate?: string; why?: string }
  | { kind: 'doubt' | 'conclude'; name: string; why: string; confirm?: boolean }
  | { kind: 'ask'; name: string; question: string; topic: Turn['topic']; key: string }
  | { kind: 'react'; name: string; source: string; topic: string }
  | { kind: 'claim'; name: string; role: 'seer' | 'medium'; wolf: boolean }

export function suspects({ view }: Mind) {
  return view.players.filter(
    (p) => p.alive && p.id !== view.you.id && !(view.you.role === 'werewolf' && p.role === 'werewolf'),
  )
}
export function stance(m: Mind) {
  return m.turns?.findLast((t) => t.from === m.view.you.id && t.target)
}

export type Participant = NpcView['players'][number]
