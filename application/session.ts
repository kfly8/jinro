import type { Traits, Disguise } from '../domain/npc/traits'
import { project } from './view'
import { publicDepartures } from '../domain/visibility'
import { living } from '../domain/game'
import type { State, Player } from './state'
import type { Defence, DayRecord, Told, Turn, Intent, Mind } from '../domain/npc/mind'
import { accusations, pressure } from '../domain/npc/mentions'
import { personas } from '../domain/npc/personas'
import type { check } from './check'

export type Reply = { kind: 'failure' | 'budget' } | { kind: 'response'; output: ReturnType<typeof check> }
export interface Pending {
  key: string
  answered?: number
  seen?: number
  speaker: string
  intent: Intent
  expires: number
  scores?: Record<string, number>
  ready?: Reply
}
export interface Session {
  traits?: Record<string, Traits>
  disguises?: Record<string, Disguise>
  reportDraws?: Record<string, number>
  counters?: Record<string, string>
  daydreamed?: string[]
  failures?: number
  exhausted?: boolean
  game: string
  state: State
  history?: Record<number, DayRecord>
  defences?: Defence[]
  independent?: string[]
  hunches?: Record<string, string>
  hints: Record<string, string>
  counts: Record<string, number>
  votes?: NonNullable<State['lastVote']>[]
  voteWordings?: string[]
  reasons?: Record<string, string>
  turns?: Turn[]
  told?: Told[]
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
    traits: r.traits?.[p.id],
    disguise: r.disguises?.[p.id],
    reportDraw: r.reportDraws?.[p.id],
    counter: r.counters?.[p.id],
    daydreamed: r.daydreamed?.includes(p.id),
    get remaining() {
      return view.endsAt === null ? null : view.endsAt - view.now
    },
    duration: (view.endsAt ?? now) - r.state.started,
    votes: r.votes,
    history: r.history,
    independent: r.independent?.includes(p.id),
    persuaded: Object.fromEntries(
      (r.defences ?? [])
        .filter((d) => d.convinced.includes(p.id))
        .map((d) => [
          d.id,
          {
            line: ids.get(d.line) ?? 0,
            raw: d.line,
            renewed: accusations(r.state, d.id, undefined, r.told).some((a) => a.line > d.line),
            missed: d.missed,
          },
        ]),
    ),
    hunch: r.hunches?.[p.id],
    available: living(r.state)
      .filter((q) => q.isNpc && (r.counts[q.id] ?? 0) < personas[q.avatar].lines)
      .map((q) => q.id),
    asked: r.asked,
    turns: r.turns?.map((t) => ({ ...t, line: ids.get(t.line) ?? 0, seen: ids.get(t.seen ?? 0) })),
    told: r.told?.map((t) => ({ ...t, line: ids.get(t.line) ?? 0 })),
    results: p.results,
    claims: r.state.claims,
    projectedLines: ids,
    departures: publicDepartures(r.state),
    hint: r.hints[p.id],
    ...pressure(r.state, p.id, r.turns, r.told),
  }
}
