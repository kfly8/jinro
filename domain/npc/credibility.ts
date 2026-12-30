import { judgement } from './traits'
import type { Mind } from './mind'
import type { PublicClaim } from '../game'
export function known(m: Mind, id: string) {
  const { you, players } = m.view
  if (you.role === 'werewolf') return players.find((p) => p.id === id)?.role === 'werewolf'
  if (you.id === id) return false
  return m.results.find((r) => r.id === id)?.wolf
}
export function exposesPack(m: Mind, c: PublicClaim) {
  return m.view.you.role === 'werewolf' && c.result?.isWolf && known(m, c.result.playerId)
}
export function mediumConflict(m: Mind, seer: string) {
  const reports = m.claims.filter((c) => c.from === seer && c.role === 'seer' && c.result)
  if (!reports.length) return 0
  const votes = m.votes?.length ? m.votes : m.view.lastVote ? [m.view.lastVote] : []
  let strongest = 0
  for (const medium of m.claims) {
    if (medium.role !== 'medium' || !medium.result) continue
    const { playerId, isWolf } = medium.result
    if (!votes.some((v) => v.exiled === playerId)) continue
    if (reports.some((c) => c.result!.playerId === playerId && c.result!.isWolf !== isWolf))
      strongest = Math.max(strongest, baseCredibility(m, medium, true))
  }
  return strongest
}
export function credibility(m: Mind, claim: PublicClaim, publicOnly = false) {
  const weight = baseCredibility(m, claim, publicOnly)
  const trust = claim.role === 'seer' && mediumConflict(m, claim.from) ? Math.min(weight, 0.5) : weight
  return claim.from === m.view.you.id ? trust : trust * judgement(m.traits).trust
}
function baseCredibility(m: Mind, claim: PublicClaim, publicOnly: boolean) {
  const { from, role } = claim
  const { you } = m.view
  if (!publicOnly && from === you.id) return 1
  if (!publicOnly && role === you.role && m.view.settings.roles[role] === 1) return 0
  if (contradicts(m, from, publicOnly)) return 0
  const rival = m.claims.some((c) => c.from !== from && c.role === role)
  const night = m.departures.some((d) => d.id === from && d.night)
  return (rival ? 0.5 : 1) * (night ? 1.5 : 1)
}

function contradicts(m: Mind, from: string, publicOnly: boolean) {
  const reports = new Map<string, boolean>()
  for (const c of m.claims) {
    if (c.from !== from || !c.result) continue
    const { playerId, isWolf } = c.result
    const truth = (publicOnly ? undefined : known(m, playerId)) ?? reports.get(playerId)
    if (truth !== undefined && truth !== isWolf) return true
    reports.set(playerId, isWolf)
  }
  return false
}
