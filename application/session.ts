import { project } from './view'
import { publicDepartures } from '../domain/visibility'
import { living } from '../domain/game'
import type { State, Player } from './state'
import type { DayRecord, Turn, Intent, Mind } from '../domain/npc/mind'
import { freshAccuser } from '../domain/npc/mentions'
import { personas } from '../domain/npc/personas'
import type { check } from './check'

export type Reply = { kind: 'failure' | 'budget' } | { kind: 'response'; output: ReturnType<typeof check> }
export interface Pending {
  key: string
  speaker: string
  intent: Intent
  expires: number
  scores?: Record<string, number>
  ready?: Reply
}
export interface Session {
  failures?: number
  exhausted?: boolean
  game: string
  state: State
  history?: Record<number, DayRecord>
  hunches?: Record<string, string>
  hints: Record<string, string>
  counts: Record<string, number>
  votes?: NonNullable<State['lastVote']>[]
  reasons?: Record<string, string>
  turns?: Turn[]
  asked?: string[]
  greeted?: string[]
  preferred?: string
  next?: number
  publish?: number
  pending?: Pending
}
export function mind(r: Session, p: Player, now: number): Mind {
  const view = project(r.state, p.id, now)
  // Match the projected ids even after the bounded chat log drops old lines.
  const publicLog = view.log.filter((e) => e.channel === 'public')
  const ids = new Map(
    r.state.log.filter((e) => e.channel === 'public').map((e, i) => [e.id, publicLog[i].id]),
  )
  return {
    view,
    get remaining() {
      return view.endsAt === null ? null : view.endsAt - view.now
    },
    duration: (view.endsAt ?? now) - r.state.started,
    votes: r.votes,
    history: r.history,
    hunch: r.hunches?.[p.id],
    available: living(r.state)
      .filter((q) => q.isNpc && (r.counts[q.id] ?? 0) < personas[q.avatar].lines)
      .map((q) => q.id),
    asked: r.asked,
    turns: r.turns?.map((t) => ({ ...t, line: ids.get(t.line) ?? 0 })),
    results: p.results,
    claims: r.state.claims,
    departures: publicDepartures(r.state),
    hint: r.hints[p.id],
    accuser: freshAccuser(r.state, p.id),
  }
}
