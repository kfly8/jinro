import {
  chatText,
  claimWolf,
  readingHint,
  hint,
  instruction,
  verdictText,
  ballots,
  lines,
  mentions,
  nightStory,
  tally,
} from '../presentation'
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

it('marks AI names and shows a ghost even when the cause is withheld', () => {
  const v = fixture('day')
  const p = v.players[4]
  expect(p.left).toBeNull()
  expect(p.alive).toBe(false)
  const departure = v.log.find((e) => e.kind === 'result')!
  expect(mentions(departure.text, v.players)[0]).toMatchObject({ ai: true, text: p.name })
  expect(lines(v).at(-1)?.speaker?.isNpc).toBe(true)
})
it('counts all ballots, puts the exile first and preserves each voter', () => {
  const v = fixture('verdict')
  expect(tally(v)[0].person.id).toBe(v.lastVote?.exiled)
  expect(tally(v).flatMap((p) => p.marks)).toHaveLength(ballots(v).length)
})
it('prefers the final recap from the server over incomplete morning reports', () => {
  const v = fixture('ended')
  const line = { ...v.log[0], id: 100, phase: 'ended' as const, text: '1日目の夜：静かな夜でした' }
  v.log.push(line, { ...line, id: 101, text: v.result!.text })
  expect(nightStory(v)).toEqual([line])
})

it('separates days and labels only wolf and ghost messages', () => {
  const v = fixture('day')
  const text = 'ツキの言う通り'
  v.log = (['public', 'private', 'wolves', 'ghosts'] as const).map((channel, i) => ({
    ...v.log[0],
    id: i,
    day: i < 2 ? 1 : 2,
    channel,
    text,
  }))
  const entries = lines(v)
  expect(entries.map((e) => e.divider)).toEqual(['1日目', '', '2日目', ''])
  expect(entries.map((e) => e.label)).toEqual(['', '', '人狼', 'おばけ'])
  expect(entries.every((e) => e.text === text)).toBe(true)
})

it('explains first-night limits and the action for each target', () => {
  expect(instruction(fixture('night', 'seer', false, 0, true))).toContain('占い師のあなたへ　だれを占う？')
  const wolves = fixture('night', 'werewolf', false, 0, true)
  expect(instruction(wolves)).toContain('最初の夜は、まだおそえないよ')
  expect(hint(wolves)).toContain('ソラさん')
  wolves.players[2].role = null
  expect(hint(wolves)).toContain('ひとり')
  const seer = fixture('night', 'seer', false, 0, true)
  seer.settings.firstNightSeer = false
  seer.prompts = [{ type: 'sleep' }]
  expect(instruction(seer)).toContain('占いは明日の夜から')
  expect(instruction(fixture('night', 'knight', false, 0, true))).toContain('明日の夜')
  expect(instruction(fixture('night', 'werewolf'))).toContain('だれをおそう？')
  expect(instruction(fixture('vote'))).toBe('だれに投票する？')
  expect(verdictText(fixture('verdict'))).toBe('5票を集めて、ソラさんが追放されました')
  expect(ballots(fixture('verdict')).some((v) => v.reason)).toBe(true)
  expect(chatText(' あ\nい\r\nう ')).toBe('あ い う')
})

it('prefills claims only from a reading for the claimed role and target', () => {
  const seer = fixture('day', 'seer')
  expect(claimWolf(seer, 'seer', '2')).toBe(true)
  expect(claimWolf(seer, 'seer', '1')).toBe(false)
  expect(claimWolf(seer, 'seer', '3')).toBe(false)
  expect(claimWolf(seer, 'medium', '2')).toBe(false)
  expect(claimWolf(fixture('day', 'medium'), 'medium', '2')).toBe(true)
  expect(claimWolf(null, 'seer', '2')).toBe(false)
})

it('explains only the non-wolf roles in play below existing readings', () => {
  const v = fixture('day', 'medium')
  const counts = v.settings.roles
  counts.madman = counts.fox = 1
  expect(readingHint(v)).toBe('狂人と妖狐も「人狼ではなかった」と出るよ')
  expect(readingHint({ ...v, results: [] })).toBe('')
  counts.madman = 0
  expect(readingHint(v)).toBe('妖狐も「人狼ではなかった」と出るよ')
  counts.fox = 0
  expect(readingHint(v)).toBe('')
  counts.madman = 2
  expect(readingHint(v)).toBe('狂人も「人狼ではなかった」と出るよ')
})

it('quotes the source of a reply only when another line stands between', () => {
  const v = fixture('day')
  expect(v.log.map((e) => e.id)).toEqual(v.log.map((_, i) => i + 1))
  const quotes = lines(v).map((e) => e.quote)
  expect(quotes.pop()).toBe('ミナ「おはよう。昨夜はどうだった？」')
  expect(quotes.join('')).toBe('')
  v.log = v.log.filter((e) => [8, 11].includes(e.id))
  expect(lines(v).at(-1)!.quote).toBe('')
  v.log.shift()
  expect(lines(v).at(-1)!.quote).toBe('')
})
