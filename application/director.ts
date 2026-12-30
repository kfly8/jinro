import { step } from './room'
import type { Clock } from './state'
import { mind, type Session, type Reply, type Pending } from './session'
export { mind, type Session, type Reply } from './session'
import { nextSpeaker, preferMention, schedule, canSpeak } from './speakers'
import { humanLine, recordLine, respond } from './history'
import { enterPhase } from './phases'
import { assess, intent } from '../domain/npc/intent'
import { suspects, type Intent } from '../domain/npc/mind'
import { scores } from '../domain/npc/evidence'
import { fallback } from './fallback'

export function apply(r: Session, cmd: Parameters<typeof step>[1], c: Clock) {
  const old = r.state
  const { state: s, events } = step(old, cmd, c, r.reasons)
  r.state = s

  const claim = events.find((e) => e.kind === 'claim' && e.channel === 'public')
  if (claim?.from) respond(r, claim.from, claim.id, 'reason', c)
  const chat =
    cmd.type === 'message' && cmd.message.type === 'chat' && cmd.message.channel === 'public'
      ? { id: cmd.id, text: cmd.message.text }
      : undefined
  if (chat && old.phase === 'day') humanLine(r, chat.id, chat.text, c)
  if (old.serial !== s.serial) return enterPhase(r, old, c)
  if (chat) preferMention(r, chat.text)
  if (cmd.type === 'message' && s.phase === 'day' && !r.pending && r.next === undefined) schedule(r, c)
}
export function begin(r: Session, c: Clock) {
  if (!canSpeak(r) && r.publish && c.now < r.publish) {
    r.next = r.publish
    return
  }

  const next = nextSpeaker(r, c)
  if (!next) return
  const { p, closing, introduction } = next
  const m = mind(r, p, c.now)
  m.closing = closing
  const assessment = introduction ? undefined : assess(m)
  const i: Intent = assessment ? intent(m, c.random, !!r.counts[p.id], assessment) : { kind: 'hello' }
  const committed = i.kind === 'conclude' || i.kind === 'doubt' || ('candidate' in i && i.candidate)
  r.pending = {
    scores: committed && assessment ? scores(assessment.facts) : undefined,
    key: c.id?.() ?? [r.game, r.state.serial, p.id, c.now].join('-'),
    speaker: p.id,
    seen: r.state.log.findLast((e) => e.channel === 'public')?.id ?? 0,
    intent: i,
    expires: c.now + 8000,
  }
  if (!canSpeak(r)) {
    complete(r, c)
    return
  }
  return { key: r.pending.key, m, i, game: r.game }
}

function recordResponse(r: Session, c: Clock, reply?: Reply) {
  if (reply?.kind === 'budget') r.exhausted = true
  if (reply?.kind === 'failure') r.failures = (r.failures ?? 0) + 1
  if (reply?.kind === 'response') r.failures = 0
  if (r.exhausted || (r.failures ?? 0) >= 3) apply(r, { type: 'rest' }, c)
  return reply?.kind === 'response' ? reply.output : null
}
function rememberHint(r: Session, c: Clock, job: Pending, hint?: string) {
  const { speaker: id, intent: i } = job
  if (i.kind !== 'react' || !hint) return
  const p = r.state.players.find((p) => p.id === id)!
  if (
    suspects(mind(r, p, c.now)).some((q) => q.id === hint && (q.name === i.name || i.source.includes(q.name)))
  )
    r.hints[id] = hint
}
export function complete(r: Session, c: Clock, reply?: Reply) {
  const job = r.pending!
  r.pending = undefined
  r.publish = undefined
  const id = job.speaker
  const p = r.state.players.find((p) => p.id === id)!

  const output = recordResponse(r, c, reply)
  rememberHint(r, c, job, output?.hint)
  const i = job.intent
  apply(
    r,
    {
      type: 'line',
      id,
      text: output?.say ?? fallback(i, p, c.random, mind(r, p, c.now)),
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

  recordLine(r, job, c)
  schedule(r, c)
}
