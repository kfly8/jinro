import { living } from '../domain/game'
import { mind, type Session } from './session'
import type { Clock } from './state'
import { humans, type Player } from './state'
import { pick } from '../domain/random'
import { directQuestion, freshAccuser } from '../domain/npc/mentions'
import { personas } from '../domain/npc/personas'

function speakers(r: Session) {
  const s = r.state
  // One entry per remaining line gives each line equal weight.
  return living(s).flatMap((p) => {
    if (!p.isNpc) return []
    const used = r.counts[p.id] ?? 0
    const lines = personas[p.avatar].lines
    if (used < lines) return Array<Player>(lines - used).fill(p)
    if (used > lines) return []
    if (freshAccuser(s, p.id, r.turns) || r.turns?.some((t) => t.from === p.id && t.kind === 'defend'))
      return [p]
    if (r.preferred === p.id && directQuestion(mind(r, p, s.started))) return [p]
    if (lines !== 1) return []
    // The same for every role, so that a second turn does not prove a real seer.
    const accused = s.claims.some((c) => c.day === s.day && c.result?.playerId === p.id && c.result.isWolf)
    const extra = r.preferred === p.id || accused
    return extra ? [p] : []
  })
}
export function canSpeak(r: Session) {
  return r.state.ai === 'on' && humans(r.state).some((p) => p.alive && p.connected)
}
export function schedule(r: Session, c: Clock) {
  if (!speakers(r).length) return
  r.publish = c.now + 4000 + Math.floor(c.random() * 5001)
  // Leave the full eight seconds for inference without delaying the next line.
  r.next = canSpeak(r) ? c.now + 1000 : r.publish
}

export function preferMention(r: Session, text: string, c: Clock) {
  const s = r.state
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
export function nextSpeaker(r: Session, c: Clock) {
  const pool = speakers(r)
  r.next = undefined
  if (!pool.length) return
  const ask = r.turns?.findLast((t) => t.kind === 'ask' && !t.human && t.name)
  const owed =
    ask &&
    pool.find((p) => p.name === ask.name && !r.turns?.some((t) => t.from === p.id && t.line > ask.line))
  const question = pool.find((p) => p.id === r.preferred && directQuestion(mind(r, p, c.now)))
  const preferred =
    owed ??
    question ??
    pool.find((p) => freshAccuser(r.state, p.id, r.turns)) ??
    pool.find((p) => p.id === r.preferred)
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

  return { p, closing: pool.length <= 2, introduction: greeters.length > 0 }
}
