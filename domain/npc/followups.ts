import { isDisguise, rates, readiness } from './traits'
import { known } from './credibility'
import type { PublicClaim, RoleId } from '../game'
import { names } from '../roles'
import { pick, type Random } from '../random'
import type { Intent, Mind, Turn } from './mind'
import { waitingFor, projectedLine, type discussion } from './conversation'
import { prompts, cheers } from './claim-phrases'
import { replyTo } from './reactions'
import { chooseWords, fill } from './wording'
import { about, latest } from './claims'

type Chat = ReturnType<typeof discussion>
function count(m: Mind, role: RoleId) {
  return new Set(m.claims.filter((c) => c.role === role).map((c) => c.from)).size
}
type Option =
  | { ask: keyof typeof prompts; subject?: string }
  | { react: keyof typeof cheers; slot?: string; subject?: string }
function reportOptions(m: Mind, c: PublicClaim): Option[] {
  const { playerId, isWolf } = c.result!
  if (playerId === m.view.you.id) return isWolf ? [] : [{ react: 'cleared' }]
  const target = m.view.players.find((p) => p.id === playerId)
  // A medium's subject has left and cannot answer.
  if (!target?.alive) return [{ react: isWolf ? 'exiledWolf' : 'exiledClear' }]
  return [{ react: isWolf ? 'readWolf' : 'readClear', slot: target.name, subject: playerId }]
}
function readerOptions(m: Mind, c: PublicClaim, used: Turn[]): Option[] {
  const cheer: Option = { react: c.role }
  if (c.result)
    return [
      ...reportOptions(m, c),
      ...(c.role === 'seer' && c.result.playerId !== m.view.you.id ? [{ ask: 'next' as const }] : []),
    ]
  if (c.role === 'medium') {
    const exile = (m.votes?.length ? m.votes : [m.view.lastVote]).findLast(
      (v) => v?.exiled && v.day < m.view.day,
    )
    return exile?.exiled && !used.length ? [{ ask: 'outcome', subject: exile.exiled }] : [cheer]
  }
  if ((m.view.day === 1 && !m.view.settings.firstNightSeer) || used.some((t) => t.topic === 'reading'))
    return [{ ask: 'next' }, cheer]
  return [{ ask: 'reading' }]
}
const plans = { guard: ['guarded', 'guardMe'], aim: ['aimed', 'aimMe'], next: ['planned', 'nextMe'] } as const
function answerOptions(m: Mind, reply: Chat['replies'][number]): Option[] {
  const { subject, topic } = reply
  if (!subject)
    return [{ react: /決め|決ま|わから|分から|迷/.test(reply.line.text) ? 'undecided' : 'secret' }]
  // The one who was read leaves the question to somebody else.
  if (topic === 'reading')
    return subject.id === m.view.you.id ? [] : [{ ask: 'outcome', subject: subject.id }]
  if (topic === 'guard' || topic === 'aim' || topic === 'next') {
    const [other, self] = plans[topic]
    return [{ react: subject.id === m.view.you.id ? self : other, slot: subject.name, subject: subject.id }]
  }
  return []
}
function rivalry(m: Mind, { role }: PublicClaim): Option[] {
  if (m.view.settings.roles[role] !== 1 || count(m, role) !== 2) return []
  const claims = new Set(latest(m.claims, m.view.day).flatMap((c) => (c.role === role ? [about(c)] : [])))
  const said = m.turns?.some((t) => t.reactionKind === 'rivalClaim' && claims.has(t.about ?? ''))
  return said ? [] : [{ react: 'rivalClaim', slot: names[role] }]
}
function options(m: Mind, c: PublicClaim, used: Turn[]): Option[] {
  if (!m.view.settings.roles[c.role]) return [{ react: 'absent', slot: names[c.role] }]
  const rival = rivalry(m, c)
  return rival.length ? rival : roleOptions(m, c, used)
}
function roleOptions(m: Mind, c: PublicClaim, used: Turn[]): Option[] {
  const { role } = c
  if (role === 'seer' || role === 'medium') return readerOptions(m, c, used)
  if (role === 'knight') return [{ ask: 'guard' }, { react: 'knight' }]
  if (role === 'hunter') return [{ react: 'hunter' }, { ask: 'aim' }]
  return [{ react: role }]
}
function waiting(m: Mind, chat: Chat, name: string) {
  const ask = m.turns?.findLast((t) => t.kind === 'ask' && !t.human && t.name === name)
  return ask && waitingFor(m, chat, ask)
}
// Each answer earns its own response, even from the one who asked.
function openReply(m: Mind, c: PublicClaim, chat: Chat) {
  const reply = chat.replies.findLast((r) => r.about === about(c))
  return reply && !m.turns?.some((t) => t.about === about(c) && t.line > reply.line.id) ? reply : undefined
}
export function followupOptions(m: Mind, c: PublicClaim, chat: Chat, closing: boolean): Option[] {
  const p = chat.players.find((p) => p.id === c.from)
  if (!p || p.id === m.view.you.id) return []
  if (c.result?.playerId === m.view.you.id && c.result.isWolf) return []
  const used = m.turns?.filter((t) => t.about === about(c)) ?? []
  const replies = chat.replies.filter((r) => r.about === about(c))
  if (!m.view.settings.roles[c.role]) return used.length ? [] : options(m, c, used)
  const reply = openReply(m, c, chat)
  if (reply) return answerOptions(m, reply)
  const limit = (closing || p.isNpc ? 1 : 2) + replies.length
  if (used.length >= limit || used.some((t) => t.from === m.view.you.id)) return []
  return unusedOptions(m, c, !p.isNpc && !waiting(m, chat, p.name), used, replies)
}
function unusedOptions(m: Mind, c: PublicClaim, canAsk: boolean, used: Turn[], replies: Chat['replies']) {
  const all = options(m, c, used)
  const choices = all.filter((o) =>
    'ask' in o
      ? canAsk && ![...used, ...replies].some((t) => t.topic === o.ask)
      : !used.some((t) => t.reactionKind === o.react),
  )
  if (choices.length || used.length) return choices
  const reactions: Option[] = all.filter((o) => 'react' in o)
  return reactions.length ? reactions : [{ react: c.role }]
}
export function followup(
  m: Mind,
  chat: Chat,
  closing: boolean,
  random: Random,
  from?: string,
): Intent | undefined {
  for (const c of latest(m.claims, m.view.day)) {
    if (from && c.from !== from) continue
    const choices = followupOptions(m, c, chat, closing)
    if (!choices.length) continue
    const choice = pick(choices, random)
    const name = chat.players.find((p) => p.id === c.from)!.name
    const key = about(c)
    const subject = choice.subject
    const to = openReply(m, c, chat)?.line.id ?? projectedLine(m, c.line)
    if ('ask' in choice) {
      const topic = choice.ask
      const { text, wording } = chooseWords(m, 'ask/' + topic, prompts[topic].lines, random)
      const question = fill(
        c.role === 'medium' ? text.replace('を占った', 'の') : text,
        m.view.players.find((p) => p.id === subject)?.name ?? '',
      )
      return {
        kind: 'ask',
        topic,
        name,
        key: JSON.stringify([key, topic]),
        question,
        wording,
        about: key,
        to,
        subject,
      }
    }
    const source = chat.lines.findLast((e) => e.from === c.from)?.text ?? ''
    return { ...replyTo(m, random, name, source, choice.react, choice.slot), about: key, to, subject }
  }
}

const declarable = new Set(['seer', 'medium', 'knight', 'hunter', 'nekomata', 'villager'])
const liar = (role: RoleId | null) => role === 'werewolf' || role === 'madman'
function counterChance(m: Mind, claim: PublicClaim) {
  const { role } = m.view.you
  if (!m.traits || !declarable.has(claim.role)) return 0
  if (role === claim.role) return readiness(m.traits).counter
  if ((role !== 'werewolf' && role !== 'madman') || known(m, claim.from) || count(m, claim.role) > 1) return 0
  if (m.disguise) return m.disguise === claim.role ? rates.rival.planned : 0
  return isDisguise(claim.role) ? rates.rival[m.traits.bold ? 'bold' : 'honest'][role] : 0
}
// A liar must be able to speak second, or the second of two seers would always be real.
export function counters(m: Mind, claim: PublicClaim, random: Random) {
  return random() < counterChance(m, claim)
}
function chance(m: Mind, c: PublicClaim) {
  const role = m.view.you.role
  if (c.result?.playerId === m.view.you.id && c.result.isWolf) return 0
  const holder = role === c.role
  if (!holder && role !== 'madman' && role !== 'werewolf') return 0
  if (m.traits && !holder && m.disguise) return 0
  const n = m.view.settings.roles[c.role]
  if (!n || !declarable.has(c.role)) return 0
  if (n > 1) return m.turns?.some((t) => t.about === about(c) && t.kind === 'declare') ? 0 : rates.fellow
  if (holder) return rates.legacy.counter
  if (count(m, c.role) >= 2) return 0
  return role === 'madman' ? rates.legacy.madman : rates.legacy.werewolf
}
// A result added later belongs to the same claim.
function sameClaim(key: string | undefined, c: PublicClaim) {
  return !!key && key.startsWith(JSON.stringify([c.from, c.day, c.role]).slice(0, -1) + ',')
}
function accepts(m: Mind, c: PublicClaim, random: Random, previous?: Turn) {
  if (m.traits && m.view.settings.roles[c.role] === 1)
    return sameClaim(m.counter, c) && (!liar(m.view.you.role) || count(m, c.role) < 3)
  if (previous && (previous.seen ?? previous.line) >= projectedLine(m, c.line)) return false
  const probability = chance(m, c)
  return probability && random() < probability
}
export function declare(m: Mind, random: Random): Intent | undefined {
  const { you, players, day, settings } = m.view
  if (players.find((p) => p.id === you.id)?.claim || m.claims.some((c) => c.from === you.id)) return
  if (you.role === 'villager' && m.disguise === 'knight') return
  const previous = m.turns?.findLast((t) => t.from === you.id && t.kind !== 'hello')
  for (const c of latest(m.claims, day)) {
    const p = players.find((p) => p.id === c.from && p.alive)
    if (p && accepts(m, c, random, previous))
      return {
        kind: 'declare',
        role: c.role,
        name: p.name,
        fellow: settings.roles[c.role] > 1,
        about: about(c),
        to: projectedLine(m, c.line),
      }
  }
}
