import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { apply, begin, complete, mind, type Session } from '../application/director'
import { lobby, seat } from '../application/state'
import { enterPhase } from '../application/phases'
import { fallback, prompt } from '../application/speech'
import { rejection } from '../application/check'
import { ROLE_IDS } from '../domain/game'
import { discussion } from '../domain/npc/conversation'
import { denial, favourable, listeners } from '../domain/npc/defence'
import { evidence, suspicion } from '../domain/npc/evidence'
import { intent } from '../domain/npc/intent'
import { directQuestion, freshAccuser } from '../domain/npc/mentions'
import type { Intent, Mind } from '../domain/npc/mind'
import { personas } from '../domain/npc/personas'
import { decide, gut } from '../domain/npc/strategy'

const zero = () => 0
const clock = { now: 10, random: zero }
function room(): Session {
  const state = lobby('へや')
  state.phase = 'day'
  state.day = 1
  state.endsAt = 120000
  state.players = ['ソラ', 'まめ', 'こむぎ', 'ゲン', 'ココ'].map((name, i) => ({
    ...seat(String(i), name, i, i !== 1 && i !== 2),
    connected: true,
    role: 'villager' as const,
  }))
  return { state, hints: {}, counts: {}, game: 'g' }
}
function say(r: Session, id: string, text: string, random = zero) {
  apply(r, { type: 'message', id, message: { type: 'chat', channel: 'public', text } }, { ...clock, random })
}
function observer(r: Session) {
  return mind(r, r.state.players[0], clock.now)
}
function ballot(m: Mind) {
  m.view.prompts = [{ type: 'vote', candidates: ['1', '2', '3', '4'], chosen: null }]
  return decide(m, zero)
}

it('recognizes personal denials and separates reasons from questions and third-party denials', () => {
  const read = (text: string) => denial(text, ['ゲン'])
  for (const text of [
    'ちがう！',
    '違うよ',
    'ぼくじゃない',
    'やってない',
    'うそだ',
    '信じて',
    'ちがいます',
    '違います',
    'やってません',
    '人狼ではありません',
    'ぼくはあやしくないよ',
    '人狼じゃなーい',
    'ぼくは白だよ',
    '人狼なわけないじゃん',
    'なんでぼくなの？ちがうよ！',
    'ぼくじゃないもん！',
    'えー、ちがうよ！',
    'ぼくは、ちがうよ',
    'まって、ぼくは人狼じゃないよ〜',
    '人狼じゃねー',
    'ゲンさん、ぼくじゃないよ',
  ])
    expect(read(text)).toBe('bare')
  for (const text of [
    '違うよ、だって見てた',
    'やってない。票を見て',
    '信じて。ゲンに聞いて',
    'ちがう。理由がある',
    'ぼくは人狼じゃないから信じて',
  ])
    expect(read(text)).toBe('reason')
  for (const text of [
    '違うの？',
    'ゲンは人狼じゃない',
    'ゲンさんは、違うよ',
    'ゲンを信じて',
    'ゲンを、信じて',
    '信じてる',
    'あの子じゃない',
    'それはちがうよ',
    'みんなちがうよ',
    '占い師は人狼じゃないって言ってた',
    'ぼくは占い師じゃないよ',
    'ほんとにちがうのかなあ',
    '人狼じゃないかなあ',
    '人狼じゃないのはゲンだよ',
    'ゲンはちがうよ',
  ])
    expect(read(text)).toBeUndefined()
})

it('counts only names outside the denial and normalizes spaces', () => {
  expect(denial('ちがうよ', ['う'])).toBe('bare')
  expect(denial('違うよ。ゲンに聞いて', ['ゲ ン'])).toBe('reason')
})

it('caps the strongest talk preference at eight percentage points', () => {
  const fans = personas.map((_, avatar) => ({ avatar, id: String(avatar), alive: true, isNpc: true }))
  expect(listeners(fans, 'bare', () => 0.435)).toEqual([])
})

it.each(['werewolf', 'madman', 'seer'] as const)('allows the same second-turn report as %s', (role) => {
  const r = room()
  r.state.players[0].role = role
  if (role === 'seer') r.state.players[0].results.push({ id: '3', wolf: true, day: 1 })
  say(r, '1', 'ソラは怪しい')
  expect(intent(observer(r), zero, false).kind).toBe('defend')
  expect(intent(observer(r), zero, true).kind).toBe('claim')
  begin(r, clock)
  complete(r, clock)
  expect(observer(r).accuser).toBeUndefined()
  expect(intent(observer(r), zero, true).kind).toBe('claim')
  r.state.log = r.state.log.filter((e) => e.from !== '1')
  expect(intent(observer(r), zero, true).kind).toBe('claim')
})

it('keeps accusations made during generation pending until the next reply', () => {
  const r = room()
  r.preferred = '0'
  begin(r, clock)
  say(r, '1', 'ソラが怪しい')
  complete(r, clock)
  expect(observer(r).accuser).toBe('1')
  expect(begin(r, clock)?.i.kind).toBe('defend')
  complete(r, clock)
  expect(observer(r).accuser).toBeUndefined()
})

it('answers each person’s latest line in log order', () => {
  const r = room()
  r.counts['0'] = personas[0].lines
  say(r, '1', 'ソラはどう思う？')
  say(r, '2', 'ゲンが怪しい')
  say(r, '1', 'ココさん')
  for (const id of ['3', '4']) {
    begin(r, clock)
    expect(r.pending?.speaker).toBe(id)
    complete(r, clock)
  }
})

it.each(['claim', 'chat'])('does not cite an old hunch after a newer %s', (kind) => {
  const r = room()
  r.turns = [{ from: '1', kind: 'doubt', target: '0', why: gut, line: 0 }]
  if (kind === 'claim')
    r.state.claims.push({ from: '1', day: 1, line: 1, role: 'seer', result: { playerId: '0', isWolf: true } })
  else say(r, '1', 'ソラが怪しい')
  expect(intent(observer(r), () => 0.9, false)).toEqual({ kind: 'defend' })
})

it.each([
  ['ゲンもココもあやしい', '4'],
  ['ゲンが怪しい。ソラが怪しい', '0'],
])('replaces previous suspects once for %s', (text, last) => {
  const r = room()
  say(r, '1', 'こむぎが怪しい')
  say(r, '1', text)
  const { opinions } = discussion(observer(r))
  expect(opinions.get('2')?.has('1')).toBeFalsy()
  for (const id of ['3', last]) expect(opinions.get(id)?.get('1')?.value).toBe(1)
  expect(r.history?.[1].said['1']).toBe(last)
})

it('draws only twice under suspicion, survives JSON and resets each morning and rematch', () => {
  const r = room()
  say(r, '2', 'ちがうよ')
  expect(r.defences ?? []).toHaveLength(0)
  say(r, '1', 'こむぎは怪しい')
  say(r, '2', 'ぼくじゃない', () => 0.46)
  say(r, '2', 'ぼくじゃない。票を見て', () => 0.46)
  say(r, '2', '信じて')
  expect(r.defences?.map((d) => d.convinced)).toEqual([[], ['0', '3', '4']])
  expect(observer(JSON.parse(JSON.stringify(r))).persuaded?.['2']).toBeDefined()
  for (const phase of ['day', 'role'] as const) {
    r.state.phase = phase
    r.defences = [{ id: '2', line: 1, convinced: ['0'] }]
    enterPhase(r, structuredClone(r.state), clock)
    expect(r.defences).toEqual([])
  }
})

it('discounts only earlier talk and readings, preserving contradictions and private certainty', () => {
  const r = room()
  say(r, '1', 'こむぎが怪しい')
  say(r, '2', 'ちがうよ')
  expect(suspicion(observer(r), '2')).toBeCloseTo(0.35 / 3)
  say(r, '1', 'こむぎが怪しい')
  const m = observer(r)
  expect(suspicion(m, '2')).toBeCloseTo(0.35)
  m.claims.push({ from: '1', role: 'seer', day: 1, line: 1, result: { playerId: '2', isWolf: true } })
  expect(suspicion(m, '2')).toBeCloseTo(0.35 + 1.9 * 0.6)
  m.claims[0].line = 99
  expect(suspicion(m, '2')).toBeCloseTo(0.35 + 1.9)
  m.results = [{ id: '2', day: 1, wolf: true }]
  expect(suspicion(m, '2')).toBe(10)
  m.view.you.role = 'werewolf'
  m.view.players[2].role = 'werewolf'
  expect(suspicion(m, '2')).toBe(-20)
  m.claims.push(
    ...[true, false].map((isWolf) => ({
      from: '2',
      role: 'seer' as const,
      day: 1,
      result: { playerId: '3', isWolf },
    })),
  )
  expect(evidence(m).get('2')).toContainEqual({
    weight: 2,
    kind: 'conflict',
    reason: '同じ人にちがう結果を出した',
    public: true,
  })
})

it('gives the accused the next turn even at the allowance, then uses the room allowance', () => {
  const r = room()
  r.counts['0'] = personas[0].lines
  say(r, '1', 'ソラさんが怪しい')
  expect(begin(r, clock)?.i).toEqual({ kind: 'defend' })
  expect(r.pending?.speaker).toBe('0')
  complete(r, clock)
  expect(r.defences?.[0].id).toBe('0')
  expect(observer(r).accuser).toBeUndefined()
  say(r, '1', 'ソラが怪しい')
  begin(r, clock)
  expect(r.pending?.speaker).toBe('0')
  expect(r.pending?.intent.kind).toBe('defend')
})

it('needs two distinct NPCs since the reply and can cite their public hunch', () => {
  const r = room()
  r.turns = ['3', '3'].map((from, line) => ({ from, line: line + 1, kind: 'answer', target: '0', why: gut }))
  expect(freshAccuser(r.state, '0', r.turns)).toBeUndefined()
  r.turns[1].from = '4'
  expect(intent(observer(r), zero, false)).toMatchObject({
    kind: 'defend',
    why: expect.stringContaining(gut),
  })
})

it('uses only public reports and deliberate ballots for favourable facts', () => {
  const m = observer(room())
  m.results = [{ day: 1, id: '2', wolf: false }]
  expect(favourable(m, '2')).toBeUndefined()
  m.votes = [{ day: 1, round: 1, exiled: '1', votes: [{ from: '2', to: '1' }] }]
  m.history = { 1: { said: { 2: '1' }, trusted: {}, missed: [] } }
  expect(favourable(m, '2')).toContain('言った通り')
  m.claims.push({ from: '4', day: 2, role: 'medium', result: { playerId: '1', isWolf: true } })
  expect(favourable(m, '2')).toContain('霊媒師')
  m.votes[0].votes[0].random = true
  expect(favourable(m, '2')).toBeUndefined()
  m.claims.push({ from: '3', day: 2, role: 'seer', result: { playerId: '2', isWolf: false } })
  expect(favourable(m, '2')).toBe('ゲンさんの占いで人狼じゃないと出た')
})

it('objects to a pile-on with a different grounded candidate and records the weak defence', () => {
  const r = room()
  r.turns = ['3', '4'].map((from, line) => ({
    from,
    line: line + 1,
    kind: 'doubt',
    target: '2',
    name: 'こむぎ',
  }))
  say(r, '2', 'まめが怪しい')
  r.preferred = '0'
  const seer = observer(r)
  seer.view.you.role = 'seer'
  seer.results = [{ day: 1, id: '2', wolf: true }]
  expect(intent(seer, zero, false).kind).not.toBe('object')
  const job = begin(r, clock)!
  expect(job.i).toMatchObject({
    kind: 'object',
    name: 'こむぎ',
    candidate: 'まめ',
    why: 'こむぎさんも疑っている',
  })
  complete(r, clock)
  expect(r.defences?.at(-1)).toMatchObject({ id: '2', objection: true, convinced: ['0', '3', '4'] })
  expect(r.history?.[1].said['0']).toBe('1')
  const m = observer(r)
  expect(ballot(m)).toBe('1')
  m.turns!.find((t) => t.kind === 'object')!.name = 'ゲン'
  expect(intent(m, zero, true).kind).not.toBe('object')
  m.turns!.push({ kind: 'object', from: '4', line: 5, name: 'ソラ' })
  m.turns!.find((t) => t.kind === 'object')!.from = '3'
  expect(intent(m, zero, false).kind).not.toBe('object')
  m.turns!.pop()
  expect(intent(m, zero, false).kind).toBe('object')
})

it('uses the same daily preference for weak talk and voting, then reconsiders after a defence', () => {
  const r = room()
  r.hunches = { 0: '3' }
  say(r, '1', 'こむぎが怪しい')
  r.independent = ['0']
  const independent = observer(r)
  independent.closing = true
  expect(intent(independent, zero, false)).toMatchObject({ kind: 'conclude', name: 'ゲン', why: gut })
  expect(ballot(independent)).toBe('3')
  r.independent = []
  expect(ballot(observer(r))).toBe('2')
  r.turns = [{ from: '0', kind: 'conclude', line: 1, target: '2' }]
  say(r, '2', 'やってない。票を見て')
  expect(ballot(observer(r))).toBe('3')
  say(r, '1', 'こむぎが怪しい')
  expect(ballot(observer(r))).toBe('2')
})

it('keeps a bare objection out of the ballot even when the previous stance named that player', () => {
  const m = observer(room())
  m.turns = [
    { kind: 'doubt', from: '0', line: 1, target: '1' },
    { kind: 'object', from: '0', line: 2, name: 'まめ' },
  ]
  expect(ballot(m)).not.toBe('1')
})

it('reduces previous ballot and mismatch clues but keeps new medium evidence', () => {
  const m = observer(room())
  m.view.day = 2
  m.votes = [{ day: 1, round: 1, exiled: '0', votes: [{ from: '2', to: '0' }] }]
  m.history = { 1: { said: { 2: '1' }, trusted: {}, missed: [] } }
  m.persuaded = { '2': { raw: 10, line: 8 } }
  expect(suspicion(m, '2')).toBeCloseTo((0.8 + 0.35) / 3)
  m.claims.push({ day: 2, line: 11, from: '4', role: 'medium', result: { playerId: '0', isWolf: false } })
  expect(suspicion(m, '2')).toBeCloseTo((0.8 + 0.35) / 3 + 0.22)
})

it('lets the owl favour ballots and the talkative girl favour chat', () => {
  const r = room()
  say(r, '1', 'こむぎが怪しい')
  const m = observer(r)
  m.view.day = 2
  m.view.log.forEach((e) => (e.day = 2))
  m.votes = [{ day: 1, round: 1, exiled: null, votes: [{ from: '3', to: '0' }] }]
  function weights(avatar: number) {
    m.view.players[0].avatar = avatar
    return { talk: suspicion(m, '2'), vote: suspicion(m, '3') }
  }
  expect(weights(3).vote).toBeGreaterThan(weights(1).vote)
  expect(weights(3).talk).toBeLessThan(weights(1).talk)
})

it('voices every rebuttal and rejects missing names and accusations against the protected player', () => {
  const m = observer(room())
  const name = (m.view.players[2].name = 'あ'.repeat(10))
  const candidate = (m.view.players[1].name = 'い'.repeat(10))
  const why = '霊媒師が人狼と言った人に投票した'
  const object: Intent = { kind: 'object', name, candidate, why: '話し合いで疑われている' }
  const lines: Intent[] = [
    object,
    { kind: 'object', name, why },
    { kind: 'defend', why },
    { kind: 'object', name },
  ]
  for (const [avatar] of personas.entries())
    for (const i of lines) {
      const line = fallback(i, { name: 'ソラ', avatar }, zero)
      expect(rejection(line, m, i), line).toBeUndefined()
      expect(prompt(m, i)[1].content).toContain(i.kind === 'defend' ? '否定' : '早い')
    }
  expect(rejection('まだ早いよ', m, { kind: 'object', name })).toBeTruthy()
  expect(rejection(name + 'さんが怪しい。まだ早いけど', m, { kind: 'object', name })).toBeTruthy()
  expect(
    rejection(name + 'さんに決めるのは早い。ゲンさんが怪しい。', m, { kind: 'object', name }),
  ).toBeTruthy()
})

it('keeps listeners and all public evidence independent of role assignments', async () => {
  await fc.assert(
    fc.property(
      fc.array(fc.constantFrom(...ROLE_IDS), { minLength: 5, maxLength: 5 }),
      fc.integer({ min: 0, max: personas.length - 1 }),
      fc.integer({ min: 0, max: 99 }),
      (roles, avatar, roll) => {
        const r = room()
        r.state.players[0].avatar = avatar
        function run(s: Session) {
          const random = () => roll / 100
          say(s, '1', 'こむぎが怪しい')
          say(s, '2', 'ちがうよ。理由がある', random)
          s.state.claims.push({
            from: '1',
            day: 1,
            role: 'seer',
            line: 1,
            result: { playerId: '2', isWolf: true },
          })
          const m = observer(s)
          return {
            defences: s.defences,
            objects: listeners(s.state.players, 'object', random),
            facts: [...evidence(m)].map(([id, items]) => [id, items.filter((e) => e.public)]),
          }
        }
        const baseline = run(structuredClone(r))
        r.state.players.forEach((p, i) => (p.role = roles[i]))
        expect(run(r)).toEqual(baseline)
      },
    ),
  )
})

it.each(['human', 'NPC'])(
  'counts a %s counter-claim once as a reasoned defence, keeping its report',
  (kind) => {
    const r = room()
    const id = kind === 'human' ? '2' : '0'
    const claim = (from: string, playerId: string) =>
      apply(
        r,
        {
          type: 'message',
          id: from,
          message: { type: 'claim', role: 'seer', result: { playerId, isWolf: true } },
        },
        { ...clock, random: () => 0.46 },
      )
    claim('1', id)
    expect(r.defences ?? []).toHaveLength(0)
    if (kind === 'human') claim(id, '1')
    else {
      r.pending = {
        speaker: id,
        intent: { kind: 'claim', role: 'seer', name: 'まめ', wolf: true },
        key: 'counter',
        expires: 100,
      }
      complete(r, { ...clock, random: () => 0.46 })
    }
    expect(r.defences).toHaveLength(1)
    expect(r.defences![0]).toMatchObject({ id, line: r.state.claims[1].line, convinced: ['0', '3', '4'] })
    const m = mind(r, r.state.players[3], clock.now)
    const reading = (target: string) =>
      evidence(m)
        .get(target)!
        .find((e) => e.kind === 'namedWolf')!.weight
    expect(reading(id)).toBeCloseTo(0.95 * 0.6)
    expect(reading('1')).toBeCloseTo(0.95)
    if (kind === 'human') {
      say(r, id, '違うよ')
      claim(id, '1')
      expect(r.defences).toHaveLength(2)
    }
  },
)

it('cross-checks exiles publicly and caps the seer’s other readings across roles', () => {
  const m = observer(room())
  m.claims = [
    { day: 1, from: '1', role: 'seer', result: { playerId: '2', isWolf: false } },
    { day: 2, from: '1', role: 'seer', result: { playerId: '3', isWolf: true } },
    { day: 2, from: '4', role: 'medium', result: { playerId: '2', isWolf: true } },
  ]
  const conflict = () =>
    evidence(m)
      .get('1')!
      .find((e) => e.reason === '霊媒師の結果と合わない' && e.public)
  expect(conflict()).toBeUndefined()
  m.votes = [{ day: 1, round: 1, exiled: '2', votes: [] }]
  m.claims.push({ day: 2, from: '1', role: 'villager' })
  expect(conflict()?.weight).toBeCloseTo(0.9)
  m.claims.pop()
  for (const role of ROLE_IDS) {
    m.view.you.role = role
    expect(conflict()?.weight).toBeCloseTo(0.9)
    expect(
      evidence(m)
        .get('3')!
        .find((e) => e.public)?.weight,
    ).toBeCloseTo(0.95)
  }
  m.claims.push({ day: 2, from: '0', role: 'medium', result: { playerId: '2', isWolf: false } })
  expect(conflict()?.weight).toBeCloseTo(0.45)
  m.claims[2].result!.isWolf = false
  expect(conflict()).toBeUndefined()
})

it('requires tastes and rebuttal voices and gives the bear more chances to object', () => {
  for (const [avatar, p] of personas.entries()) {
    expect(p.taste).toHaveLength(3)
    expect(fallback({ kind: 'object', name: 'まめ' }, { name: 'ソラ', avatar }, zero)).toBeTruthy()
  }
  const m = observer(room())
  m.turns = ['3', '4'].map((from, line) => ({ kind: 'doubt', target: '2', from, line }))
  for (const role of ['villager', 'werewolf'] as const) {
    m.view.you.role = m.view.players[0].role = role
    m.view.players[0].avatar = 0
    expect(intent(m, () => 0.3, false).kind).not.toBe('object')
    m.view.players[0].avatar = 14
    expect(intent(m, () => 0.3, false).kind).toBe('object')
  }
})

it('still owes an answer to a question that arrived while its line was being written', () => {
  const log = [
    { id: 1, day: 1, phase: 'day', channel: 'public', kind: 'chat', from: 'h', text: 'こんにちは' },
    { id: 2, day: 1, phase: 'day', channel: 'public', kind: 'chat', from: 'h', text: 'ソラはどう思う？' },
    { id: 3, day: 1, phase: 'day', channel: 'public', kind: 'chat', from: 'n', text: 'いい朝だ' },
  ] as Session['state']['log']
  const players = [
    { ...seat('h', 'こむぎ', 1), connected: true },
    { ...seat('n', 'ソラ', 0, true), connected: true },
  ]
  const turn = { line: 3, from: 'n', kind: 'greet' } as const
  const asked = (seen?: number) =>
    directQuestion({ players, day: 1, log }, 'n', undefined, [{ ...turn, seen }])
  expect(asked(1)?.id).toBe(2)
  expect(asked(2)).toBeUndefined()
  expect(asked()).toBeUndefined()
})
