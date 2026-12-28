import { step } from '../../engine/game'
import { project } from '../../engine/project'
import { living, humans, pick, type State, type Player, type Clock } from '../../engine/state'
import {
  directQuestion,
  evidence,
  voteReason,
  scores,
  chooseHunch,
  type DayRecord,
  type Turn,
  decide,
  freshAccuser,
  intent,
  suspects,
  type Intent,
  type Mind,
} from './strategy'
import { discussion, opinion, unanswered } from './conversation'
import { personas } from './personas'
import { check, requestBody, fallback } from './speech'
import type { BudgetGuard } from '../budget'

type Reply = { kind: 'failure' | 'budget' } | { kind: 'response'; output: ReturnType<typeof check> }
interface Pending {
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
  // Only the time of a night departure is public, never its cause.
  const departures = r.state.players.flatMap((q) =>
    q.left
      ? [{ id: q.id, day: q.left.day, night: q.left.cause === 'attacked' || q.left.cause === 'cursed' }]
      : [],
  )
  const view = project(r.state, p.id, now)
  // Match the projected ids even after the bounded chat log drops old lines.
  const publicLog = view.log.filter((e) => e.channel === 'public')
  const ids = new Map(
    r.state.log.filter((e) => e.channel === 'public').map((e, i) => [e.id, publicLog[i].id]),
  )
  return {
    view,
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
    departures,
    hint: r.hints[p.id],
    accuser: freshAccuser(r.state, p.id),
  }
}
function speakers(r: Session) {
  const s = r.state
  // One entry per remaining line gives each line equal weight.
  return living(s).flatMap((p) => {
    if (!p.isNpc) return []
    const used = r.counts[p.id] ?? 0
    const lines = personas[p.avatar].lines
    if (used < lines) return Array<Player>(lines - used).fill(p)
    if (r.preferred === p.id && used === lines && directQuestion(mind(r, p, s.started))) return [p]
    if (lines !== 1 || used !== 1) return []
    // The same for every role, so that a second turn does not prove a real seer.
    const accused = s.claims.some((c) => c.day === s.day && c.result?.playerId === p.id && c.result.isWolf)
    const extra = r.preferred === p.id || accused
    return extra ? [p] : []
  })
}
function canSpeak(r: Session) {
  return r.state.ai === 'on' && humans(r.state).some((p) => p.alive && p.connected)
}
function schedule(r: Session, c: Clock) {
  if (!speakers(r).length) return
  r.publish = c.now + 4000 + Math.floor(c.random() * 5001)
  // Leave the full eight seconds for inference without delaying the next line.
  r.next = canSpeak(r) ? c.now + 1000 : r.publish
}
function record(r: Session) {
  const days = (r.history ??= {})
  return (days[r.state.day] ??= { said: {}, trusted: {}, missed: [] })
}

function humanLine(r: Session, from: string, text: string, now: number) {
  const line = r.state.log.at(-1)!.id
  const day = record(r)
  const others = living(r.state)
    .filter((p) => p.id !== from && text.includes(p.name))
    .sort((a, b) => text.indexOf(a.name) - text.indexOf(b.name))
  for (const p of others) {
    const sign = opinion(text, p.name, r.state.players)
    if (sign > 0) day.said[from] = p.id
    if (sign < 0) {
      if (day.said[from] === p.id) delete day.said[from]
      ;(day.trusted[from] ??= {})[p.id] ??= line
    }
  }
  if (others.length && /[?？]|どう思う|教えて|なぜ|どうして/.test(text)) {
    const topic = /だれ|誰/.test(text) ? 'opinion' : 'why'
    ;(r.turns ??= []).push({ kind: 'ask', name: others[0].name, from, human: true, topic, line, at: now })
  }
}

export function apply(r: Session, cmd: Parameters<typeof step>[1], c: Clock) {
  const old = r.state
  const { state: s } = step(old, cmd, c, r.reasons)
  r.state = s
  if (
    old.phase === 'day' &&
    cmd.type === 'message' &&
    cmd.message.type === 'chat' &&
    cmd.message.channel === 'public'
  )
    humanLine(r, cmd.id, cmd.message.text, c.now)
  if (old.serial === s.serial) {
    if (cmd.type === 'message' && cmd.message.type === 'chat' && cmd.message.channel === 'public') {
      const text = cmd.message.text
      const target = living(s)
        .filter(
          (p) =>
            p.isNpc &&
            text.includes(p.name) &&
            ((r.counts[p.id] ?? 0) < Math.max(2, personas[p.avatar].lines) ||
              ((r.counts[p.id] ?? 0) === personas[p.avatar].lines && directQuestion(mind(r, p, c.now)))),
        )
        .sort((a, b) => text.indexOf(a.name) - text.indexOf(b.name))[0]
      if (target) r.preferred = target.id
    }
    if (cmd.type === 'message' && s.phase === 'day' && !r.pending && r.next === undefined) schedule(r, c)
    return
  }
  r.next = r.publish = r.pending = r.preferred = undefined
  if (s.phase === 'role') {
    r.game = crypto.randomUUID()
    r.hints = {}
    r.history = {}
    r.hunches = {}
    r.greeted = []
    r.votes = []
    r.asked = []
    r.failures = 0
    r.exhausted = false
  }
  if (s.phase === 'day') {
    if (!r.exhausted && s.ai === 'resting') {
      s.ai = 'on'
      r.failures = 0
    }
    r.turns = []
    r.counts = {}
    r.hunches = {}
    for (const p of living(s).filter((p) => p.isNpc)) {
      const id = chooseHunch(mind(r, p, c.now), c.random)
      if (id) r.hunches[p.id] = id
    }
    schedule(r, c)
  }
  if (s.lastVote && (old.phase === 'vote' || old.phase === 'runoff')) (r.votes ??= []).push(s.lastVote)
  if (s.phase === 'vote') {
    const m = mind(r, living(s)[0], c.now)
    record(r).missed = [...unanswered(m, discussion(m))]
  }
  r.reasons = {}
  // Precommit NPC actions before a human can end the phase early.
  for (const p of s.players.filter((p) => p.isNpc && (p.alive || s.hunter === p.id))) {
    const m = mind(r, p, c.now)
    const facts = s.phase === 'vote' || s.phase === 'runoff' ? evidence(m) : undefined
    p.choice = decide(m, c.random, facts)
    if (p.choice && facts) r.reasons[p.id] = voteReason(m, facts, p.choice)
  }
}
export function begin(r: Session, c: Clock) {
  if (!canSpeak(r) && r.publish && c.now < r.publish) {
    r.next = r.publish
    return
  }
  const pool = speakers(r)
  r.next = undefined
  if (!pool.length) return
  const ask = r.turns?.findLast((t) => t.kind === 'ask' && !t.human && t.name)
  const owed =
    ask &&
    pool.find((p) => p.name === ask.name && !r.turns?.some((t) => t.from === p.id && t.line > ask.line))
  const preferred = owed ?? pool.find((p) => p.id === r.preferred)
  const greeted = r.greeted ?? []
  const greeters =
    !preferred && r.state.day === 1 && greeted.length < 2
      ? pool.filter((p) => personas[p.avatar].greets && !greeted.includes(p.id) && !r.counts[p.id])
      : []
  // Nobody talks twice in a row while somebody else has something left to say.
  const last = r.state.log.findLast((e) => e.from && e.channel === 'public')?.from
  const fresh = pool.filter((p) => p.id !== last)
  const p = preferred ?? pick(greeters.length ? greeters : fresh.length ? fresh : pool, c.random)
  if (!owed || owed.id === r.preferred) r.preferred = undefined
  const m = mind(r, p, c.now)
  m.closing = pool.length <= 2
  const i: Intent = greeters.length ? { kind: 'hello' } : intent(m, c.random, !!r.counts[p.id])
  const committed = i.kind === 'conclude' || i.kind === 'doubt' || (i.kind === 'answer' && i.candidate)
  r.pending = {
    scores: committed ? scores(evidence(m)) : undefined,
    key: crypto.randomUUID(),
    speaker: p.id,
    intent: i,
    expires: c.now + 8000,
  }
  if (!canSpeak(r)) {
    complete(r, c)
    return
  }
  return { key: r.pending.key, m, i, game: r.game }
}
export function complete(r: Session, c: Clock, reply?: Reply) {
  const job = r.pending!
  r.pending = undefined
  r.publish = undefined
  const id = job.speaker
  const p = r.state.players.find((p) => p.id === id)!
  if (reply?.kind === 'budget') r.exhausted = true
  if (reply?.kind === 'failure') r.failures = (r.failures ?? 0) + 1
  if (reply?.kind === 'response') r.failures = 0
  if (r.exhausted || (r.failures ?? 0) >= 3) apply(r, { type: 'rest' }, c)
  const output = reply?.kind === 'response' ? reply.output : null
  const i = job.intent
  if (
    i.kind === 'react' &&
    output?.hint &&
    suspects(mind(r, p, c.now)).some(
      (q) => q.id === output.hint && (q.name === i.name || i.source.includes(q.name)),
    )
  )
    r.hints[id] = output.hint
  apply(
    r,
    {
      type: 'line',
      id,
      text: output?.say ?? fallback(i, p, c.random),
      claim:
        i.kind === 'claim'
          ? {
              role: i.role,
              result: { playerId: r.state.players.find((q) => q.name === i.name)!.id, isWolf: i.wolf },
            }
          : undefined,
    },
    c,
  )
  const line = r.state.log.findLast((e) => e.from === id && e.channel === 'public')
  const candidate =
    i.kind === 'answer' ? i.candidate : i.kind === 'doubt' || i.kind === 'conclude' ? i.name : undefined
  const target = r.state.players.find((q) => q.name === candidate)?.id
  if (target) record(r).said[id] = target
  if (line && i.kind === 'support') {
    const trusted = r.state.players.find((q) => q.name === i.name)!
    const day = record(r)
    ;(day.trusted[id] ??= {})[trusted.id] ??= line.id
  }
  if (line)
    (r.turns ??= []).push({
      line: line.id,
      at: c.now,
      target,
      why: 'why' in i ? i.why : undefined,
      scores: job.scores,
      from: id,
      kind: i.kind,
      name: 'name' in i ? i.name : undefined,
      topic: i.kind === 'ask' ? i.topic : undefined,
    })
  if (i.kind === 'ask') (r.asked ??= []).push(i.key)
  if (i.kind === 'hello') (r.greeted ??= []).push(id)
  else r.counts[id] = (r.counts[id] ?? 0) + 1
  schedule(r, c)
}
export async function speak(
  job: NonNullable<ReturnType<typeof begin>>,
  ai: Ai,
  budget: DurableObjectStub<BudgetGuard>,
): Promise<Reply> {
  try {
    const signal = AbortSignal.timeout(8000)
    const id = await budget.reserve(job.game)
    if (!id) return { kind: 'budget' }
    if (signal.aborted) return { kind: 'failure' }
    // The published types do not know 4.1 yet; the answer has the shape of 4.
    const answer = (await ai.run('@cf/deepseek-ai/deepseek-v4.1-flash-1214', requestBody(job.m, job.i), {
      signal,
    })) as AiModels['@cf/deepseek-ai/deepseek-v4-flash-0731']['postProcessedOutputs']
    const usage = answer.usage
    if (usage && 'neurons' in usage && typeof usage.neurons === 'number')
      await budget.settle(id, usage.neurons)
    return { kind: 'response', output: check(answer.choices?.[0]?.message?.content ?? '', job.m, job.i) }
  } catch {
    return { kind: 'failure' }
  }
}
