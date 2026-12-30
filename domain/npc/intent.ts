import { question } from './questions'
import { personas } from './personas'
import { roomReply, consequence } from './reactions'
import { discussion, late } from './conversation'
import { directQuestion } from './mentions'
import { stance, suspects, type Mind, type Intent } from './mind'
import { evidence, publicReason, total, scores } from './evidence'
import { exposesPack } from './credibility'
import { favourable } from './defence'
import { chooseHunch, gut, keepsHunch } from './strategy'
import { pick, type Random } from '../random'
import type { PublicClaim, GamePlayer } from '../game'
function owesResult(day: number, claims: PublicClaim[], p: Pick<GamePlayer, 'id' | 'role' | 'results'>) {
  const last = p.results.at(-1)
  return (
    last &&
    (p.role === 'medium' || (p.role === 'seer' && (day >= 2 || last.wolf))) &&
    !claims.some((c) => c.day === day && c.from === p.id && c.result)
  )
}

export function assess(m: Mind) {
  const v = m.view
  const self = v.players.find((p) => p.id === v.you.id)!
  const role = self.role

  const chat = discussion(m)
  const facts = evidence(m, chat)
  const others = suspects(m)
  const ranked = others
    .map((p) => {
      const items = facts.get(p.id)
      const reported = m.claims.some(
        (c) => c.from === self.id && c.result?.playerId === p.id && c.result.isWolf,
      )
      return { p, why: reported ? '占いで人狼と伝えたから' : publicReason(items), value: total(items) }
    })
    .sort((a, b) => b.value - a.value)
  const top = keepsHunch(m, others, facts)
    ? undefined
    : ranked.find(
        (t) =>
          t.why &&
          t.value > 0 &&
          (chat.spoken.has(t.p.id) || !/言ったこと|質問に答えて|信じた人|名乗った|結果を出した/.test(t.why)),
      )
  const after = chat.lines.findLast((e) => e.from === self.id)?.id ?? 0
  const accusations = m.claims.filter((c) => c.result?.playerId === self.id && c.result.isWolf)
  const accusedBy = new Set(accusations.map((c) => c.from))
  const last = m.results.at(-1)
  const due = owesResult(v.day, m.claims, { id: self.id, role, results: m.results })

  const closing = late(m) || (m.closing && chat.lines.length > 0)
  return {
    closing,
    m,
    v,
    self,
    role,
    previous: stance(m),
    chat,
    facts,
    others,
    ranked,
    top,
    after,
    accusations,
    accusedBy,
    last,
    due,
  }
}
type Context = ReturnType<typeof assess> & { random: Random; second: boolean }
function position({ top, m, random, facts, others }: Context) {
  if (top?.why) return { name: top.p.name, why: top.why }
  const id = m.hunch ?? chooseHunch(m, random, facts)
  return { name: (others.find((p) => p.id === id) ?? others[0]).name, why: gut }
}

function answer(context: Context): Intent | undefined {
  const { m, v, self, after, chat, others, top, random } = context
  const addressed = m.turns?.findLast(
    (t) => t.kind === 'ask' && !t.human && t.name === self.name && t.line > after,
  )
  const source =
    (addressed && chat.lines.find((e) => e.id === addressed.line)) ?? directQuestion(m, chat.lines)
  if (source) {
    const answer = {
      kind: 'answer' as const,
      name: v.players.find((p) => p.id === source.from)!.name,
      source: source.text,
    }
    const quiet = personas[self.avatar].lines === 1
    if (!others.length || (!top && random() > (quiet ? 0.78 : 0.95))) return answer
    const { name, why } = position(context)
    return { ...answer, candidate: name, why }
  }
}
function defend({ m, v, second, due, random, facts, chat }: Context): Intent | undefined {
  if (m.accuser && !(second && due)) {
    const speaker = v.players.find((p) => p.id === m.accuser && p.alive)
    const why = publicReason(facts.get(m.accuser))
    if (
      speaker &&
      why &&
      chat.spoken.has(speaker.id) &&
      random() < 0.5 &&
      m.claims.some((c) => c.from === m.accuser && c.result?.playerId === v.you.id && c.result.isWolf)
    )
      return { kind: 'doubt', name: speaker.name, why }
    const last = m.turns?.findLast((t) => t.from === m.accuser && t.target === v.you.id)
    const fact = favourable(m, v.you.id) ?? (last?.why === gut ? '相手の理由はただの勘だった' : '')
    return fact ? { kind: 'defend', why: fact } : { kind: 'defend' }
  }
}
function report({ due, last, role, self, v, m }: Context): Intent | undefined {
  if (due && last && (role === 'medium' || role === 'seer')) {
    const result = !self.claim && role === 'seer' ? (m.results.find((r) => r.wolf) ?? last) : last
    return { kind: 'claim', role, name: v.players.find((p) => p.id === result.id)!.name, wolf: result.wolf }
  }
}
function protectPack({ m, others, facts, second, chat }: Context): Intent | undefined {
  const accuser = others.find((p) => m.claims.some((c) => c.from === p.id && exposesPack(m, c)))
  const reason = accuser && publicReason(facts.get(accuser.id))
  if (accuser && reason && !second && chat.spoken.has(accuser.id))
    return { kind: 'doubt', name: accuser.name, why: reason }
}
function bluff({ second, accusations, v, m, self, role, random, others, chat }: Context): Intent | undefined {
  // An accused seer reports after defending itself, so an accused bluffer must be able to as well.
  const mayBluff =
    !second ||
    (accusations.some((c) => c.day === v.day) && !m.claims.some((c) => c.day === v.day && c.from === self.id))
  if (
    (v.day > 1 || chat.lines.length) &&
    mayBluff &&
    (role === 'werewolf' || role === 'madman') &&
    (self.claim === 'seer' || random() < 0.22)
  ) {
    return fakeReading(m, others, random)
  }
}
function fakeReading(m: Mind, others: Context['others'], random: Random): Intent | undefined {
  const v = m.view
  const reports = m.claims.filter((c) => c.from === v.you.id && c.result)
  const fresh = others.filter((p) => !reports.some((c) => c.result?.playerId === p.id))
  if (fresh.length) {
    const found = new Set(reports.filter((c) => c.result?.isWolf).map((c) => c.result?.playerId))
    return {
      kind: 'claim',
      role: 'seer',
      name: pick(fresh, random).name,
      wolf: found.size < v.settings.roles.werewolf && random() < 0.32,
    }
  }
}
function react({ m, chat, after, self }: Context, repeat: boolean): Intent | undefined {
  const response = roomReply(m, chat)
  if (response) return response
  const reply = chat.replies.findLast(
    (r) =>
      r.line.id > after &&
      r.speaker.id !== self.id &&
      (r.askedBy === self.id || (!r.askedBy && !r.speaker.isNpc)),
  )
  if (
    reply &&
    !m.turns?.some((t) => t.kind === 'react' && t.line > reply.line.id && t.name === reply.speaker.name)
  )
    return { kind: 'react', name: reply.speaker.name, source: reply.line.text, topic: consequence(m, reply) }

  if (repeat) {
    const other = chat.replies.findLast(
      (r) =>
        r.subject &&
        r.speaker.id !== self.id &&
        !m.turns?.some((t) => t.kind === 'react' && t.name === r.speaker.name && t.line > r.line.id),
    )
    if (other)
      return {
        kind: 'react',
        name: other.speaker.name,
        source: other.line.text,
        topic: consequence(m, other),
      }
  }
}
function doubt({ top, chat, previous }: Context): Intent | undefined {
  if (
    top?.why &&
    top.why !== '占いで人狼と伝えたから' &&
    chat.spoken.has(top.p.id) &&
    top.value > 0.3 &&
    previous?.target !== top.p.id
  )
    return { kind: 'doubt', name: top.p.name, why: top.why }
}
function support({ ranked, accusedBy, m, v, chat }: Context): Intent | undefined {
  const ally = ranked.findLast(
    ({ p, value }) =>
      value < 0 &&
      !accusedBy.has(p.id) &&
      (m.claims.some((c) => c.from === p.id && c.day === v.day) ||
        chat.replies.some((r) => r.speaker.id === p.id && !r.askedBy)),
  )
  if (ally && !m.turns?.some((t) => t.kind === 'support' && t.name === ally.p.name))
    return { kind: 'support', name: ally.p.name }
}
function pileOn({ m, v, chat }: Context, id: string) {
  const voices = new Set(m.turns?.filter((t) => t.target === id).map((t) => t.from))
  for (const [from, o] of chat.opinions.get(id) ?? []) if (o.value > 0) voices.add(from)
  for (const c of m.claims)
    if (c.day === v.day && c.result?.playerId === id && c.result.isWolf) voices.add(c.from)
  return voices.size >= 2
}
function objection(context: Context): Intent | undefined {
  const { m, self, chat, facts, top, random } = context
  const previous = m.turns?.filter((t) => t.kind === 'object') ?? []
  if (previous.length >= 2 || previous.some((t) => t.from === self.id)) return
  const publicScores = scores(facts)
  for (const p of chat.players) {
    if (
      p.id === self.id ||
      top?.p.id === p.id ||
      m.hunch === p.id ||
      publicScores[p.id] >= 0.5 ||
      total(facts.get(p.id)) >= 5
    )
      continue
    if (previous.some((t) => t.name === p.name)) continue
    if (!pileOn(context, p.id) || random() >= (personas[self.avatar].objectionChance ?? 0.14)) continue
    if (top?.why) return { kind: 'object', name: p.name, candidate: top.p.name, why: top.why }
    return { kind: 'object', name: p.name, why: favourable(m, p.id) }
  }
}

function discuss(context: Context): Intent {
  const { chat, v, random, closing, previous, m } = context

  const protest = objection(context)
  if (protest) return protest
  const candidate = position(context)
  const repeat =
    previous &&
    previous.target === v.players.find((p) => p.name === candidate.name)?.id &&
    previous.why === candidate.why
  if (closing && !repeat) return { kind: 'conclude', ...candidate }

  const reaction = react(context, !!repeat)
  if (reaction) return reaction
  const ask = closing ? undefined : question(m, chat)
  if (!chat.lines.length && v.day === 1 && random() < 0.5) return { kind: 'greet' }
  if (ask && ask.score > 4) return ask.intent

  const opinion = doubt(context) ?? (closing ? undefined : support(context))
  if (opinion) return opinion
  if (ask) return ask.intent
  if (repeat) return { kind: 'conclude', ...candidate, confirm: true }
  return { kind: 'conclude', ...candidate }
}

export function intent(
  m: Mind,
  random: Random,
  second: boolean,
  assessment?: ReturnType<typeof assess>,
): Intent {
  if (!m.view.day) return { kind: 'greet' }
  const context = { ...(assessment ?? assess(m)), random, second }
  for (const move of [answer, defend, report]) {
    const result = move(context)
    if (result) return result
  }
  if (!context.others.length) return { kind: 'greet' }
  return protectPack(context) ?? bluff(context) ?? discuss(context)
}
