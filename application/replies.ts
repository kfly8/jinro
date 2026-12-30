import { compact, namedPlayers, onlyOther } from '../domain/npc/claims'
import { today } from '../domain/npc/conversation'
import type { Owed } from '../domain/npc/mind'
import { personas } from '../domain/npc/personas'
import type { Session } from './session'
import type { Player } from './state'
import { pick, type Random } from '../domain/random'

function addressed(players: Player[], text: string, from: string) {
  const names = namedPlayers(text, players)
    .map((x) => x.player)
    .filter((p) => p.id !== from)
  const bots = names.filter((p) => p.alive && p.isNpc)
  return { bots, privateConversation: !bots.length && names.some((p) => !p.isNpc) }
}

// Read the raw log in order. Replacing a person's entry also moves them to the back.
export function nextOwed({ state, turns }: Session) {
  const answered = new Set(turns?.map((t) => t.answered))
  const people = new Set(state.players.filter((p) => p.alive && !p.isNpc).map((p) => p.id))
  const previous = new Map<string, string>()
  const waiting = new Map<string, Owed>()
  for (const { id, from, text, kind } of today({ view: state })) {
    if (!from || !people.has(from) || kind !== 'chat') continue
    const words = text.normalize('NFKC').replace(/[\s\p{P}]/gu, '') || text
    if (previous.get(from) === words) continue
    previous.set(from, words)
    if (addressed(state.players, text, from).privateConversation) continue
    waiting.delete(from)
    if (!answered.has(id)) waiting.set(from, { line: id, from, text })
  }
  return waiting.values().next().value
}

export function intermission(r: Session) {
  const recent = r.turns?.filter((t) => !t.human).slice(-3) ?? []
  return recent.length === 3 && recent.every((t) => t.answered !== undefined)
}

function left(r: Session, p: Player) {
  return personas[p.avatar].lines - (r.counts[p.id] ?? 0)
}
export function replyPool(r: Session) {
  const bots = r.state.players.filter((p) => p.isNpc && p.alive)
  const spent = bots.reduce((sum, p) => sum + Math.max(0, -left(r, p) - 1), 0)
  return bots.filter((p) => left(r, p) >= 0 || spent < 10)
}

export function responder(r: Session, owed: Owed, random: Random) {
  const pool = replyPool(r)
  if (!pool.length) return
  const { bots } = addressed(r.state.players, owed.text, owed.from)
  const called = bots.find((p) => pool.includes(p))
  if (called && !readingSubject(r, owed, called)) return called
  const last = r.state.log.findLast(
    (e) =>
      e.channel === 'public' &&
      e.day === r.state.day &&
      r.state.players.some((p) => p.isNpc && p.id === e.from),
  )?.from
  const others = pool.filter((p) => p.id !== called?.id)
  const choices = others.length ? others : pool
  const regular = choices.flatMap((p) => Array<Player>(Math.max(0, left(r, p))).fill(p))
  const extended = choices.filter((p) => left(r, p) === 0)
  const draw = regular.length ? regular : extended.length ? extended : choices
  const fresh = draw.filter((p) => p.id !== last)
  return pick(fresh.length ? fresh : draw, random)
}

// A reader's subject leaves the follow-up about their result to another player.
function readingSubject(r: Session, owed: Owed, called: Player) {
  const speaker = r.state.players.find((p) => p.id === owed.from)
  const ask = r.turns?.findLast((t) => !t.human && t.kind === 'ask' && t.name === speaker?.name)
  if (ask?.topic !== 'reading' || ask.line >= owed.line || /[?？]/.test(owed.text)) return false
  if (r.state.claims.some((c) => c.from === owed.from && (c.line ?? 0) > ask.line)) return false
  const subject = onlyOther(owed.text, owed.from, r.state.players)
  const end = namedPlayers(owed.text, [called])[0]?.end ?? 0
  const tail = compact(owed.text).slice(end)
  return (
    subject === called.id &&
    /^(?:さん|くん|ちゃん)?(?:だよ?|です|を占(?:ったよ?|いました))?[。！!]*$/.test(tail)
  )
}
