import { expect, it } from 'vitest'
import { fixture, phases } from '../fixtures'
import { ROLE_IDS, MAX_SEATS, MIN_SEATS, type Phase } from '../../shared/protocol'
import { preset } from '../../client/settings'

it('builds every phase for every role and spectator', () => {
  const all = Object.keys(phases) as Phase[]
  expect(all).toHaveLength(10)
  for (const phase of all)
    for (const role of ROLE_IDS) {
      const view = fixture(phase, role, false, 100)
      expect(view.phase).toBe(phase)
      expect(view.endsAt === null).toBe(['lobby', 'ended'].includes(phase))
      if (phase === 'lobby') expect(view.players.every((p) => !p.role)).toBe(true)
      if (phase === 'ended') expect(view.players.every((p) => p.role)).toBe(true)
      if (view.you.alive && phase !== 'ended')
        for (const p of view.players.slice(1)) {
          if (p.role) expect([p.role, role]).toEqual(['werewolf', 'werewolf'])
        }
      if (phase === 'day') expect(fixture(phase, role, true).chat).toEqual(['ghosts'])
    }
})
it('has valid targets for the hunter and the runoff', () => {
  expect(fixture('hunter', 'hunter').prompts[0]).toMatchObject({ type: 'target', ability: 'shoot' })
  expect(fixture('runoff').prompts[0]).toMatchObject({ type: 'vote', candidates: ['1', '2'] })
})
it('fills each table with enough roles', () => {
  for (let n = MIN_SEATS; n <= MAX_SEATS; n++) {
    const counts = preset(n)
    expect(Object.values(counts).reduce((a, b) => a + b)).toBe(n)
    expect(counts.werewolf).toBeGreaterThan(0)
    expect(counts.werewolf * 2).toBeLessThan(n)
  }
})

it('shows a genuine tie with no self votes for players and ghosts', () => {
  for (const ghost of [true, false]) {
    const votes = fixture('runoff', 'villager', ghost).lastVote!.votes
    for (const vote of votes) expect(vote.to).not.toBe(vote.from)
    expect(votes.filter((v) => v.to === '1')).toHaveLength(votes.filter((v) => v.to === '2').length)
  }
})
