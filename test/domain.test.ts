import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { ROLE_IDS, type Game, type RoleCounts, type RoleId } from '../domain/game'
import { night } from '../domain/night'
import { vote } from '../domain/vote'
import { winner } from '../domain/winner'

function game(roles: RoleId[]): Game {
  const counts = Object.fromEntries(
    ROLE_IDS.map((id) => [id, roles.filter((r) => r === id).length]),
  ) as RoleCounts
  return {
    players: roles.map((role, i) => ({
      id: String(i),
      name: String(i),
      role,
      isNpc: false,
      alive: true,
      left: null,
      choice: null,
      guard: null,
      claim: null,
      results: [],
    })),
    settings: { firstNightSeer: true, roles: counts },
    phase: 'night',
    day: 1,
    serial: 0,
    hunter: null,
    afterHunter: 'morning',
    log: [],
    claims: [],
    summary: [],
    round: [],
    lastVote: null,
    result: null,
  }
}

it('a guard stops attacks, a fox resists them, and only later readings curse a fox', async () => {
  const target = fc.constantFrom('3', '4')
  await fc.assert(
    fc.property(fc.integer({ min: 0, max: 6 }), target, target, target, (day, attack, guard, read) => {
      const s = game(['werewolf', 'knight', 'seer', 'fox', 'villager'])
      s.day = day
      const [wolf, knight, seer, fox, villager] = s.players
      if (day) {
        wolf.choice = attack
        knight.choice = guard
      }
      seer.choice = read
      night(s, () => 0)
      expect(fox.alive).toBe(day === 0 || read !== fox.id)
      expect(villager.alive).toBe(day === 0 || attack !== villager.id || attack === guard)
      expect(seer.results).toEqual([{ day, id: read, wolf: false }])
    }),
  )
})

it('a tie gives exactly the leaders one runoff, and a second tie spares everyone', async () => {
  await fc.assert(
    fc.property(fc.array(fc.boolean(), { minLength: 2, maxLength: 10 }), (ballots) => {
      const s = game(Array<RoleId>(ballots.length + 2).fill('villager'))
      s.phase = 'vote'
      const targets = ['1', '0', ...ballots.map((b) => (b ? '1' : '0'))]
      const margin = ballots.reduce((n, b) => n + (b ? 1 : -1), 0)
      function cast() {
        s.players.forEach((p, i) => {
          p.choice = targets[i]
        })
        vote(s, () => 0)
      }
      cast()
      if (!margin) {
        expect(s.phase).toBe('runoff')
        expect(s.round.slice().sort()).toEqual(['0', '1'])
        cast()
        expect(s.players.every((p) => p.alive)).toBe(true)
      }
      expect(s.phase).toBe('verdict')
      expect(s.lastVote?.exiled).toBe(!margin ? null : margin > 0 ? '1' : '0')
    }),
  )
})

it('only living wolves count toward parity and a surviving fox steals either victory', async () => {
  const player = fc.record({ role: fc.constantFrom(...ROLE_IDS), alive: fc.boolean() })
  await fc.assert(
    fc.property(fc.array(player, { maxLength: 12 }), (players) => {
      const s = game(players.map((p) => p.role))
      players.forEach((p, i) => {
        s.players[i].alive = p.alive
      })
      const alive = players.filter((p) => p.alive).map((p) => p.role)
      const wolves = alive.filter((r) => r === 'werewolf').length
      const others = alive.filter((r) => r !== 'werewolf' && r !== 'fox').length
      if (wolves > 0 && wolves < others) expect(winner(s)).toBeNull()
      else if (alive.includes('fox')) expect(winner(s)).toBe('fox')
      else expect(winner(s)).toBe(wolves ? 'wolves' : 'village')
    }),
  )
})
