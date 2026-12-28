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
export function credibility(m: Mind, claim: PublicClaim, publicOnly = false) {
  const { from, role } = claim
  const { you } = m.view
  if (!publicOnly && from === you.id) return 1
  if (!publicOnly && role === you.role && role !== 'villager' && role !== 'werewolf') return 0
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
