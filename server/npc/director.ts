import { step } from '../../engine/game'
import { project } from '../../engine/project'
import { living, humans, pick, type State, type Player, type Clock } from '../../engine/state'
import { decide, intent, type Intent, type Mind } from './strategy'
import { check, prompt, fallback } from './speech'
import type { BudgetGuard } from '../budget'

interface Pending {
  key: string
  speaker: string
  intent: Intent
  expires: number
  ready?: { output: ReturnType<typeof check>; rest: boolean }
}
export interface Session {
  game: string
  state: State
  hints: Record<string, string>
  counts: Record<string, number>
  preferred?: string
  next?: number
  publish?: number
  pending?: Pending
}
function mind(r: Session, p: Player, now: number): Mind {
  return { view: project(r.state, p.id, now), results: p.results, hint: r.hints[p.id] }
}
function speakers(r: Session) {
  return living(r.state).filter((p) => p.isNpc && (r.counts[p.id] ?? 0) < 2)
}
function schedule(r: Session, c: Clock) {
  if (!speakers(r).length) return
  r.publish = c.now + 4000 + Math.floor(c.random() * 5001)
  // Leave the full eight seconds for inference without delaying the next line.
  r.next = r.state.ai === 'on' && humans(r.state).some((p) => p.alive) ? c.now + 1000 : r.publish
}
export function apply(r: Session, cmd: Parameters<typeof step>[1], c: Clock) {
  const old = r.state
  const { state: s } = step(old, cmd, c)
  r.state = s
  if (old.serial === s.serial) {
    if (cmd.type === 'message' && cmd.message.type === 'chat' && cmd.message.channel === 'public') {
      const text = cmd.message.text
      r.preferred = speakers(r).find((p) => text.includes(p.name))?.id ?? r.preferred
    }
    return
  }
  r.next = r.publish = r.pending = r.preferred = undefined
  if (s.phase === 'role') {
    r.game = crypto.randomUUID()
    r.hints = {}
  }
  if (s.phase === 'day') {
    r.counts = {}
    schedule(r, c)
  }
  // Precommit NPC actions before a human can end the phase early.
  for (const p of s.players.filter((p) => p.isNpc && (p.alive || s.hunter === p.id))) {
    p.choice = decide(mind(r, p, c.now), c.random)
  }
}
export function begin(r: Session, c: Clock) {
  const pool = speakers(r)
  r.next = undefined
  if (!pool.length) return
  const p = pool.find((p) => p.id === r.preferred) ?? pick(pool, c.random)
  r.preferred = undefined
  const m = mind(r, p, c.now)
  const i = intent(m, c.random, !!r.counts[p.id])
  r.pending = { key: crypto.randomUUID(), speaker: p.id, intent: i, expires: c.now + 8000 }
  if (r.state.ai === 'resting' || !humans(r.state).some((p) => p.alive)) {
    complete(r, c)
    return
  }
  return { key: r.pending.key, m, i, game: r.game }
}
export function complete(r: Session, c: Clock, output?: ReturnType<typeof check>, rest = false) {
  const job = r.pending!
  r.pending = undefined
  r.publish = undefined
  const id = job.speaker
  const p = r.state.players.find((p) => p.id === id)!
  if (rest) apply(r, { type: 'rest' }, c)
  const i = job.intent
  if (output?.hint) r.hints[id] = output.hint
  apply(
    r,
    {
      type: 'line',
      id,
      text: output?.say ?? fallback(i, p.avatar, c.random),
      claim: i.kind === 'claim' ? i.role : undefined,
    },
    c,
  )
  r.counts[id] = (r.counts[id] ?? 0) + 1
  schedule(r, c)
}
export async function speak(
  job: NonNullable<ReturnType<typeof begin>>,
  ai: Ai,
  budget: DurableObjectStub<BudgetGuard>,
) {
  const signal = AbortSignal.timeout(8000)
  const id = await budget.reserve(job.game)
  if (!id || signal.aborted) return
  const answer = await ai.run(
    '@cf/google/gemma-4-26b-a4b-it',
    {
      messages: prompt(job.m, job.i),
      max_completion_tokens: 120,
      temperature: 0.8,
      chat_template_kwargs: { enable_thinking: false },
    },
    { signal },
  )
  const usage = answer.usage
  if (usage && 'neurons' in usage && typeof usage.neurons === 'number') await budget.settle(id, usage.neurons)
  return check(answer.choices[0]?.message.content ?? '', job.m, job.i)
}
