import { question, type Topic } from './questions'
import { personas } from './personas'
import { roomReply, consequence, unanswered, discussion, late, spoke, today } from './conversation'
import type { Choice, Game, GamePlayer, LogEntry, Phase, PublicClaim, RoleCounts, VoteResult } from '../game'
import { names } from '../roles'
import { pick, type Random } from '../random'

export interface NpcView {
  phase: Phase
  day: number
  now: number
  you: Pick<GamePlayer, 'id' | 'role'>
  players: (Pick<GamePlayer, 'id' | 'name' | 'alive' | 'isNpc' | 'role' | 'claim'> & { avatar: number })[]
  log: LogEntry[]
  lastVote: VoteResult | null
  settings: { roles: Pick<RoleCounts, 'seer' | 'werewolf'> }
  prompts: (Choice | { type: string })[]
}

export type DayRecord = {
  said: Record<string, string>
  trusted: Record<string, Record<string, number>>
  missed: string[]
}
export type Mind = {
  history?: Record<number, DayRecord>
  hunch?: string
  available?: string[]
  view: NpcView
  results: GamePlayer['results']
  claims: PublicClaim[]
  departures: { id: string; day: number; night: boolean }[]
  hint?: string
  closing?: boolean
  duration: number
  readonly remaining: number | null
  votes?: VoteResult[]
  turns?: Turn[]
  asked?: string[]
  // Who has just called this NPC a wolf, until it answers.
  accuser?: string
}
export type Turn = {
  line: number
  from: string
  kind: Intent['kind']
  name?: string
  topic?: Topic
  at?: number
  human?: boolean
  target?: string
  why?: string
  scores?: Record<string, number>
}
export type Intent =
  | { kind: 'hello' | 'greet' | 'defend' }
  | { kind: 'support'; name: string }
  | { kind: 'answer'; name: string; source?: string; candidate?: string; why?: string }
  | { kind: 'doubt' | 'conclude'; name: string; why: string; confirm?: boolean }
  | { kind: 'ask'; name: string; question: string; topic: Turn['topic']; key: string }
  | { kind: 'react'; name: string; source: string; topic: string }
  | { kind: 'claim'; name: string; role: 'seer' | 'medium'; wolf: boolean }

export function suspects({ view }: Mind) {
  return view.players.filter(
    (p) => p.alive && p.id !== view.you.id && !(view.you.role === 'werewolf' && p.role === 'werewolf'),
  )
}
function known(m: Mind, id: string) {
  const { you, players } = m.view
  if (you.role === 'werewolf') return players.find((p) => p.id === id)?.role === 'werewolf'
  if (you.id === id) return false
  return m.results.find((r) => r.id === id)?.wolf
}
function exposesPack(m: Mind, c: PublicClaim) {
  return m.view.you.role === 'werewolf' && c.result?.isWolf && known(m, c.result.playerId)
}
export function credibility(m: Mind, claim: PublicClaim, publicOnly = false) {
  const { from, role } = claim
  const { you } = m.view
  if (!publicOnly && from === you.id) return 1
  if (!publicOnly && role === you.role && role !== 'villager' && role !== 'werewolf') return 0
  const reports = new Map<string, boolean>()
  for (const c of m.claims) {
    if (c.from !== from || !c.result) continue
    const { playerId, isWolf } = c.result
    const truth = (publicOnly ? undefined : known(m, playerId)) ?? reports.get(playerId)
    if (truth !== undefined && truth !== isWolf) return 0
    reports.set(playerId, isWolf)
  }
  const rival = m.claims.some((c) => c.from !== from && c.role === role)
  const night = m.departures.some((d) => d.id === from && d.night)
  return (rival ? 0.5 : 1) * (night ? 1.5 : 1)
}
export type Evidence = { weight: number; reason: string; public: boolean }
function total(items: Evidence[] = []) {
  return items.reduce((sum, item) => sum + item.weight, 0)
}
export function publicReason(items: Evidence[] = []) {
  return items.filter((e) => e.public && e.weight > 0).sort((a, b) => b.weight - a.weight)[0]?.reason
}
export const gut = 'ただの勘'
export const undecided = 'まだ決め手がなくて迷った'

// Keep the public weights identical for every role. Private knowledge can
// change the total but never remove or reorder the public explanations.
export function evidence(m: Mind, chat = discussion(m)) {
  const v = m.view
  const facts = new Map<string, Evidence[]>()
  const alive = v.players.filter((p) => p.alive)
  const majority = late(m) && alive.filter((p) => spoke(m, p.id)).length > alive.length / 2
  const votes = m.votes?.length ? m.votes : v.lastVote ? [v.lastVote] : []
  const reports = m.claims.filter((c) => c.result)
  const missed = v.phase === 'day' ? unanswered(m, chat) : new Set<string>()
  for (const { id, name } of alive) {
    const items: Evidence[] = []
    facts.set(id, items)
    function add(weight: number, reason: string, visible = true) {
      if (weight) items.push({ weight, reason, public: visible })
    }
    const own = m.claims.findLast((c) => c.from === id)
    if (own) {
      const trust = credibility(m, own, true)
      const personal = credibility(m, own)
      const rival = m.claims.some((c) => c.from !== id && c.role === own.role)
      const reader = own.role === 'seer' || own.role === 'medium'
      if (!trust) add(2, '同じ人にちがう結果を出した')
      else if (reader) {
        add(
          rival ? 0.25 : 0.05,
          rival
            ? names[own.role] + 'がふたり以上いる'
            : names[own.role] + (own.result ? 'の結果が気になる' : 'と名乗ったのが気になる'),
        )
        add(-0.5 * trust, names[own.role] + 'と名乗った')
      }
      if (m.claims.some((c) => c.from === id && exposesPack(m, c)))
        add(2.5 - total(items), '仲間を見つけた', false)
      else if (!personal && trust) add(2 - total(items), '自分の知っていることと合わない', false)
    }
    const latest = new Map(reports.filter((c) => c.result!.playerId === id).map((c) => [c.from, c]))
    const cap = (n: number) => Math.max(-2.8, Math.min(2.8, n))
    let seen = 0
    let believed = 0
    for (const c of latest.values()) {
      const wolf = c.result!.isWolf
      const weight = wolf ? 1.9 : -1.2
      const next = seen + credibility(m, c, true) * weight
      add(cap(next) - cap(seen), names[c.role] + (wolf ? 'に人狼と言われた' : 'に人狼じゃないと言われた'))
      seen = next
      believed += credibility(m, c) * weight
    }
    add(cap(believed) - cap(seen), '自分だけが知る結果で見直した', false)
    for (const vote of votes) {
      if (vote.day >= v.day) continue
      const to = vote.votes.find((t) => t.from === id && !t.random)?.to
      if (!to) continue
      const when = vote.day === v.day - 1 ? 'きのう' : vote.day + '日目'
      if (to === v.you.id) add(0.8, when + 'の投票が気になる')
      if (m.departures.some((d) => d.night && d.id === to && d.day >= vote.day))
        add(0.18, '夜にいなくなった人に投票した')
      if (vote.exiled === to) {
        const medium = reports.findLast((c) => c.role === 'medium' && c.result!.playerId === to)
        if (medium)
          add(
            (medium.result!.isWolf ? -0.55 : 0.22) * credibility(m, medium, true),
            medium.result!.isWolf ? '霊媒師が人狼と言った人に投票した' : '霊媒師が白と言った人に投票した',
          )
      }
    }
    // Bound the combined effect over the entire game, including runoffs.
    let remaining = 0.6
    function small(weight: number, reason: string) {
      const used = Math.min(remaining, weight)
      add(used, reason)
      remaining -= used
    }
    if (missed.has(id)) small(0.15, '質問に答えていない')
    for (const [day, record] of Object.entries(m.history ?? {})) {
      const said = record.said[id]
      const ballot = votes.find((vote) => vote.day === Number(day))?.votes.find((t) => t.from === id && !t.random)
      if (said && ballot && ballot.to !== said) small(0.35, '言ったことと投票がちがう')
      if (record.missed.includes(id) && !(Number(day) === v.day && missed.has(id)))
        small(0.15, '質問に答えていない')
      if (
        reports.some((c) => {
          const line = record.trusted[id]?.[c.result!.playerId]
          return (
            line !== undefined && c.result!.isWolf && (c.line ?? 0) > line && credibility(m, c, true) >= 1
          )
        })
      )
        small(0.15, '信じた人が人狼と言われた')
    }
    const voices = [...(chat.opinions.get(id)?.values() ?? [])]
    const bias = Math.max(-0.6, Math.min(0.6, voices.reduce((a, b) => a + b, 0) * 0.35))
    add(bias, bias > 0 ? '話し合いで疑われている' : '信じる人がいる')
    if (majority && !spoke(m, id)) add(0.06, '今日はまだ話していない')
    if (publicReason(items)) {
      const doubters = new Set(
        m.turns
          ?.filter(
            (t) => t.from !== v.you.id && t.name === name && (t.kind === 'doubt' || t.kind === 'conclude'),
          )
          .map((t) => t.from),
      )
      add(Math.min(2, doubters.size) * 0.04, 'ほかにも疑う人がいる')
    }
    if (m.hint === id) add(1, '返事からの予想', false)
    const result = m.results.find((r) => r.id === id)
    if (result) add((result.wolf ? 10 : -10) - total(items), '自分の調べた結果', false)
    if (v.you.role === 'werewolf' && known(m, id)) add(-20 - total(items), '人狼の仲間', false)
  }
  return facts
}
export function suspicion(m: Mind, id: string) {
  return total(evidence(m).get(id))
}
type Facts = ReturnType<typeof evidence>
export function scores(facts: Facts) {
  return Object.fromEntries([...facts].map(([id, items]) => [id, total(items.filter((e) => e.public))]))
}

export function chooseHunch(m: Mind, random: Random, facts = evidence(m)) {
  return suspects(m)
    .map((p) => ({ id: p.id, score: total(facts.get(p.id)) + random() * 3 }))
    .sort((a, b) => b.score - a.score)[0]?.id
}

function stance(m: Mind) {
  return m.turns?.findLast((t) => t.from === m.view.you.id && t.target)
}

export function voteReason(m: Mind, facts: Facts, id: string) {
  const last = stance(m)
  if (last?.target === id && last.why === gut && scores(facts)[id] - (last.scores?.[id] ?? 0) < 0.1)
    return '勘で選んだ'
  if (m.claims.some((c) => c.from === m.view.you.id && c.result?.playerId === id && c.result.isWolf))
    return '占いで人狼と伝えたから'
  return publicReason(facts.get(id)) ?? (last && last.target !== id ? undecided : '勘で選んだ')
}

export function decide(m: Mind, random: Random, knownFacts?: ReturnType<typeof evidence>) {
  const v = m.view
  const a = v.prompts.find((p): p is Choice => 'candidates' in p)
  if (!a) return null
  const facts = knownFacts ?? evidence(m)
  let choices = v.players.filter((p) => a.candidates.includes(p.id))
  if (a.type === 'vote') {
    const last = stance(m)
    if (
      !last &&
      m.hunch &&
      choices.some((p) => p.id === m.hunch) &&
      !choices.some((p) => total(facts.get(p.id)) > 0 && publicReason(facts.get(p.id)))
    )
      return m.hunch
    if (last?.target && choices.some((p) => p.id === last.target && p.role !== 'werewolf')) {
      const current = scores(facts)
      const changed = choices.some((p) => {
        const delta = current[p.id] - (last.scores?.[p.id] ?? current[p.id])
        return p.id === last.target ? delta < -0.1 : delta > 0.1
      })
      if (!changed) {
        // Never turn from a known wolf, nor to somebody this NPC trusts.
        if (random() < 0.85 || total(facts.get(last.target)) >= 5) return last.target
        const alternatives = choices.filter(
          (p) => p.id !== last.target && p.role !== 'werewolf' && total(facts.get(p.id)) > -1,
        )
        if (alternatives.length) choices = alternatives
      }
    }
  }
  const score = (p: (typeof choices)[number]) => {
    if (a.type === 'vote') {
      if (v.you.role === 'werewolf' && p.role === 'werewolf') return -20
      return total(facts.get(p.id))
    }
    if (a.ability === 'divine') return m.results.some((r) => r.id === p.id) ? -20 : total(facts.get(p.id))
    if (a.ability === 'attack' || a.ability === 'guard') {
      const claim = m.claims.findLast((c) => c.from === p.id)
      const value = claim
        ? credibility(m, claim) * (claim.role === 'seer' ? 2 : claim.role === 'medium' ? 1 : 0)
        : 0
      if (a.ability === 'attack' && m.claims.some((c) => c.from === p.id && exposesPack(m, c)))
        return value + 2
      return value - 0.7 * total(facts.get(p.id))
    }
    return total(facts.get(p.id))
  }
  return (
    choices.map((p) => ({ id: p.id, score: score(p) + random() * 3 })).sort((a, b) => b.score - a.score)[0]
      ?.id ?? null
  )
}
export function latestMention(m: Mind) {
  const v = m.view
  const self = v.players.find((p) => p.id === v.you.id)!
  return today(m).findLast((e) => e.kind === 'chat' && e.from !== self.id && e.text.includes(self.name))
}

export function directQuestion(m: Mind) {
  const self = m.view.players.find((p) => p.id === m.view.you.id)!
  const lines = today(m)
  const last = lines.findLast((e) => e.from === self.id)?.id ?? 0
  return lines.findLast(
    (e) =>
      e.id > last &&
      e.kind === 'chat' &&
      e.text.includes(self.name) &&
      !m.view.players.some(
        (p) =>
          p.alive && p.isNpc && e.text.includes(p.name) && e.text.indexOf(p.name) < e.text.indexOf(self.name),
      ) &&
      /[?？]|どう思う|教えて|なぜ|どうして/.test(e.text) &&
      m.view.players.some((p) => p.id === e.from && p.alive && !p.isNpc),
  )
}

// Needs the full state: a projected log is renumbered per viewer, so its ids do not match `line`.
export function freshAccuser(s: Pick<Game, 'day' | 'log' | 'claims'>, id: string) {
  const latest = s.claims.findLast((c) => c.day === s.day && c.result?.playerId === id && c.result.isWolf)
  if (!latest) return
  const lastLine = s.log.findLast((e) => e.day === s.day && e.from === id && e.channel === 'public')
  if (!lastLine || (latest.line ?? 0) > lastLine.id) return latest.from
}

function owesResult(day: number, claims: PublicClaim[], p: Pick<GamePlayer, 'id' | 'role' | 'results'>) {
  const last = p.results.at(-1)
  return (
    last &&
    (p.role === 'medium' || (p.role === 'seer' && (day >= 2 || last.wolf))) &&
    !claims.some((c) => c.day === day && c.from === p.id && c.result)
  )
}

export function intent(m: Mind, random: Random, second: boolean): Intent {
  const v = m.view
  const self = v.players.find((p) => p.id === v.you.id)!
  const role = self.role
  if (!v.day) return { kind: 'greet' }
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
  const top = ranked.find(
    (t) =>
      t.why &&
      t.value > 0 &&
      (spoke(m, t.p.id) || !/言ったこと|質問に答えて|信じた人|名乗った|結果を出した/.test(t.why)),
  )
  function position() {
    if (top?.why) return { name: top.p.name, why: top.why }
    const id = m.hunch ?? chooseHunch(m, random, facts)
    return { name: (others.find((p) => p.id === id) ?? others[0]).name, why: gut }
  }
  const after = chat.lines.findLast((e) => e.from === self.id)?.id ?? 0
  const addressed = m.turns?.findLast(
    (t) => t.kind === 'ask' && !t.human && t.name === self.name && t.line > after,
  )
  const source = (addressed && chat.lines.find((e) => e.id === addressed.line)) ?? directQuestion(m)
  if (source) {
    const answer = {
      kind: 'answer' as const,
      name: v.players.find((p) => p.id === source.from)!.name,
      source: source.text,
    }
    const quiet = personas[self.avatar].lines === 1
    if (!others.length || (!top && random() > (quiet ? 0.78 : 0.95))) return answer
    const { name, why } = position()
    return { ...answer, candidate: name, why }
  }
  const accusations = m.claims.filter((c) => c.result?.playerId === self.id && c.result.isWolf)
  const accusedBy = new Set(accusations.map((c) => c.from))
  const last = m.results.at(-1)
  const due = owesResult(v.day, m.claims, { id: self.id, role, results: m.results })
  if (m.accuser && !(second && due) && random() < 0.85) {
    const speaker = v.players.find((p) => p.id === m.accuser && p.alive)
    const why = publicReason(facts.get(m.accuser))
    return speaker && why && spoke(m, speaker.id) && random() < 0.5
      ? { kind: 'doubt', name: speaker.name, why }
      : { kind: 'defend' }
  }
  if (due && last && (role === 'medium' || role === 'seer')) {
    const result = !self.claim && role === 'seer' ? (m.results.find((r) => r.wolf) ?? last) : last
    return { kind: 'claim', role, name: v.players.find((p) => p.id === result.id)!.name, wolf: result.wolf }
  }
  if (!others.length) return { kind: 'greet' }
  const accuser = others.find((p) => m.claims.some((c) => c.from === p.id && exposesPack(m, c)))
  const reason = accuser && publicReason(facts.get(accuser.id))
  if (accuser && reason && !second && spoke(m, accuser.id))
    return { kind: 'doubt', name: accuser.name, why: reason }
  // An accused seer reports after defending itself, so an accused bluffer must be able to as well.
  const mayBluff =
    !second ||
    (accusations.some((c) => c.day === v.day) && !m.claims.some((c) => c.day === v.day && c.from === self.id))
  if (
    (v.day > 1 || today(m).length) &&
    mayBluff &&
    (role === 'werewolf' || role === 'madman') &&
    (self.claim === 'seer' || random() < 0.22)
  ) {
    const reports = m.claims.filter((c) => c.from === self.id && c.result)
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
  const previous = stance(m)
  const closing = late(m) || (m.closing && chat.lines.length > 0)
  const candidate = position()
  const repeat =
    previous &&
    previous.target === v.players.find((p) => p.name === candidate.name)?.id &&
    previous.why === candidate.why
  if (closing && !repeat) return { kind: 'conclude', ...candidate }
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
  const ask = closing ? undefined : question(m, chat)
  if (!chat.lines.length && v.day === 1 && random() < 0.5) return { kind: 'greet' }
  if (ask && ask.score > 4) return ask.intent
  if (
    top?.why &&
    top.why !== '占いで人狼と伝えたから' &&
    spoke(m, top.p.id) &&
    top.value > 0.3 &&
    stance(m)?.target !== top.p.id
  )
    return { kind: 'doubt', name: top.p.name, why: top.why }
  const ally = ranked.findLast(
    ({ p, value }) =>
      value < 0 &&
      !accusedBy.has(p.id) &&
      (m.claims.some((c) => c.from === p.id && c.day === v.day) ||
        chat.replies.some((r) => r.speaker.id === p.id && !r.askedBy)),
  )
  if (ally && !closing && !m.turns?.some((t) => t.kind === 'support' && t.name === ally.p.name))
    return { kind: 'support', name: ally.p.name }
  if (ask) return ask.intent
  if (repeat) return { kind: 'conclude', ...candidate, confirm: true }
  return { kind: 'conclude', ...candidate }
}
