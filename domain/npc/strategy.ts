import { rates } from './characters'
import { reasonOf } from './reasons'
import type { Choice } from '../game'
import type { Random } from '../random'
import { stance, suspects, type Mind, type Participant } from './mind'
import { credibility, exposesPack } from './credibility'
import { evidence, publicReason, scores, silence, total, type Facts } from './evidence'
export const gut = 'ただの勘'
export const undecided = 'まだ決め手がなくて迷った'

export function chooseHunch(m: Mind, random: Random, facts = evidence(m)) {
  return suspects(m)
    .map((p) => ({ id: p.id, score: total(facts.get(p.id)) + random() * 3 }))
    .sort((a, b) => b.score - a.score)[0]?.id
}

export function voteReason(m: Mind, facts: Facts, id: string) {
  const last = stance(m)
  if (
    last?.target === id &&
    (last.reasonKind ?? reasonOf(last.why)?.kind) === 'gut' &&
    scores(facts)[id] - (last.scores?.[id] ?? 0) < 0.1
  )
    return '勘で選んだ'
  if (m.claims.some((c) => c.from === m.view.you.id && c.result?.playerId === id && c.result.isWolf))
    return '占いで人狼と伝えたから'
  return publicReason(facts.get(id)) ?? (last && last.target !== id ? undecided : '勘で選んだ')
}

function changedMind(choices: Participant[], facts: Facts, last: NonNullable<ReturnType<typeof stance>>) {
  const current = scores(facts)
  return choices.some((p) => {
    const delta = current[p.id] - (last.scores?.[p.id] ?? current[p.id])
    return p.id === last.target ? delta < -0.1 : delta > 0.1
  })
}
export function keepsHunch(m: Mind, choices: Participant[], facts: Facts) {
  if (!m.hunch || !choices.some((p) => p.id === m.hunch && total(facts.get(p.id)) > -1)) return false

  const limit = m.character?.gutsy ? 1.35 : 0.43
  return choices.every((p) => {
    const value = total(facts.get(p.id))
    if (value >= 5) return false
    if (value <= 0 || !publicReason(facts.get(p.id))) return true
    const grounds = total(facts.get(p.id)?.filter((e) => e.public && e.reason !== silence))
    const defence = m.persuaded?.[p.id]
    return (grounds < limit && !!m.independent) || (!!defence && !defence.renewed && grounds < 1.35)
  })
}

function afterObjection(m: Mind, choices: Participant[], facts: Facts) {
  const last = stance(m)
  const objection = m.turns?.findLast((t) => t.from === m.view.you.id && t.kind === 'object')
  if (!objection || (last && last.line > objection.line)) return choices
  const other = choices.filter((p) => p.name !== objection.name || total(facts.get(p.id)) >= 5)
  return other.some((p) => p.role !== 'werewolf') ? other : choices
}

function reconsider(m: Mind, choices: Participant[], facts: Facts, random: Random) {
  if (!m.hunch || random() >= 0.8 || choices.some((p) => total(facts.get(p.id)) >= 5)) return choices
  const best = choices
    .filter((p) => publicReason(facts.get(p.id)))
    .sort((a, b) => total(facts.get(b.id)) - total(facts.get(a.id)))[0]
  return best && total(facts.get(best.id)) >= 0.2 ? best.id : choices
}

// Doubting an accuser back must not cost the vote against a wolf the speaker has found.
function knowsBetter(choices: Participant[], facts: Facts, target: string) {
  return total(facts.get(target)) < 5 && choices.some((p) => total(facts.get(p.id)) >= 5)
}
function vote(m: Mind, candidates: Participant[], facts: Facts, random: Random) {
  const choices = afterObjection(m, candidates, facts)
  const last = stance(m)
  const persuaded = !!last?.target && (m.persuaded?.[last.target]?.line ?? 0) > last.line
  if ((!last?.target || persuaded) && keepsHunch(m, choices, facts)) return m.hunch!
  if (
    !last?.target ||
    !choices.some((p) => p.id === last.target && p.role !== 'werewolf') ||
    persuaded ||
    knowsBetter(choices, facts, last.target) ||
    changedMind(choices, facts, last)
  )
    return reconsider(m, choices, facts, random)
  // Never turn from a known wolf, nor to somebody this NPC trusts.
  if (random() < 0.85 || total(facts.get(last.target)) >= 5) return last.target
  const alternatives = choices.filter(
    (p) => p.id !== last.target && p.role !== 'werewolf' && total(facts.get(p.id)) > -1,
  )

  return alternatives.length ? alternatives : choices
}
function protectionValue(m: Mind, p: Participant, attack: boolean, suspicion: number) {
  const claim = m.claims.findLast((c) => c.from === p.id)
  const priorities = { seer: 2, medium: 1, knight: attack && m.character ? rates.knightTarget : 0 }
  const value =
    claim && (claim.role === 'seer' || claim.role === 'medium' || claim.role === 'knight')
      ? credibility(m, claim) * priorities[claim.role]
      : 0
  if (attack && m.claims.some((c) => c.from === p.id && exposesPack(m, c))) return value + 2
  return value - 0.7 * suspicion
}
function score(m: Mind, a: Choice, p: Participant, value: number) {
  if (a.type === 'vote') return m.view.you.role === 'werewolf' && p.role === 'werewolf' ? -20 : value
  if (a.ability === 'divine' && m.results.some((r) => r.id === p.id)) return -20
  if (a.ability === 'attack' || a.ability === 'guard')
    return protectionValue(m, p, a.ability === 'attack', value)
  return value
}
export function decide(m: Mind, random: Random, knownFacts?: ReturnType<typeof evidence>) {
  const v = m.view
  const a = v.prompts.find((p): p is Choice => 'candidates' in p)
  if (!a) return null
  const facts = knownFacts ?? evidence(m)

  const candidates = v.players.filter((p) => a.candidates.includes(p.id))
  const choices = a.type === 'vote' ? vote(m, candidates, facts, random) : candidates
  if (typeof choices === 'string') return choices
  return (
    choices
      .map((p) => ({ id: p.id, score: score(m, a, p, total(facts.get(p.id))) + random() * 3 }))
      .sort((a, b) => b.score - a.score)[0]?.id ?? null
  )
}
