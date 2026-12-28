import type { Choice } from '../game'
import type { Random } from '../random'
import { stance, suspects, type Mind, type Participant } from './mind'
import { credibility, exposesPack } from './credibility'
import { evidence, publicReason, scores, total, type Facts } from './evidence'
export const gut = 'ただの勘'
export const undecided = 'まだ決め手がなくて迷った'

export function chooseHunch(m: Mind, random: Random, facts = evidence(m)) {
  return suspects(m)
    .map((p) => ({ id: p.id, score: total(facts.get(p.id)) + random() * 3 }))
    .sort((a, b) => b.score - a.score)[0]?.id
}

export function voteReason(m: Mind, facts: Facts, id: string) {
  const last = stance(m)
  if (last?.target === id && last.why === gut && scores(facts)[id] - (last.scores?.[id] ?? 0) < 0.1)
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
function vote(m: Mind, choices: Participant[], facts: Facts, random: Random) {
  const last = stance(m)
  if (
    !last &&
    m.hunch &&
    choices.some((p) => p.id === m.hunch) &&
    !choices.some((p) => total(facts.get(p.id)) > 0 && publicReason(facts.get(p.id)))
  )
    return m.hunch

  if (
    !last?.target ||
    !choices.some((p) => p.id === last.target && p.role !== 'werewolf') ||
    changedMind(choices, facts, last)
  )
    return choices
  // Never turn from a known wolf, nor to somebody this NPC trusts.
  if (random() < 0.85 || total(facts.get(last.target)) >= 5) return last.target
  const alternatives = choices.filter(
    (p) => p.id !== last.target && p.role !== 'werewolf' && total(facts.get(p.id)) > -1,
  )

  return alternatives.length ? alternatives : choices
}
function protectionValue(m: Mind, p: Participant, attack: boolean, suspicion: number) {
  const claim = m.claims.findLast((c) => c.from === p.id)
  const value = claim
    ? credibility(m, claim) * (claim.role === 'seer' ? 2 : claim.role === 'medium' ? 1 : 0)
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
