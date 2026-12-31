import { shuffle, type Random } from '../random'
import type { RoleCounts, RoleId } from '../game'

export type Traits = {
  outgoing: boolean
  bold: boolean
  wary: boolean
  playful: boolean
}

export const rates = {
  // `volunteer`: a real knight or hunter coming forward unasked, each day.
  // `opening`: a harmless first-day result, or every such result would come from a liar.
  outgoing: { counter: 0.72, opening: 0.45, clear: 0.75, wolf: 1, volunteer: 0.15 },
  cautious: { counter: 0.13, opening: 0.1, clear: 0.15, wolf: 1, volunteer: 0.02 },
  // A liar answers a rival: with the role already planned, or on the spot.
  rival: { planned: 0.85, bold: { werewolf: 0.22, madman: 0.4 }, honest: { werewolf: 0.04, madman: 0.15 } },
  bold: { werewolf: 0.22, madman: 0.72, villager: 0.11 },
  honest: { werewolf: 0.04, madman: 0.28, villager: 0 },
  disguise: { seer: 80, medium: 20, knight: 18, hunter: 18 },
  falseWolf: 0.2,
  knightTarget: 0.1,
  wary: { trust: 0.75, defence: -0.15 },
  trusting: { trust: 1.25, defence: 0.15 },
  hunch: { playful: 0.5, logical: 0.1, legacy: 0.45 },
  fellow: 0.25,
  legacy: { falseWolf: 0.32, counter: 0.8, madman: 0.3, werewolf: 0.15, bluff: 0.22 },
}

// Deals pairs from a deck of all four, so a pair comes back only after the other three are out. Each
// player's own chance stays even, but a table of three can no longer be all of one kind.
function dealPairs(count: number, random: Random) {
  const pairs: [boolean, boolean][] = []
  while (pairs.length < count)
    pairs.push(
      ...shuffle<[boolean, boolean]>(
        [
          [true, true],
          [true, false],
          [false, true],
          [false, false],
        ],
        random,
      ),
    )
  return pairs.slice(0, count)
}

export function dealTraits(count: number, random: Random): Traits[] {
  const claims = dealPairs(count, random)
  const minds = dealPairs(count, random)
  return claims.map(([outgoing, bold], i) => ({ outgoing, bold, wary: minds[i][0], playful: minds[i][1] }))
}

export function manner(t: Traits, reveal = false) {
  const words = [t.outgoing ? '目立ちたがり' : '様子見', t.bold ? 'ほら吹き' : '正直']
  if (!reveal) words.push(t.wary ? '疑い深い' : '信じやすい', t.playful ? 'ノリがいい' : '理屈派')
  return words.join(reveal ? ' × ' : '・')
}

export function readiness(t: Traits) {
  return t.outgoing ? rates.outgoing : rates.cautious
}
export function judgement(t?: Traits) {
  if (!t) return { trust: 1, defence: 0 }
  return t.wary ? rates.wary : rates.trusting
}
export function hunchChance(t?: Traits) {
  if (!t) return rates.hunch.legacy
  return t.playful ? rates.hunch.playful : rates.hunch.logical
}

export type Disguise = keyof typeof rates.disguise
export const isDisguise = (role: RoleId): role is Disguise => role in rates.disguise
export function disguise(
  t: Traits,
  role: RoleId | null,
  roles: RoleCounts,
  random: Random,
): Disguise | undefined {
  if (role !== 'werewolf' && role !== 'madman' && role !== 'villager') return
  if (random() >= (t.bold ? rates.bold : rates.honest)[role]) return
  if (role === 'villager') return roles.knight ? 'knight' : undefined
  const options = (Object.keys(rates.disguise) as Disguise[]).filter((r) => roles[r])
  let draw = random() * options.reduce((sum, r) => sum + rates.disguise[r], 0)
  for (const r of options) {
    draw -= rates.disguise[r]
    if (draw < 0) return r
  }
}
