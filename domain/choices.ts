import { living, type Game, type GamePlayer, type Choice, type RoleId } from './game'

const abilities: Partial<Record<RoleId, 'attack' | 'divine' | 'guard'>> = {
  werewolf: 'attack',
  seer: 'divine',
  knight: 'guard',
}

function nightChoice(s: Game, p: GamePlayer, others: GamePlayer[]): Choice | undefined {
  if (!p.role || (!s.day && !(p.role === 'seer' && s.settings.firstNightSeer))) return
  const ability = abilities[p.role]
  if (!ability) return
  const candidates = others
    .filter((q) => ability !== 'attack' || q.role !== 'werewolf')
    .filter((q) => ability !== 'guard' || q.id !== p.guard)
    .map((q) => q.id)
  if (candidates.length) return { type: 'target', ability, candidates, chosen: p.choice }
}

export function choice(s: Game, p: GamePlayer): Choice | undefined {
  const others = living(s).filter((q) => q !== p)
  const chosen = p.choice
  if (s.phase === 'hunter' && s.hunter === p.id && others.length)
    return { type: 'target', ability: 'shoot', candidates: others.map((q) => q.id), chosen }
  if (!p.alive) return
  if (s.phase === 'night') return nightChoice(s, p, others)
  if (s.phase === 'vote' || s.phase === 'runoff') {
    const candidates = others.filter((q) => s.phase === 'vote' || s.round.includes(q.id)).map((q) => q.id)
    return { type: 'vote', chosen, candidates }
  }
}
