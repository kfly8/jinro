import { counters } from '../domain/npc/followups'
import { isDisguise } from '../domain/npc/characters'
import { pick } from '../domain/random'
import { about, statedClaims } from '../domain/npc/claims'
import { step } from './room'
import type { Clock } from './state'
import { mind, type Session, type Reply, type Pending } from './session'
export { mind, type Session, type Reply } from './session'
import { nextSpeaker, schedule, canSpeak } from './speakers'
import { intermission, nextOwed, replyPool } from './replies'
import { humanLine, recordLine, respond } from './history'
import { personas } from '../domain/npc/personas'
import { invitesClaim, opinionQuestion } from '../domain/npc/mentions'
import { enterPhase } from './phases'
import { assess, intent } from '../domain/npc/intent'
import { suspects, type Intent, type Mind, type Owed } from '../domain/npc/mind'
import { scores } from '../domain/npc/evidence'
import { fallback } from './fallback'

export function apply(r: Session, cmd: Parameters<typeof step>[1], c: Clock) {
  const old = r.state
  const claims = chatClaims(r, cmd)
  const { state: s, events } = step(old, cmd.type === 'message' ? { ...cmd, claims } : cmd, c, r.reasons)
  r.state = s
  if (s.claims.length > old.claims.length) drawCounters(r, old.claims.length, c)

  const claim = events.find((e) => e.kind === 'claim' && e.channel === 'public')
  if (claim?.from) respond(r, claim.from, claim.id, 'reason', c)
  const chat =
    cmd.type === 'message' && cmd.message.type === 'chat' && cmd.message.channel === 'public'
      ? { id: cmd.id, text: cmd.message.text }
      : undefined
  if (chat && old.phase === 'day') {
    humanLine(r, chat.id, chat.text, c, claims)
    interrupt(r, c)
  }
  if (claim?.from || claims.length || (chat && planned(r))) dropQuestion(r, claim?.from ?? chat!.id, c)
  if (old.serial !== s.serial) return enterPhase(r, old, c)
  if (cmd.type === 'message' && s.phase === 'day' && !r.pending && r.next === undefined) schedule(r, c)
}
// Decide when the public claim arrives, even if a pending turn is interrupted.
function drawCounters(r: Session, start: number, c: Clock) {
  const { players, settings, claims } = r.state
  for (const claim of claims.slice(start).filter((x) => settings.roles[x.role] === 1)) {
    // A result added to a claim is no new rival.
    const before = claims
      .slice(0, claims.indexOf(claim))
      .filter((x) => x.from === claim.from && x.role === claim.role)
    if (before.some((x) => x.day === claim.day)) continue
    const drawn = players.filter(
      (p) =>
        p.isNpc && p.alive && !p.claim && p.id !== claim.from && counters(mind(r, p, c.now), claim, c.random),
    )
    const chosen = drawn.filter((p) => p.role === claim.role)
    // One liar at most, or two wolves would crowd the same claim.
    const liars = before.length ? [] : drawn.filter((p) => p.role !== claim.role)
    if (liars.length) chosen.push(pick(liars, c.random))
    for (const p of chosen) {
      ;(r.counters ??= {})[p.id] = about(claim)
      if (p.role !== claim.role && isDisguise(claim.role)) (r.disguises ??= {})[p.id] = claim.role
    }
  }
}
const protectedKinds = new Set(['answer', 'reply', 'defend', 'claim', 'declare'])
function prepareAgain(r: Session, c: Clock) {
  r.pending = undefined
  r.publish = Math.max(r.publish ?? 0, c.now + 3000)
  r.next = canSpeak(r) ? c.now : r.publish
}
function interrupt(r: Session, c: Clock) {
  const job = r.pending
  if (!job || job.answered !== undefined || protectedKinds.has(job.intent.kind) || intermission(r)) return
  if (!nextOwed(r) || !replyPool(r).length) return
  prepareAgain(r, c)
}
function chatClaims(r: Session, cmd: Parameters<typeof step>[1]) {
  if (
    r.state.phase !== 'day' ||
    cmd.type !== 'message' ||
    cmd.message.type !== 'chat' ||
    cmd.message.channel !== 'public'
  )
    return []
  const players = r.state.players
  const p = players.find((p) => p.id === cmd.id)
  if (!p || p.isNpc) return []
  const ask = r.turns?.findLast((t) => t.kind === 'ask' && !t.human && t.name === p.name)
  const told = r.state.claims.some((c) => c.from === p.id && c.result && (c.line ?? 0) > (ask?.line ?? 0))
  const asked = told ? undefined : ask
  const last = r.state.log.findLast((e) => e.from === p.id && e.channel === 'public' && e.day === r.state.day)
  const stale = !!asked && !!last && last.id > asked.line
  // 「ないしょ」 closes the question.
  const closed = stale && /内緒|ないしょ|ひみつ|秘密|言えない/.test(last.text)
  return statedClaims(cmd.message.text, p.id, {
    players,
    claim: p.claim,
    asked: closed ? undefined : asked,
    stale,
    previous: last?.text,
  })
}
function planned({ told, state }: Session) {
  const last = told?.at(-1)
  return !!last?.topic && last.line === state.log.at(-1)?.id
}
// An unprompted first claim must not turn into a counterclaim nobody drew.
function overtaken({ pending, state, counters, characters, traits }: Session) {
  const i = pending?.intent
  if (
    (!characters && !traits) ||
    (i?.kind !== 'claim' && i?.kind !== 'declare') ||
    state.settings.roles[i.role] !== 1
  )
    return false
  const id = pending!.speaker
  if (state.claims.some((c) => c.from === id)) return false
  const rivals = new Set(state.claims.filter((c) => c.role === i.role).map((c) => c.from)).size
  return rivals > (counters?.[id] ? 2 : 0)
}
// Never ask what has just been told, even as the answer to an earlier line.
function dropQuestion(r: Session, id: string, c: Clock) {
  const i = r.pending?.intent
  const reveal =
    i?.kind === 'react' && i.reactionKind === 'reveal' && r.state.claims.some((c) => c.role === 'seer')
  if (
    reveal ||
    overtaken(r) ||
    (i?.kind === 'ask' && (!i.name || r.state.players.some((p) => p.id === id && p.name === i.name)))
  ) {
    prepareAgain(r, c)
  }
}
// A claim answers a question that asks for one, or a claim of the same role.
function answeredBy({ state }: Session, i: Intent, duty?: Owed | null) {
  if (!duty || i.kind !== 'claim' || opinionQuestion(duty.text)) return duty?.line
  if (invitesClaim(duty.text) && duty.text.includes('霊媒') === (i.role === 'medium')) return duty.line
  return state.claims.some((c) => c.line === duty.line && c.role === i.role) ? duty.line : undefined
}
// An unasked follow-up or defence has a source to quote too, though it settles no duty.
function quotedLine(m: Mind, i: Intent) {
  if (i.kind === 'defend') return m.accuserLine
  return [...(m.projectedLines ?? [])].find(([, line]) => line === i.to)?.[0]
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
  m.owed = next.duty
  m.last = (r.counts[p.id] ?? 0) + 1 >= personas[p.avatar].lines
  const assessment = introduction ? undefined : assess(m)
  const i: Intent = assessment ? intent(m, c.random, !!r.counts[p.id], assessment) : { kind: 'hello' }
  const committed = i.kind === 'conclude' || i.kind === 'doubt' || ('candidate' in i && i.candidate)
  const answered = answeredBy(r, i, next.duty)
  r.pending = {
    scores: committed && assessment ? scores(assessment.facts) : undefined,
    key: c.id?.() ?? [r.game, r.state.serial, p.id, c.now].join('-'),
    speaker: p.id,
    answered,
    replyTo: answered ?? quotedLine(m, i),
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
  if (i.kind !== 'react' || i.about || !hint) return
  const p = r.state.players.find((p) => p.id === id)!
  if (
    suspects(mind(r, p, c.now)).some((q) => q.id === hint && (q.name === i.name || i.source.includes(q.name)))
  )
    r.hints[id] = hint
}
export function complete(r: Session, c: Clock, reply?: Reply) {
  const job = r.pending
  if (!job) return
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
      replyTo: job.replyTo,
      text: output?.say ?? fallback(i, p, c.random, mind(r, p, c.now)),
      claim:
        i.kind === 'declare'
          ? { role: i.role }
          : i.kind === 'claim'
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
