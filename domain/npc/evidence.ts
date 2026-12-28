import { credibility, exposesPack, known } from './credibility'
import { discussion, late, unanswered } from './conversation'
import type { Mind, Participant, DayRecord } from './mind'
import type { PublicClaim } from '../game'
import { names } from '../roles'
export type Evidence = { weight: number; reason: string; public: boolean }
export function total(items: Evidence[] = []) {
  return items.reduce((sum, item) => sum + item.weight, 0)
}
export function publicReason(items: Evidence[] = []) {
  return items.filter((e) => e.public && e.weight > 0).sort((a, b) => b.weight - a.weight)[0]?.reason
}

function prepare(m: Mind, chat: ReturnType<typeof discussion>) {
  const v = m.view
  const alive = chat.players
  const majority = late(m) && alive.filter((p) => chat.spoken.has(p.id)).length > alive.length / 2
  const votes = m.votes?.length ? m.votes : v.lastVote ? [v.lastVote] : []
  const reports = m.claims.filter((c) => c.result)
  const latestByTarget = new Map<string, Map<string, PublicClaim>>()
  for (const report of reports) {
    const id = report.result!.playerId
    if (!latestByTarget.has(id)) latestByTarget.set(id, new Map())
    latestByTarget.get(id)!.set(report.from, report)
  }
  const ownBySpeaker = new Map(m.claims.map((c) => [c.from, c]))
  const exposedBy = new Set(reports.filter((c) => exposesPack(m, c)).map((c) => c.from))
  const missed = v.phase === 'day' ? unanswered(m, chat) : new Set<string>()

  const trust = new Map(m.claims.map((c) => [c, credibility(m, c, true)]))
  const personal = new Map(m.claims.map((c) => [c, credibility(m, c)]))
  const reliable = reports.filter((c) => c.result!.isWolf && trust.get(c)! >= 1)
  const history = Object.entries(m.history ?? {}).map(([day, record]) => ({
    day: Number(day),
    record,
    first: votes.find((v) => v.day === Number(day)),
  }))
  const mediumByTarget = new Map(
    reports.filter((c) => c.role === 'medium').map((c) => [c.result!.playerId, c]),
  )
  return {
    mediumByTarget,
    m,
    chat,
    alive,
    majority,
    votes,
    latestByTarget,
    ownBySpeaker,
    exposedBy,
    missed,
    trust,
    personal,
    reliable,
    history,
  }
}
type Context = ReturnType<typeof prepare>
type Add = (weight: number, reason: string, visible?: boolean) => void
type Rule = (context: Context, player: Participant, add: Add, items: Evidence[]) => void

const claim: Rule = (
  { m, ownBySpeaker, exposedBy, trust: publicTrust, personal: privateTrust },
  { id },
  add,
  items,
) => {
  const own = ownBySpeaker.get(id)
  if (!own) return
  const trust = publicTrust.get(own)!
  const personal = privateTrust.get(own)!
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
  if (exposedBy.has(id)) add(2.5 - total(items), '仲間を見つけた', false)
  else if (!personal && trust) add(2 - total(items), '自分の知っていることと合わない', false)
}
const readings: Rule = ({ latestByTarget, trust, personal }, { id }, add) => {
  const latest = latestByTarget.get(id)
  if (!latest) return
  const cap = (n: number) => Math.max(-2.8, Math.min(2.8, n))
  let seen = 0
  let believed = 0
  for (const c of latest.values()) {
    const wolf = c.result!.isWolf
    const weight = wolf ? 1.9 : -1.2
    const next = seen + trust.get(c)! * weight
    add(cap(next) - cap(seen), names[c.role] + (wolf ? 'に人狼と言われた' : 'に人狼じゃないと言われた'))
    seen = next
    believed += personal.get(c)! * weight
  }
  add(cap(believed) - cap(seen), '自分だけが知る結果で見直した', false)
}
function exileReading(medium: PublicClaim | undefined, trust: Context['trust'], add: Add) {
  if (medium)
    add(
      (medium.result!.isWolf ? -0.55 : 0.22) * trust.get(medium)!,
      medium.result!.isWolf ? '霊媒師が人狼と言った人に投票した' : '霊媒師が白と言った人に投票した',
    )
}
const ballots: Rule = ({ m, votes, mediumByTarget, trust }, { id }, add) => {
  const v = m.view
  for (const vote of votes) {
    if (vote.day >= v.day) continue
    const to = vote.votes.find((t) => t.from === id && !t.random)?.to
    if (!to) continue
    const when = vote.day === v.day - 1 ? 'きのう' : vote.day + '日目'
    if (to === v.you.id) add(0.8, when + 'の投票が気になる')
    if (m.departures.some((d) => d.night && d.id === to && d.day >= vote.day))
      add(0.18, '夜にいなくなった人に投票した')
    if (vote.exiled === to) exileReading(mediumByTarget.get(to), trust, add)
  }
}
function misplacedTrust(reliable: PublicClaim[], record: DayRecord, id: string) {
  return reliable.some((c) => {
    const line = record.trusted[id]?.[c.result!.playerId]
    return line !== undefined && (c.line ?? 0) > line
  })
}
const consistency: Rule = ({ m, history, missed, reliable }, { id }, add) => {
  // Bound the combined effect over the entire game, including runoffs.
  let remaining = 0.6
  function small(weight: number, reason: string) {
    const used = Math.min(remaining, weight)
    add(used, reason)
    remaining -= used
  }
  if (missed.has(id)) small(0.15, '質問に答えていない')

  for (const { day, record, first } of history) {
    const said = record.said[id]
    const ballot = first?.votes.find((t) => t.from === id && !t.random)
    if (said && ballot && ballot.to !== said) small(0.35, '言ったことと投票がちがう')
    if (record.missed.includes(id) && !(day === m.view.day && missed.has(id)))
      small(0.15, '質問に答えていない')

    if (misplacedTrust(reliable, record, id)) small(0.15, '信じた人が人狼と言われた')
  }
}
const discussionClues: Rule = ({ chat, majority }, { id }, add) => {
  const voices = [...(chat.opinions.get(id)?.values() ?? [])]
  const bias = Math.max(-0.6, Math.min(0.6, voices.reduce((a, b) => a + b, 0) * 0.35))
  add(bias, bias > 0 ? '話し合いで疑われている' : '信じる人がいる')
  if (majority && !chat.spoken.has(id)) add(0.06, '今日はまだ話していない')
}
const corroboration: Rule = ({ m }, { name }, add, items) => {
  if (publicReason(items)) {
    const doubters = new Set(
      m.turns
        ?.filter(
          (t) => t.from !== m.view.you.id && t.name === name && (t.kind === 'doubt' || t.kind === 'conclude'),
        )
        .map((t) => t.from),
    )
    add(Math.min(2, doubters.size) * 0.04, 'ほかにも疑う人がいる')
  }
}
const privateKnowledge: Rule = ({ m }, { id }, add, items) => {
  if (m.hint === id) add(1, '返事からの予想', false)
  const result = m.results.find((r) => r.id === id)
  if (result) add((result.wolf ? 10 : -10) - total(items), '自分の調べた結果', false)
  if (m.view.you.role === 'werewolf' && known(m, id)) add(-20 - total(items), '人狼の仲間', false)
}
const rules = [claim, readings, ballots, consistency, discussionClues, corroboration, privateKnowledge]

// Keep the public weights identical for every role. Private knowledge can
// change the total but never remove or reorder the public explanations.
export function evidence(m: Mind, chat = discussion(m)) {
  const context = prepare(m, chat)
  const facts = new Map<string, Evidence[]>()
  for (const player of context.alive) {
    const items: Evidence[] = []
    function add(weight: number, reason: string, visible = true) {
      if (weight) items.push({ weight, reason, public: visible })
    }

    for (const rule of rules) rule(context, player, add, items)
    facts.set(player.id, items)
  }
  return facts
}
export function suspicion(m: Mind, id: string) {
  return total(evidence(m).get(id))
}
export type Facts = ReturnType<typeof evidence>
export function scores(facts: Facts) {
  return Object.fromEntries([...facts].map(([id, items]) => [id, total(items.filter((e) => e.public))]))
}
