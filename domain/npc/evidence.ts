import { credibility, exposesPack, known, mediumConflict } from './credibility'
import { discussion, late, unanswered } from './conversation'
import type { Mind, Participant, DayRecord } from './mind'
import type { PublicClaim } from '../game'
import { personas } from './personas'
import { fact, named, type Fact, type ReasonKind } from './reasons'
import { names } from '../roles'
export const silence = fact('silence').reason
export type Evidence = { weight: number; reason: string; kind?: ReasonKind; public: boolean }
export function total(items: Evidence[] = []) {
  return items.reduce((sum, item) => sum + item.weight, 0)
}
export function publicReason(items: Evidence[] = []) {
  return items.filter((e) => e.public && e.weight > 0).sort((a, b) => b.weight - a.weight)[0]?.reason
}

function tastes(m: Mind) {
  const [ballots, claims, talk] = personas[m.view.players.find((p) => p.id === m.view.you.id)!.avatar].taste
  const weigh = m.character?.weigh
  return [ballots * (weigh?.ballots ?? 1), claims, talk * (weigh?.talk ?? 1)]
}
// Whom a follower goes along with: a believed claimant, then a person, then whoever spoke first. Only
// public facts choose, so that the choice tells nothing about the follower's own role.
function leader(m: Mind, chat: ReturnType<typeof discussion>) {
  const people = [...chat.opinions].flatMap(([target, voices]) =>
    [...voices].flatMap(([from, o]) => (o.value > 0 ? [{ from, target, line: o.line, rank: 1 }] : [])),
  )
  // The latest doubt of each AI player replaces its earlier ones, and speaking up for the target ends it.
  const others = new Map<string, (typeof people)[number]>()
  for (const { from, target, line, human, kind, name } of m.turns ?? []) {
    const defended = m.view.players.find((p) => p.name === name)?.id
    if (kind === 'object' && others.get(from)?.target === defended) others.delete(from)
    if (target && !human && chat.lines.some((e) => e.id === line))
      others.set(from, { from, target, line, rank: 0 })
  }
  const believed = (id: string) =>
    m.claims.some((c) => c.from === id && c.role !== 'villager' && credibility(m, c, true) >= 1)
  return [...people, ...others.values()]
    .filter((x) => x.from !== m.view.you.id && x.target !== m.view.you.id)
    .filter((x) => chat.players.some((p) => p.id === x.from))
    .map((x) => ({ ...x, rank: believed(x.from) ? 2 : x.rank }))
    .sort((a, b) => b.rank - a.rank || a.line - b.line)[0]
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
    taste: tastes(m),
    slips: m.character?.weigh?.slips ?? 1,
    leader: m.character?.follows ? leader(m, chat) : undefined,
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
type Add = (weight: number, reason: Fact | string) => void
type Rule = (context: Context, player: Participant, add: Add, items: Evidence[]) => void

const claim: Rule = (
  { m, taste, ownBySpeaker, exposedBy, trust: publicTrust, personal: privateTrust },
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
  // Claiming another role later does not take a false reading back.
  add(0.9 * mediumConflict(m, id), fact('mediumConflict'))
  if (!trust) add(2, fact('conflict'))
  else if (reader) {
    if (rival) add(0.25 * taste[1], fact('rivals', names[own.role]))
    if (m.character?.wary) add(0.6, fact('claimed', names[own.role]))
    add(((rival ? 0 : 0.05) - 0.5 * trust) * taste[1], fact('declared', names[own.role]))
  }
  if (exposedBy.has(id)) add(2.5 - total(items), '仲間を見つけた')
  else if (!personal && trust) add(2 - total(items), '自分の知っていることと合わない')
}
function readingReason(m: Mind, c: PublicClaim, wolf: boolean) {
  if (c.role === 'medium') return fact(wolf ? 'mediumWolf' : 'mediumClear')
  return named(m, c.from, wolf ? 'namedWolf' : 'namedClear', fact(wolf ? 'seerWolf' : 'seerClear'))
}
const readings: Rule = ({ m, taste, latestByTarget, trust, personal }, { id }, add) => {
  const latest = latestByTarget.get(id)
  if (!latest) return
  const cap = (n: number) => Math.max(-2.8, Math.min(2.8, n))
  let seen = 0
  let believed = 0
  for (const c of latest.values()) {
    const wolf = c.result!.isWolf
    const older = (c.line ?? 0) < (m.persuaded?.[id]?.raw ?? 0)
    const weight = (wolf ? 1.9 * (older ? 0.6 : 1) : -1.2) * taste[1]
    const next = seen + trust.get(c)! * weight
    add(cap(next) - cap(seen), readingReason(m, c, wolf))
    seen = next
    believed += personal.get(c)! * weight
  }
  add(cap(believed) - cap(seen), '自分だけが知る結果で見直した')
}
function exileReading(
  m: Mind,
  medium: PublicClaim | undefined,
  trust: Context['trust'],
  add: ReturnType<typeof ballotWeight>,
) {
  if (!medium) return
  const { isWolf, playerId } = medium.result!
  add(
    (isWolf ? -0.55 : 0.22) * trust.get(medium)!,
    named(
      m,
      playerId,
      isWolf ? 'namedExileWolf' : 'namedExileClear',
      fact(isWolf ? 'exileWolf' : 'exileClear'),
    ),
    medium.line,
  )
}
function ballotWeight(push: Add, factor: number, cutoff: number) {
  return (weight: number, reason: Fact, line = 0) =>
    push(weight * factor * (weight > 0 && line < cutoff ? 1 / 3 : 1), reason)
}
const ballots: Rule = ({ m, taste, votes, mediumByTarget, trust }, { id }, push) => {
  const cutoff = m.persuaded?.[id]?.raw ?? 0
  const add = ballotWeight(push, taste[0], cutoff)
  const v = m.view
  for (const vote of votes) {
    if (vote.day >= v.day) continue
    const to = vote.votes.find((t) => t.from === id && !t.random)?.to
    if (!to) continue
    if (to === v.you.id) add(0.8, fact('votedMe', vote.day === v.day - 1 ? 'きのう' : vote.day + '日目に'))
    if (m.departures.some((d) => d.night && d.id === to && d.day >= vote.day))
      add(0.18, named(m, to, 'namedNight', fact('night')))
    if (vote.exiled === to) {
      const medium = mediumByTarget.get(to)
      exileReading(m, medium, trust, add)
    }
  }
}
function misplacedTrust(reliable: PublicClaim[], record: DayRecord, id: string) {
  return reliable.findLast((c) => {
    const line = record.trusted[id]?.[c.result!.playerId]
    return line !== undefined && (c.line ?? 0) > line
  })
}
const consistency: Rule = ({ m, history, missed, reliable, slips }, { id }, add) => {
  // Bound the combined effect over the entire game, including runoffs.
  const defence = m.persuaded?.[id]
  const alreadyMissed = !!defence?.missed
  let remaining = 0.6 * slips
  function small(weight: number, reason: Fact, older: boolean) {
    const used = Math.min(remaining, weight * slips)
    add(older ? used / 3 : used, reason)
    remaining -= used
  }
  if (missed.has(id)) small(0.15, fact('unanswered'), alreadyMissed)

  for (const { day, record, first } of history) {
    const oldDay = day < m.view.day && !!defence
    const said = record.said[id]
    const ballot = first?.votes.find((t) => t.from === id && !t.random)
    if (said && ballot && ballot.to !== said)
      small(0.35, named(m, ballot.to, 'namedMismatch', fact('mismatch')), oldDay)
    if (record.missed.includes(id) && !(day === m.view.day && missed.has(id)))
      small(0.15, fact('unanswered'), oldDay || alreadyMissed)

    const report = misplacedTrust(reliable, record, id)
    if (report)
      small(
        0.15,
        named(m, report.result!.playerId, 'namedTrustWolf', fact('trustWolf')),
        (report.line ?? 0) < (m.persuaded?.[id]?.raw ?? 0),
      )
  }
}
const discussionClues: Rule = ({ m, taste, chat, majority }, { id }, add) => {
  const voices = [...(chat.opinions.get(id)?.values() ?? [])]
  const bias = Math.max(
    -0.6,
    Math.min(
      0.6,
      voices.reduce(
        (a, b) => a + (b.value > 0 && b.line < (m.persuaded?.[id]?.line ?? 0) ? 1 / 3 : b.value),
        0,
      ) * 0.35,
    ),
  )
  const from = [...(chat.opinions.get(id) ?? [])].find(([, o]) => o.value > 0)?.[0]
  // Going against the talk protects its target but gives nobody a reason to be doubted for being trusted.
  if (bias > 0 || taste[2] > 0)
    add(bias * taste[2], bias > 0 ? named(m, from, 'doubter', fact('discussion')) : fact('trust'))
  if (majority && !chat.spoken.has(id)) add(0.06, fact('silence'))
}
const following: Rule = ({ m, leader }, { id }, add) => {
  if (leader?.target !== id) return
  const weight = leader.line < (m.persuaded?.[id]?.line ?? 0) ? 0.4 : 1.2
  add(weight, named(m, leader.from, 'doubter', fact('discussion')))
  if (m.view.you.role !== 'werewolf' && known(m, leader.from)) add(-weight, '人狼と知っている人の意見')
}

const corroboration: Rule = ({ m, leader }, { id, name }, add, items) => {
  if (publicReason(items)) {
    const doubters = new Map(
      m.turns
        ?.filter(
          (t) =>
            t.from !== m.view.you.id &&
            !(leader?.target === id && leader.from === t.from) &&
            t.name === name &&
            (t.kind === 'doubt' || t.kind === 'conclude'),
        )
        .map((t) => [t.from, t.line]),
    )
    add(
      [...doubters.values()]
        .sort((a, b) => b - a)
        .slice(0, 2)
        .reduce((sum, line) => sum + (line < (m.persuaded?.[id]?.line ?? 0) ? 0.04 / 3 : 0.04), 0),
      fact('others'),
    )
  }
}
const privateKnowledge: Rule = ({ m }, { id }, add, items) => {
  if (m.hint === id) add(1, '返事からの予想')
  const result = m.results.find((r) => r.id === id)
  if (result) add((result.wolf ? 10 : -10) - total(items), '自分の調べた結果')
  if (m.view.you.role === 'werewolf' && known(m, id)) add(-20 - total(items), '人狼の仲間')
}
const rules = [
  claim,
  readings,
  ballots,
  consistency,
  discussionClues,
  following,
  corroboration,
  privateKnowledge,
]

// Keep the public weights identical for every role. Private knowledge can
// change the total but never remove or reorder the public explanations.
export function evidence(m: Mind, chat = discussion(m)) {
  const context = prepare(m, chat)
  const facts = new Map<string, Evidence[]>()
  for (const player of context.alive) {
    const items: Evidence[] = []
    // Only structured public facts can become a spoken reason.
    function add(weight: number, clue: Fact | string) {
      if (!weight) return
      items.push(
        typeof clue === 'string'
          ? { weight, public: false, reason: clue }
          : { weight, public: true, ...clue },
      )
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
