import { living } from '../domain/game'
import type { Session, Pending } from './session'
import { opinion } from '../domain/npc/conversation'

export function record(r: Session) {
  const days = (r.history ??= {})
  return (days[r.state.day] ??= { said: {}, trusted: {}, missed: [] })
}

export function humanLine(r: Session, from: string, text: string, now: number) {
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

export function recordLine(r: Session, job: Pending, now: number) {
  const { speaker: id, intent: i } = job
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

  if (line) recordTurn(r, job, line.id, now, target)
  if (i.kind === 'ask') (r.asked ??= []).push(i.key)
  if (i.kind === 'hello') (r.greeted ??= []).push(id)
  else r.counts[id] = (r.counts[id] ?? 0) + 1
}
function recordTurn(r: Session, job: Pending, line: number, now: number, target?: string) {
  const { speaker: id, intent: i } = job
  ;(r.turns ??= []).push({
    line,
    at: now,
    target,
    why: 'why' in i ? i.why : undefined,
    scores: job.scores,
    from: id,
    kind: i.kind,
    name: 'name' in i ? i.name : undefined,
    topic: i.kind === 'ask' ? i.topic : undefined,
  })
}
