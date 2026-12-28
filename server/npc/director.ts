import { step } from '../../engine/game'
import { project } from '../../engine/project'
import { living, humans, pick, type State, type Player, type Clock } from '../../engine/state'
import { decide, freshAccuser, intent, suspects, type Intent, type Mind } from './strategy'
import { personas } from './personas'
import { check, requestBody, fallback } from './speech'
import type { BudgetGuard } from '../budget'

type Reply = { kind: 'failure' | 'budget' } | { kind: 'response'; output: ReturnType<typeof check> }
interface Pending {
  key: string
  speaker: string
  intent: Intent
  expires: number
  ready?: Reply
}
export interface Session {
  failures?: number
  exhausted?: boolean
  game: string
  state: State
  hints: Record<string, string>
  counts: Record<string, number>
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
  return {
    view: project(r.state, p.id, now),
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
export function apply(r: Session, cmd: Parameters<typeof step>[1], c: Clock) {
  const old = r.state
  const { state: s } = step(old, cmd, c)
  r.state = s
  if (old.serial === s.serial) {
    if (cmd.type === 'message' && cmd.message.type === 'chat' && cmd.message.channel === 'public') {
      const text = cmd.message.text
      const target = living(s).find(
        (p) => p.isNpc && text.includes(p.name) && (r.counts[p.id] ?? 0) < Math.max(2, personas[p.avatar].lines),
      )
      if (target) r.preferred = target.id
    }
    if (cmd.type === 'message' && s.phase === 'day' && !r.pending && r.next === undefined) schedule(r, c)
    return
  }
  r.next = r.publish = r.pending = r.preferred = undefined
  if (s.phase === 'role') {
    r.game = crypto.randomUUID()
    r.hints = {}
    r.greeted = []
    r.failures = 0
    r.exhausted = false
  }
  if (s.phase === 'day') {
    if (!r.exhausted && s.ai === 'resting') {
      s.ai = 'on'
      r.failures = 0
    }
    r.counts = {}
    schedule(r, c)
  }
  // Precommit NPC actions before a human can end the phase early.
  for (const p of s.players.filter((p) => p.isNpc && (p.alive || s.hunter === p.id))) {
    p.choice = decide(mind(r, p, c.now), c.random)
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
  const preferred = pool.find((p) => p.id === r.preferred)
  const greeted = r.greeted ?? []
  const greeters = !preferred && r.state.day === 1 && greeted.length < 2
    ? pool.filter((p) => personas[p.avatar].greets && !greeted.includes(p.id) && !r.counts[p.id])
    : []
  const p = preferred ?? pick(greeters.length ? greeters : pool, c.random)
  r.preferred = undefined
  const m = mind(r, p, c.now)
  const i: Intent = greeters.length ? { kind: 'hello' } : intent(m, c.random, !!r.counts[p.id])
  r.pending = { key: crypto.randomUUID(), speaker: p.id, intent: i, expires: c.now + 8000 }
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
  if (output?.hint && suspects(mind(r, p, c.now)).some((q) => q.id === output.hint)) r.hints[id] = output.hint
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
