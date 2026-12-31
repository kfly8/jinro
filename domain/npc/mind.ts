import type { Character, Disguise } from './characters'
import type { ReasonKind } from './reasons'
import type { ReactionKind } from './reactions'
import type { Topic } from './questions'
import type {
  Choice,
  GamePlayer,
  LogEntry,
  Phase,
  PublicClaim,
  RoleId,
  RoleCounts,
  VoteResult,
} from '../game'
export interface NpcView {
  phase: Phase
  day: number
  now: number
  you: Pick<GamePlayer, 'id' | 'role'>
  players: (Pick<GamePlayer, 'id' | 'name' | 'alive' | 'isNpc' | 'role' | 'claim'> & { avatar: number })[]
  log: LogEntry[]
  lastVote: VoteResult | null
  settings: { roles: RoleCounts; firstNightSeer: boolean }
  prompts: (Choice | { type: string })[]
}

export type DayRecord = {
  said: Record<string, string>
  trusted: Record<string, Record<string, number>>
  missed: string[]
}
export type Defence = { id: string; line: number; convinced: string[]; objection?: boolean; missed?: boolean }
// What a person's chat line told, decided once when it was said.
export type Told = { line: number; reports: string[]; topic?: Topic; about?: string; subject?: string }
export type Owed = { line: number; from: string; text: string }
export type Mind = {
  character?: Character
  disguise?: Disguise
  reportDraw?: number
  counter?: string
  // Raw public id. null reserves an ordinary turn for the room.
  owed?: Owed | null
  // No regular line is left after this one.
  last?: boolean
  told?: Told[]
  persuaded?: Record<string, { line: number; raw: number; renewed?: boolean; missed?: boolean }>
  independent?: boolean
  history?: Record<number, DayRecord>
  hunch?: string
  available?: string[]
  view: NpcView
  results: GamePlayer['results']
  claims: PublicClaim[]
  projectedLines?: Map<number, number>
  departures: { id: string; day: number; night: boolean }[]
  hint?: string
  closing?: boolean
  duration: number
  readonly remaining: number | null
  votes?: VoteResult[]
  turns?: Turn[]
  asked?: string[]
  // Latest unanswered public accusation.
  accuser?: string
  accuserWhy?: string
  // Raw id.
  accuserLine?: number
  accusedToday?: boolean
}
type Wording = {
  // Projected id of the line to quote.
  to?: number
  about?: string
  subject?: string
  wording?: string
  reasonKind?: ReasonKind
  reactionKind?: ReactionKind
}
export type Turn = Wording & {
  answered?: number
  seen?: number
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
export type Intent = Wording &
  (
    | { kind: 'hello' | 'greet' }
    // With a candidate it turns the doubt back on the accuser.
    | { kind: 'defend'; why?: string; candidate?: string }
    | { kind: 'object'; name: string; why?: string; candidate?: string }
    | { kind: 'support'; name: string }
    | { kind: 'answer'; name: string; source?: string; candidate?: string; why?: string }
    | { kind: 'doubt' | 'conclude'; name: string; why: string; confirm?: boolean }
    // `spoken` is the question in the first person, when it is about the asker.
    | { kind: 'ask'; name: string; question: string; spoken?: string; topic: Turn['topic']; key: string }
    // `slot` is the part of the topic that was filled in, such as a name.
    | { kind: 'reply'; name: string; source: string; topic: string; slot?: string }
    | { kind: 'react'; name: string; source: string; topic: string; slot?: string }
    | { kind: 'declare'; role: RoleId; name: string; fellow: boolean }
    | { kind: 'claim'; name: string; role: 'seer' | 'medium'; wolf: boolean }
  )

export function suspects({ view }: Mind) {
  return view.players.filter(
    (p) => p.alive && p.id !== view.you.id && !(view.you.role === 'werewolf' && p.role === 'werewolf'),
  )
}
export function stance(m: Mind) {
  return m.turns?.findLast((t) => t.from === m.view.you.id && t.target)
}

export type Participant = NpcView['players'][number]
