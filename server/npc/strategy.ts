import type { RoomView } from '../../shared/protocol'
import { pick, type Player, type Random } from '../../engine/state'

export type Mind = {
  view: RoomView
  results: Player['results']
  hint?: string
}
export type Intent =
  | { kind: 'greet' | 'defend' }
  | { kind: 'doubt' | 'support' | 'answer'; name: string }
  | { kind: 'claim'; name: string; role: 'seer' | 'medium'; wolf: boolean }

export function suspects({ view }: Mind) {
  return view.players.filter(
    (p) => p.alive && p.id !== view.you.id && !(view.you.role === 'werewolf' && p.role === 'werewolf'),
  )
}
export function suspicion(m: Mind, id: string) {
  const result = m.results.find((r) => r.id === id)
  if (result) return result.wolf ? 10 : -10
  const { view: v } = m
  const q = v.players.find((p) => p.id === id)
  let n = m.hint === id ? 1 : 0
  if (v.lastVote?.votes.some((vote) => vote.from === id && vote.to === v.you.id)) n += 0.8
  if (q?.claim && q.claim === v.you.role) n += 1.5
  if (q?.claim === 'seer' && v.you.role !== 'werewolf') n -= 0.4
  return n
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
    if (a.ability === 'attack' || a.ability === 'guard')
      return p.claim === 'seer' ? 2 : p.claim === 'medium' ? 1 : 0
    return suspicion(m, p.id)
  }
  return (
    choices.map((p) => ({ id: p.id, score: score(p) + random() * 3 })).sort((a, b) => b.score - a.score)[0]
      ?.id ?? null
  )
}
export function intent(m: Mind, random: Random, second: boolean): Intent {
  const v = m.view
  const self = v.players.find((p) => p.id === v.you.id)!
  const role = self.role
  const last = m.results.at(-1)
  if (!second && last && (role === 'medium' || (role === 'seer' && (v.day >= 2 || last.wolf)))) {
    const result = !self.claim && role === 'seer' ? (m.results.find((r) => r.wolf) ?? last) : last
    return { kind: 'claim', role, name: v.players.find((p) => p.id === result.id)!.name, wolf: result.wolf }
  }
  const others = suspects(m)
  if (!others.length) return { kind: 'greet' }
  if (!second && (role === 'werewolf' || role === 'madman') && (self.claim === 'seer' || random() < 0.22))
    return { kind: 'claim', role: 'seer', name: pick(others, random).name, wolf: random() < 0.32 }
  const mention = v.log.findLast(
    (e) => e.channel === 'public' && e.day === v.day && e.kind === 'chat' && e.text.includes(self.name),
  )
  const asker = others.find((p) => p.id === mention?.from)
  if (asker) return random() < 0.5 ? { kind: 'defend' } : { kind: 'answer', name: asker.name }
  if (!second && v.day === 1 && random() < 0.5) return { kind: 'greet' }
  const ranked = others
    .map((p) => ({ p, value: suspicion(m, p.id) + random() }))
    .sort((a, b) => b.value - a.value)
  if (random() < 0.35 && ranked.at(-1)!.value < 1) return { kind: 'support', name: ranked.at(-1)!.p.name }
  return { kind: 'doubt', name: ranked[0].p.name }
}
