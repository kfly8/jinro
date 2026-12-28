import type { RoomView } from '../../shared/protocol'
import { pick, type Player, type Random, type PublicClaim, type State } from '../../engine/state'

export type Mind = {
  view: RoomView
  results: Player['results']
  claims: PublicClaim[]
  departures: { id: string; day: number; night: boolean }[]
  hint?: string
  // Who has just called this NPC a wolf, until it answers.
  accuser?: string
}
export type Intent =
  | { kind: 'hello' | 'greet' | 'defend' }
  | { kind: 'doubt' | 'support' | 'answer'; name: string }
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
export function credibility(m: Mind, claim: PublicClaim) {
  const { from, role } = claim
  const { you } = m.view
  if (from === you.id) return 1
  if (role === you.role && role !== 'villager' && role !== 'werewolf') return 0
  const reports = new Map<string, boolean>()
  for (const c of m.claims) {
    if (c.from !== from || !c.result) continue
    const { playerId, isWolf } = c.result
    const truth = known(m, playerId) ?? reports.get(playerId)
    if (truth !== undefined && truth !== isWolf) return 0
    reports.set(playerId, isWolf)
  }
  const rival = m.claims.some((c) => c.from !== from && c.role === role)
  const night = m.departures.some((d) => d.id === from && d.night)
  return (rival ? 0.5 : 1) * (night ? 1.5 : 1)
}
function chatBias(m: Mind, id: string) {
  const v = m.view
  const target = v.players.find((p) => p.id === id)
  if (!target?.alive) return 0
  const opinions = new Map<string, number>()
  for (const e of v.log) {
    if (
      e.day !== v.day ||
      e.phase !== 'day' ||
      e.channel !== 'public' ||
      e.kind !== 'chat' ||
      !e.from ||
      !v.players.some((p) => p.id === e.from && !p.isNpc)
    )
      continue
    if (!e.text.startsWith(target.name)) continue
    const tail = e.text.slice(target.name.length).replace(/\s/g, '')
    if (/^(?:さん)?(?:が|は)(?:あやしい|怪しい)(?:よ|な|と思う)?[！!。]*$/.test(tail)) opinions.set(e.from, 1)
    if (/^(?:さん)?を(?:信じる|しんじる)(?:よ)?[！!。]*$/.test(tail)) opinions.set(e.from, -1)
  }
  return Math.max(-0.6, Math.min(0.6, [...opinions.values()].reduce((a, b) => a + b, 0) * 0.35))
}
export function suspicion(m: Mind, id: string) {
  const result = m.results.find((r) => r.id === id)
  if (result) return result.wolf ? 10 : -10
  const { view: v } = m
  let n = (m.hint === id ? 1 : 0) + chatBias(m, id)
  if (v.lastVote?.votes.some((vote) => vote.from === id && vote.to === v.you.id)) n += 0.8
  const own = m.claims.findLast((c) => c.from === id)
  if (own) {
    const trust = credibility(m, own)
    if (m.claims.some((c) => c.from === id && exposesPack(m, c))) n += 2.5
    else if (!trust) n += 2
    else if (own.role === 'seer' || own.role === 'medium') n -= 0.45 * trust
  }
  const bySpeaker = new Map<string, number>()
  for (const c of m.claims) {
    if (c.result?.playerId !== id) continue
    bySpeaker.set(c.from, credibility(m, c) * (c.result.isWolf ? 1.9 : -1.2))
  }
  return (
    n +
    Math.max(
      -2.8,
      Math.min(
        2.8,
        [...bySpeaker.values()].reduce((a, b) => a + b, 0),
      ),
    )
  )
}
export function decide(m: Mind, random: Random) {
  const v = m.view
  const a = v.prompts.find((p) => p.type === 'target' || p.type === 'vote')
  if (!a) return null
  const choices = v.players.filter((p) => a.candidates.includes(p.id))
  const score = (p: (typeof choices)[number]) => {
    if (a.type === 'vote') {
      if (v.you.role === 'werewolf' && p.role === 'werewolf') return -20
      return suspicion(m, p.id)
    }
    if (a.ability === 'divine') return m.results.some((r) => r.id === p.id) ? -20 : suspicion(m, p.id)
    if (a.ability === 'attack' || a.ability === 'guard') {
      const claim = m.claims.findLast((c) => c.from === p.id)
      const value = claim
        ? credibility(m, claim) * (claim.role === 'seer' ? 2 : claim.role === 'medium' ? 1 : 0)
        : 0
      if (a.ability === 'attack' && m.claims.some((c) => c.from === p.id && exposesPack(m, c)))
        return value + 2
      return value - 0.7 * suspicion(m, p.id)
    }
    return suspicion(m, p.id)
  }
  return (
    choices.map((p) => ({ id: p.id, score: score(p) + random() * 3 })).sort((a, b) => b.score - a.score)[0]
      ?.id ?? null
  )
}
export function latestMention({ view: v }: Mind) {
  const self = v.players.find((p) => p.id === v.you.id)!
  return v.log.findLast(
    (e) =>
      e.channel === 'public' &&
      e.day === v.day &&
      e.kind === 'chat' &&
      e.from !== self.id &&
      e.text.includes(self.name),
  )
}

// Needs the full state: a projected log is renumbered per viewer, so its ids do not match `line`.
export function freshAccuser(s: Pick<State, 'day' | 'log' | 'claims'>, id: string) {
  const latest = s.claims.findLast((c) => c.day === s.day && c.result?.playerId === id && c.result.isWolf)
  if (!latest) return
  const lastLine = s.log.findLast((e) => e.day === s.day && e.from === id && e.channel === 'public')
  if (!lastLine || (latest.line ?? 0) > lastLine.id) return latest.from
}

function owesResult(day: number, claims: PublicClaim[], p: Pick<Player, 'id' | 'role' | 'results'>) {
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
  const accusations = m.claims.filter((c) => c.result?.playerId === self.id && c.result.isWolf)
  const accusedBy = new Set(accusations.map((c) => c.from))
  const last = m.results.at(-1)
  const due = owesResult(v.day, m.claims, { id: self.id, role, results: m.results })
  if (m.accuser && !(second && due) && random() < 0.85) {
    const speaker = v.players.find((p) => p.id === m.accuser && p.alive)
    return speaker && random() < 0.5 ? { kind: 'doubt', name: speaker.name } : { kind: 'defend' }
  }
  if (due && last && (role === 'medium' || role === 'seer')) {
    const result = !self.claim && role === 'seer' ? (m.results.find((r) => r.wolf) ?? last) : last
    return { kind: 'claim', role, name: v.players.find((p) => p.id === result.id)!.name, wolf: result.wolf }
  }
  const others = suspects(m)
  if (!others.length) return { kind: 'greet' }
  const accuser = others.find((p) => m.claims.some((c) => c.from === p.id && exposesPack(m, c)))
  if (accuser && !second) return { kind: 'doubt', name: accuser.name }
  // An accused seer reports after defending itself, so an accused bluffer must be able to as well.
  const mayBluff =
    !second ||
    (accusations.some((c) => c.day === v.day) && !m.claims.some((c) => c.day === v.day && c.from === self.id))
  if (mayBluff && (role === 'werewolf' || role === 'madman') && (self.claim === 'seer' || random() < 0.22)) {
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
  const mention = latestMention(m)
  const asker = others.find((p) => p.id === mention?.from)
  if (asker) return random() < 0.5 ? { kind: 'defend' } : { kind: 'answer', name: asker.name }
  const ranked = others
    .map((p) => ({ p, value: suspicion(m, p.id) + random() }))
    .sort((a, b) => b.value - a.value)
  const ally = ranked.findLast(({ p }) => !accusedBy.has(p.id))
  if (ally && m.claims.length && ranked[0].value < 1 && ally.value <= -1 && random() < 0.65)
    return { kind: 'support', name: ally.p.name }
  if (!second && v.day === 1 && ranked[0].value < 1 && random() < 0.5) return { kind: 'greet' }
  if (ally && ranked[0].value < 1.5 && random() < 0.35 && ally.value < 1)
    return { kind: 'support', name: ally.p.name }
  return { kind: 'doubt', name: ranked[0].p.name }
}
