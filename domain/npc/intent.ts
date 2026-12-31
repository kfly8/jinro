import { rates } from './characters'
import { about } from './claims'
import { fact, reasonOf, reasonWords } from './reasons'
import { followup, declare } from './followups'
import { question } from './questions'
import { personas } from './personas'
import { roomReply, reaction } from './reactions'
import { discussion, late, opinion, projectedLine } from './conversation'
import { smalltalkReply } from './smalltalk'
import { invitesClaim, namedQuestion, opinionQuestion } from './mentions'
import { stance, suspects, type Mind, type Intent, type Owed } from './mind'
import { evidence, publicReason, total, scores } from './evidence'
import { exposesPack } from './credibility'
import { favourable } from './defence'
import { chooseHunch, gut, keepsHunch } from './strategy'
import { pick, type Random } from '../random'
import type { PublicClaim, GamePlayer } from '../game'
function pendingWolf(m: Mind) {
  return m.results.find(
    (r) => r.wolf && !m.claims.some((c) => c.from === m.view.you.id && c.result?.playerId === r.id),
  )
}

function legacyReading(m: Mind, self: Mind['view']['players'][number]) {
  const last = m.results.at(-1)
  const { role, id } = self
  const { day } = m.view
  const result = !self.claim && role === 'seer' ? (m.results.find((r) => r.wolf) ?? last) : last
  return owesResult(day, m.claims, { id, role, results: m.results }) ? result : undefined
}
function overdue(m: Mind, result: Mind['results'][number]) {
  return m.view.you.role === 'seer' && result.wolf && result.day + 1 < m.view.day
}
function reading(m: Mind, self: Mind['view']['players'][number]) {
  if (!m.character) return legacyReading(m, self)
  const last = m.results.at(-1)
  const { role, id } = self
  const { day } = m.view
  if (!last || (role !== 'seer' && role !== 'medium')) return
  const wolf = pendingWolf(m)
  const result = wolf ?? last
  const told = m.claims.filter((c) => c.from === id && c.result)
  if (told.some((c) => c.day === day || c.result?.playerId === result.id)) return
  if (result.wolf || m.counter || self.claim) return result
  const { opening, clear } = m.character.claims
  if ((m.reportDraw ?? 1) < (day === 1 ? opening : clear)) return result
}

function owesResult(day: number, claims: PublicClaim[], p: Pick<GamePlayer, 'id' | 'role' | 'results'>) {
  const last = p.results.at(-1)
  return (
    last &&
    (p.role === 'medium' ||
      (p.role === 'seer' &&
        (day >= 2 ||
          last.wolf ||
          claims.some((c) => c.from !== p.id && c.day === day && c.role === p.role)))) &&
    !claims.some((c) => c.day === day && c.from === p.id && c.result)
  )
}

const needsSpeech = new Set([
  'mismatch',
  'namedMismatch',
  'unanswered',
  'trustWolf',
  'namedTrustWolf',
  'claimed',
  'conflict',
])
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
          t.why && t.value > 0 && (chat.spoken.has(t.p.id) || !needsSpeech.has(reasonOf(t.why)?.kind ?? '')),
      )
  const after = chat.lines.findLast((e) => e.from === self.id)?.id ?? 0
  const accusations = m.claims.filter((c) => c.result?.playerId === self.id && c.result.isWolf)
  const accusedBy = new Set(accusations.map((c) => c.from))
  const due = reading(m, self)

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
    accusedBy,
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
    (addressed && chat.lines.find((e) => e.id === addressed.line)) ??
    (m.owed === undefined ? namedQuestion(v, self.id, chat.lines, m.turns) : undefined)
  if (source && !addressed && !opinionQuestion(source.text))
    return smalltalkReply(m, { line: source.id, from: source.from!, text: source.text }, random)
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
function opinionAnswer(context: Context, owed: Owed): Intent {
  const name = context.v.players.find((p) => p.id === owed.from)!.name
  const answer = { kind: 'answer' as const, name, source: owed.text }
  if (!context.others.length) return answer
  const { name: candidate, why } = position(context)
  return { ...answer, candidate, why }
}
// Turning the doubt back leaves no room for evidence, so it counts as a bare denial. One that the
// speaker knows to be innocent gets the ordinary answer.
function comeback({ m, others, facts }: Context, from?: string): Intent | undefined {
  const accuser = m.character?.fightsBack && others.find((p) => p.id === from && total(facts.get(p.id)) > -1)
  if (accuser) return { kind: 'defend', candidate: accuser.name, why: fact('doubtedMe').reason }
}
function denial(context: Context, from?: string): Intent {
  const why = favourable(context.m, context.self.id)
  return comeback(context, from) ?? (why ? { kind: 'defend', why } : { kind: 'defend' })
}
function respond(context: Context, owed: Owed): Intent {
  const { m, v, self, random } = context
  const claim = m.claims.find((c) => c.from === owed.from && c.line === owed.line)
  const accused = claim?.result?.playerId === self.id && claim.result.isWolf
  if (accused || opinion(owed.text, self.name, v.players) > 0) {
    return denial(context, owed.from)
  }
  const response = declaration(context, owed, claim)
  if (response) return response
  if (opinionQuestion(owed.text)) return opinionAnswer(context, owed)
  return smalltalkReply(m, owed, random, claim)
}
// A due report may take a regular line when asked for, or when no other is left today.
function declaration(context: Context, owed: Owed, claim?: PublicClaim) {
  const { m, self } = context
  const mayReport =
    m.available?.includes(self.id) &&
    (m.last || ((claim || invitesClaim(owed.text)) && m.turns?.findLast((t) => !t.human)?.kind !== 'claim'))
  return (
    (mayReport ? report(context) : undefined) ??
    claimResponse(context, owed, claim) ??
    // A bluffer may do the same, so that the order is no proof of a real seer.
    (mayReport && !claim ? bluff({ ...context, second: false }) : undefined)
  )
}
function claimResponse(context: Context, owed: Owed, claim?: PublicClaim) {
  const { m, chat, closing, random } = context
  const line = projectedLine(m, owed.line)
  const plan = chat.replies.find((r) => r.line.id === line)?.about
  if (!claim && !plan) return
  if (claim) {
    const rival = counterclaim(context)
    if (rival?.about === about(claim)) return rival
  }
  return followup(m, chat, !!closing, random, owed.from)
}
function defend(context: Context): Intent | undefined {
  const { m, v, random, facts, chat } = context
  if (m.accuser) {
    const back = comeback(context, m.accuser)
    if (back) return back
    const speaker = v.players.find((p) => p.id === m.accuser && p.alive)
    const clue = publicReason(facts.get(m.accuser))
    if (
      speaker &&
      clue &&
      chat.spoken.has(speaker.id) &&
      random() < 0.5 &&
      m.claims.some((c) => c.from === m.accuser && c.result?.playerId === v.you.id && c.result.isWolf)
    )
      return { kind: 'doubt', name: speaker.name, why: clue }
    const why =
      favourable(m, v.you.id) ?? (reasonOf(m.accuserWhy)?.kind === 'gut' ? '相手の理由はただの勘だった' : '')
    return why ? { kind: 'defend', why } : { kind: 'defend' }
  }
}
function report(context: Context): Intent | undefined {
  const { due: result, role, v, m } = context
  if (result && (role === 'medium' || role === 'seer')) {
    return { kind: 'claim', role, name: v.players.find((p) => p.id === result.id)!.name, wolf: result.wolf }
  }
  // A false rival reports as readily as the real one.
  if (m.counter && (m.disguise === 'seer' || m.disguise === 'medium')) return plannedBluff(context)
}
function protectPack({ m, others, facts, chat }: Context): Intent | undefined {
  const accuser = others.find((p) => m.claims.some((c) => c.from === p.id && exposesPack(m, c)))
  const reason = accuser && publicReason(facts.get(accuser.id))
  if (accuser && reason && chat.spoken.has(accuser.id))
    return { kind: 'doubt', name: accuser.name, why: reason }
}
function mayFakeReading({ self, m, v, random }: Context) {
  const claimed = self.claim ?? m.claims.findLast((c) => c.from === self.id)?.role
  if (claimed) return claimed === 'seer'
  if (!v.settings.roles.seer) return false
  const seers = new Set(m.claims.filter((c) => c.role === 'seer').map((c) => c.from))
  if (seers.size >= 2) return false
  // A declined counterclaim must not get another draw as an ordinary bluff.
  if (!m.accusedToday && m.claims.some((c) => c.day === v.day && c.role === 'seer')) return false
  return random() < rates.legacy.bluff
}
function rivals(m: Mind, id: string, role: PublicClaim['role']) {
  return new Set(m.claims.filter((c) => c.role === role && c.from !== id).map((c) => c.from)).size
}
// Speaking second is for those who drew it when the rival claimed.
function mayFollow(m: Mind, id: string, role: PublicClaim['role']) {
  const n = rivals(m, id, role)
  return n < 3 && (!n || !!m.counter || m.view.settings.roles[role] > 1)
}
function eligibleBluff({ m, v, self, chat }: Context) {
  const role = m.disguise
  if (!role || !v.settings.roles[role] || (self.claim && self.claim !== role)) return
  const own = m.claims.filter((c) => c.from === self.id)
  if (own.some((c) => c.day === v.day || c.role !== role)) return
  const rival = rivals(m, self.id, role) > 0
  if (!m.character?.eager && v.day === 1 && !chat.lines.length) return
  if (self.role === 'villager') {
    if (role !== 'knight' || rival || !m.character || m.owed) return
  } else if (self.role !== 'werewolf' && self.role !== 'madman') return
  if (!own.length && !mayFollow(m, self.id, role)) return
  return { role, own }
}
function plannedBluff(context: Context): Intent | undefined {
  const plan = eligibleBluff(context)
  if (!plan) return
  const { role, own } = plan
  const { m, others, random } = context
  if (role === 'seer') {
    if (m.view.day === 1 && !m.view.settings.firstNightSeer) return
    return fakeReading(m, others, random)
  }
  if (role === 'medium') return fakeMedium(m, own, random)
  if (!own.length && !m.owed) return { kind: 'declare', role, name: '', fellow: false }
}
// Otherwise the first knight or hunter to come forward would always be a liar.
function volunteer({ m, self, role }: Context): Intent | undefined {
  if ((role !== 'knight' && role !== 'hunter') || !m.character || self.claim || m.owed) return
  if (rivals(m, self.id, role) || (m.reportDraw ?? 1) >= m.character.claims.volunteer) return
  return { kind: 'declare', role, name: '', fellow: false }
}
function fakeMedium(m: Mind, own: PublicClaim[], random: Random): Intent | undefined {
  const votes = m.votes?.length ? m.votes : [m.view.lastVote]
  const exile = votes.findLast((v) => v?.exiled && v.day < m.view.day)?.exiled
  if (!exile || own.some((c) => c.result?.playerId === exile)) return
  const name = m.view.players.find((p) => p.id === exile)!.name
  const found = own.filter((c) => c.result?.isWolf).length
  return {
    kind: 'claim',
    role: 'medium',
    name,
    wolf: found + 1 < m.view.settings.roles.werewolf && random() < rates.falseWolf,
  }
}
function bluff(context: Context): Intent | undefined {
  const { second, v, m, self, role, random, others, chat } = context
  if (m.character) return volunteer(context) ?? plannedBluff(context)
  // An accused seer reports after defending itself, so an accused bluffer must be able to as well.
  const mayBluff =
    !second || m.accuser || m.accusedToday || m.turns?.some((t) => t.from === self.id && t.kind === 'defend')
  if (
    (second || v.day > 1 || chat.lines.length) &&
    mayBluff &&
    !m.claims.some((c) => c.day === v.day && c.from === self.id) &&
    (role === 'werewolf' || role === 'madman') &&
    mayFakeReading(context)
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
      wolf:
        found.size < v.settings.roles.werewolf &&
        random() < (m.character ? rates.falseWolf : rates.legacy.falseWolf),
    }
  }
}
function react({ m, chat, after, self, random }: Context, repeat: boolean): Intent | undefined {
  const response = roomReply(m, chat, random)
  if (response) return response
  const reply = chat.replies.findLast(
    (r) =>
      !r.about &&
      r.line.id > after &&
      r.speaker.id !== self.id &&
      (r.askedBy === self.id || (!r.askedBy && !r.speaker.isNpc)),
  )
  if (
    reply &&
    !m.turns?.some((t) => t.kind === 'react' && t.line > reply.line.id && t.name === reply.speaker.name)
  )
    return reaction(m, reply, random)

  if (repeat) {
    const other = chat.replies.findLast(
      (r) =>
        !r.about &&
        r.subject &&
        r.speaker.id !== self.id &&
        !m.turns?.some((t) => t.kind === 'react' && t.name === r.speaker.name && t.line > r.line.id),
    )
    if (other) return reaction(m, other, random)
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
// One who likes to side with people needs no grounds. Nobody sides with their own suspect.
function maySupport({ m, top, previous }: Context, id: string, value: number) {
  if ([m.hunch, top?.p.id, previous?.target].includes(id)) return false
  return value < (m.character?.backs ? 0.3 : 0)
}
function support(context: Context): Intent | undefined {
  const { ranked, accusedBy, m, v, chat } = context
  const ally = ranked.findLast(
    ({ p, value }) =>
      maySupport(context, p.id, value) &&
      !accusedBy.has(p.id) &&
      (m.claims.some((c) => c.from === p.id && c.day === v.day) ||
        chat.replies.some((r) => r.speaker.id === p.id && !r.askedBy)),
  )
  if (ally && !m.turns?.some((t) => t.kind === 'support' && t.name === ally.p.name))
    return { kind: 'support', name: ally.p.name }
}
function pileOn({ m, v, chat, self }: Context, id: string) {
  const voices = new Set(m.turns?.filter((t) => t.target === id).map((t) => t.from))
  for (const [from, o] of chat.opinions.get(id) ?? []) if (o.value > 0) voices.add(from)
  for (const c of m.claims)
    if (c.day === v.day && c.result?.playerId === id && c.result.isWolf) voices.add(c.from)
  if (!m.character?.objects) return voices.size >= 2
  voices.delete(self.id)
  return voices.size > 0
}
function objection(context: Context): Intent | undefined {
  const { m, self, chat, facts, top, random } = context
  const previous = m.turns?.filter((t) => t.kind === 'object') ?? []
  if (previous.length >= 2 || previous.some((t) => t.from === self.id)) return
  const publicScores = scores(facts)
  const chance = m.character?.objects ?? personas[self.avatar].objectionChance ?? 0.14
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
    if (!pileOn(context, p.id) || random() >= chance) continue
    if (top?.why) return { kind: 'object', name: p.name, candidate: top.p.name, why: top.why }
    return { kind: 'object', name: p.name, why: favourable(m, p.id) }
  }
}

function sameReason(previous: NonNullable<ReturnType<typeof stance>>, why: string) {
  const prior = reasonOf(previous.why)
  const next = reasonOf(why)
  return (previous.reasonKind ?? prior?.kind) === next?.kind && prior?.slot === next?.slot
}
function habitual(context: Context) {
  const { character } = context.m
  if (character?.backs) return support(context)
  if (character?.points) return doubt(context)
}
const urgent = (m: Mind, score: number) => score > 4 || !!m.character?.asks
function discuss(context: Context): Intent {
  const { chat, v, random, closing, previous, m } = context
  const response = followup(m, chat, !!closing, random) ?? objection(context)
  if (response) return response
  const candidate = position(context)
  const repeat =
    previous &&
    previous.target === v.players.find((p) => p.name === candidate.name)?.id &&
    sameReason(previous, candidate.why)
  if (closing && !repeat) return { kind: 'conclude', ...candidate }

  const reaction = react(context, !!repeat)
  if (reaction) return reaction
  const opinion = closing ? doubt(context) : openTalk(context)
  return opinion ?? { kind: 'conclude', ...candidate, ...(repeat && { confirm: true }) }
}
function openTalk(context: Context): Intent | undefined {
  const { chat, v, random, m } = context
  const habit = habitual(context)
  if (habit) return habit
  const ask = question(m, chat, random)
  if (!chat.lines.length && v.day === 1 && random() < 0.5) return { kind: 'greet' }
  if (ask && urgent(m, ask.score)) return ask.intent
  return doubt(context) ?? support(context) ?? ask?.intent
}

function counterclaim({ m, random }: Context) {
  if (!m.accuser) return declare(m, random)
}
function decideIntent(
  m: Mind,
  random: Random,
  second: boolean,
  assessment?: ReturnType<typeof assess>,
): Intent {
  if (!m.view.day) return { kind: 'greet' }
  const context = { ...(assessment ?? assess(m)), random, second }
  // A night numbered d is announced on day d+1. Keep an unrelated reply queued.
  if (m.character && context.due && overdue(m, context.due)) return report(context)!
  if (m.owed) return respond(context, m.owed)
  const moves = second
    ? [answer, report, counterclaim, bluff, defend]
    : [answer, defend, report, counterclaim, protectPack, bluff]
  for (const move of moves) {
    const result = move(context)
    if (result) return result
  }
  if (!context.others.length) return { kind: 'greet' }
  return discuss(context)
}

export function intent(
  m: Mind,
  random: Random,
  second: boolean,
  assessment?: ReturnType<typeof assess>,
): Intent {
  const i = decideIntent(m, random, second, assessment)
  if (!('why' in i && i.why)) return i
  const { text, ...meta } = reasonWords(m, i.why, random)
  return { ...i, ...meta, why: text }
}
