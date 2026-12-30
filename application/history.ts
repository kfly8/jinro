import type { PublicClaim } from '../domain/game'
import { mind, type Session, type Pending } from './session'
import { namedPlayers, onlyOther, volunteered } from '../domain/npc/claims'
import { accusations } from '../domain/npc/mentions'
import { denial, listeners } from '../domain/npc/defence'
import type { Clock } from './state'
import { opinion, discussion, unanswered } from '../domain/npc/conversation'

export function record(r: Session) {
  const days = (r.history ??= {})
  return (days[r.state.day] ??= { said: {}, trusted: {}, missed: [] })
}

export function respond(r: Session, id: string, line: number, kind: 'bare' | 'reason' | 'object', c: Clock) {
  const objection = kind === 'object'
  const past = (r.defences ??= [])
  if (!objection && past.filter((d) => !d.objection && d.id === id).length >= 2) return
  if (!objection && !accusations(r.state, id, r.turns, r.told).some((a) => a.line < line)) return
  const m = mind(
    r,
    r.state.players.find((p) => p.id === id)!,
    c.now,
  )
  m.view.log = m.view.log.slice(0, -1)
  const missed = unanswered(m, discussion(m)).has(id)
  past.push({ id, line, objection, missed, convinced: listeners(r.state.players, kind, c.random, r.traits) })
}

function tell(r: Session, from: string, text: string, reports: string[]) {
  const { log, players, claims, day } = r.state
  const plan = volunteered(text, from, claims, day)
  if (!reports.length && !plan) return
  const subject = plan && onlyOther(plan.text, from, players)
  const told = (r.told ??= [])
  told.push({ line: log.at(-1)!.id, reports, topic: plan?.topic, about: plan?.about, subject })
}
export function humanLine(
  r: Session,
  from: string,
  text: string,
  c: Clock,
  claims: Pick<PublicClaim, 'result'>[] = [],
) {
  const { now } = c
  const line = r.state.log.at(-1)!.id
  const day = record(r)
  const others = namedPlayers(text, r.state.players)
    .map((x) => x.player)
    .filter((p) => p.alive && p.id !== from)
  const kind = claims.length
    ? 'reason'
    : denial(
        text,
        r.state.players.filter((p) => p.id !== from).map((p) => p.name),
      )
  if (kind) respond(r, from, line, kind, c)
  const reports = claims.flatMap((c) => c.result?.playerId ?? [])
  tell(r, from, text, reports)
  if (reports.length) return
  for (const p of others.toSorted((a, b) => text.lastIndexOf(a.name) - text.lastIndexOf(b.name))) {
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

function recordDefence(r: Session, { speaker, intent }: Pending, line: number, c: Clock) {
  if (intent.kind === 'defend') respond(r, speaker, line, intent.why ? 'reason' : 'bare', c)
  if (intent.kind === 'object') {
    const subject = r.state.players.find((p) => p.name === intent.name)!
    respond(r, subject.id, line, 'object', c)
    const { said } = record(r)
    if (said[speaker] === subject.id) delete said[speaker]
  }
}

export function recordLine(r: Session, job: Pending, c: Clock) {
  const { now } = c
  const { speaker: id, intent: i } = job
  const line = r.state.log.findLast((e) => e.from === id && e.channel === 'public')
  const candidate =
    'candidate' in i ? i.candidate : i.kind === 'doubt' || i.kind === 'conclude' ? i.name : undefined
  const target = r.state.players.find((q) => q.name === candidate)?.id
  if (line) recordDefence(r, job, line.id, c)
  if (target) record(r).said[id] = target
  if (line && i.kind === 'support') {
    const trusted = r.state.players.find((q) => q.name === i.name)!
    const day = record(r)
    ;(day.trusted[id] ??= {})[trusted.id] ??= line.id
  }

  if (line) recordTurn(r, job, line.id, now, target)
  if (i.kind === 'reply' && i.daydream) (r.daydreamed ??= []).push(id)
  if (i.kind === 'ask') (r.asked ??= []).push(i.key)
  if (i.kind === 'hello') (r.greeted ??= []).push(id)
  else r.counts[id] = (r.counts[id] ?? 0) + 1
}
function recordTurn(r: Session, job: Pending, line: number, now: number, target?: string) {
  const { speaker: id, intent: i } = job
  ;(r.turns ??= []).push({
    line,
    answered: job.answered,
    seen: job.seen,
    at: now,
    target,
    wording: i.wording,
    about: i.about,
    subject: i.subject,
    reasonKind: i.reasonKind,
    reactionKind: i.reactionKind,
    why: 'why' in i ? i.why : undefined,
    scores: job.scores,
    from: id,
    kind: i.kind,
    name: 'name' in i ? i.name : undefined,
    topic: i.kind === 'ask' ? i.topic : undefined,
  })
}
