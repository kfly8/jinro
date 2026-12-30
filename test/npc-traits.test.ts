import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { apply, begin, complete, mind, type Session } from '../application/director'
import { deadline } from '../application/room'
import { lobby, seat } from '../application/state'
import { enterPhase } from '../application/phases'
import { project } from '../application/view'
import { check, rejection } from '../application/check'
import { builtLines } from '../application/fallback'
import { prompt } from '../application/speech'
import { nextOwed } from '../application/replies'
import { preset, type Phase, type RoleId } from '../shared/protocol'
import { drawTraits, disguise, hunchChance, rates, type Disguise } from '../domain/npc/traits'
import { decide } from '../domain/npc/strategy'
import { intent } from '../domain/npc/intent'
import { listeners } from '../domain/npc/defence'
import { credibility } from '../domain/npc/credibility'
import { personas } from '../domain/npc/personas'
import { daydream, smalltalkReply } from '../domain/npc/smalltalk'

const zero = () => 0
const high = () => 0.999
const active = drawTraits(zero)
const quiet = drawTraits(high)
const clock = { now: 1, random: zero }

function start(random = zero, seats = 8) {
  const state = lobby('てすと')
  state.settings = preset(seats)
  state.players = [{ ...seat('h', 'こむぎ', 0), connected: true, isHost: true }]
  const r: Session = { state, game: '', counts: {}, hints: {} }
  apply(r, { type: 'message', id: 'h', message: { type: 'start' } }, { now: 1, random })
  return r
}

function room(role: RoleId = 'villager', plan?: Disguise) {
  const state = lobby('てすと')
  state.settings = preset(8)
  state.settings.roles.hunter = 1
  state.settings.roles.villager--
  state.phase = 'day'
  state.day = 1
  state.endsAt = 180000
  state.players = ['こむぎ', 'ソラ', 'ハナ', 'ゲン', 'アオ', 'ムギ', 'ライ', 'チコ'].map((name, i) => ({
    ...seat(String(i), name, i, i === 1),
    connected: true,
    role: 'villager' as RoleId,
  }))
  state.players[1].role = role
  state.players[6].role = state.players[7].role = 'werewolf'
  const r: Session = {
    state,
    game: 'test',
    hints: {},
    counts: {},
    traits: { 1: active },
    reportDraws: { 1: 0.5 },
    disguises: plan ? { 1: plan } : {},
  }
  return r
}
function speaker(r: Session) {
  return mind(r, r.state.players[1], 1)
}
function say(r: Session, text: string, random = zero) {
  apply(
    r,
    { type: 'message', id: '0', message: { type: 'chat', channel: 'public', text } },
    { now: 1, random },
  )
}
function speak(r: Session) {
  const job = begin(r, clock)!
  complete(r, clock, { kind: 'response', output: null })
  return job.i
}

it('draws five independent axes before consulting any role or avatar', () => {
  const values = [0.499, 0.5, 0.5, 0.499, 0.2]
  expect(drawTraits(() => values.shift()!)).toEqual({
    outgoing: true,
    bold: false,
    wary: false,
    playful: true,
    careless: false,
  })
  const r = start()
  const draw = () => {
    let n = 0
    return () => ((n++ * 37) % 100) / 100
  }
  enterPhase(r, r.state, { now: 1, random: draw() })
  const original = structuredClone(r.traits)
  const bots = r.state.players.slice(1)
  for (const p of bots) {
    p.role = 'villager'
    p.avatar = 0
  }
  enterPhase(r, r.state, { now: 1, random: draw() })
  expect(r.traits).toEqual(original)
  expect(Object.keys(original!)).toHaveLength(bots.length)
  expect(original).not.toHaveProperty('h')
})

it('keeps traits across mornings and rerolls on rematch', () => {
  const r = start()
  const first = structuredClone(r.traits)
  for (const phase of ['night', 'day', 'vote', 'day', 'ended'] as const) {
    r.state.phase = phase
    enterPhase(r, r.state, { now: 1, random: high })
    expect(r.traits).toEqual(first)
  }
  r.daydreamed = ['npc1']
  for (const type of ['rematch', 'start'] as const)
    apply(r, { type: 'message', id: 'h', message: { type } }, { now: 1, random: high })
  expect(Object.values(r.traits!)).toEqual(Array(7).fill(quiet))
  expect(r.daydreamed).toEqual([])
})

it('reveals only the short description at the end, even to ghosts and wolves', () => {
  const r = room()
  r.state.players[2].alive = false
  const phases: Phase[] = [
    'lobby',
    'role',
    'night',
    'morning',
    'day',
    'vote',
    'runoff',
    'verdict',
    'hunter',
    'ended',
  ]
  for (const phase of phases) {
    r.state.phase = phase
    for (const id of ['0', '1', '2', '6']) {
      const old = project(r.state, id, 1)
      const view = project(r.state, id, 1, r.traits)
      for (const p of old.players) expect(p).not.toHaveProperty('traits')
      if (phase !== 'ended') expect(view).toStrictEqual(old)
      for (const p of view.players) {
        if (p.isNpc && phase === 'ended') expect(p.traits).toBe('目立ちたがり × ほら吹き × うっかり屋')
        else expect(p).not.toHaveProperty('traits')
      }
    }
  }
})

it.each(['seer', 'medium', 'knight', 'hunter'] as const)(
  'draws a single counter per rival %s claim',
  (role) => {
    for (const t of [active, quiet]) {
      const r = room(role)
      r.traits![1] = t
      if (role === 'seer') r.state.players[1].results = [{ day: 0, id: '2', wolf: false }]
      const names = { seer: '占い師', medium: '霊媒師', knight: '騎士', hunter: 'ハンター' }
      say(r, '私は' + names[role] + 'です', () => 0.5)
      for (const random of [zero, high]) {
        const i = intent(speaker(r), random, false)
        expect(['claim', 'declare'].includes(i.kind)).toBe(t.outgoing)
        if (t.outgoing && role === 'seer') expect(i.kind).toBe('claim')
      }
    }
  },
)

it.each(['seer', 'medium'] as const)('keeps a daily draw for a %s and speaks sooner on a wolf', (role) => {
  const r = room(role)
  r.state.day = 2
  const q = { day: 1, id: '2', wolf: false }
  r.state.players[1].results = [q]
  expect(intent(speaker(r), high, false).kind).toBe('claim')
  r.traits![1] = quiet
  for (const random of [zero, high]) expect(intent(speaker(r), random, true).kind).not.toBe('claim')
  q.wolf = true
  expect(intent(speaker(r), high, false)).toMatchObject({ kind: 'claim', wolf: true })
})

it('reports a wolf it had no turn for ahead of a new result and still answers the person', () => {
  const r = room('seer')
  r.traits![1] = quiet
  r.reportDraws![1] = high()
  r.state.players[1].results.push({ id: '6', day: 0, wolf: true })
  r.state.day++
  r.state.players[1].results.push({ id: '2', day: 1, wolf: false })
  say(r, 'ソラさん、おはよう')
  expect(speak(r)).toMatchObject({ kind: 'claim', name: 'ライ', wolf: true })
  expect(nextOwed(r)).toBeDefined()
  expect(speak(r).kind).toBe('reply')
  expect(nextOwed(r)).toBeUndefined()
})

it('makes bold players more willing to bluff and picks only available roles', () => {
  const roles = preset(8).roles
  for (const role of ['werewolf', 'madman', 'villager'] as const) {
    const draw = () => (rates.bold[role] + rates.honest[role]) / 2
    expect(disguise(active, role, roles, draw)).toBeDefined()
    expect(disguise(quiet, role, roles, draw)).toBeUndefined()
  }
  expect(disguise(quiet, 'werewolf', roles, high)).toBeUndefined()
  expect(disguise(active, 'villager', { ...roles, knight: 0 }, zero)).toBeUndefined()
  for (const role of ['seer', 'medium', 'knight', 'hunter'] as const) {
    const only = { ...roles, seer: 0, medium: 0, knight: 0, hunter: 0, [role]: 1 }
    expect(disguise(active, 'madman', only, zero)).toBe(role)
  }
})

it('weights reports, defences and hunches around the old averages', () => {
  const r = room()
  const claim = { from: '0', day: 1, role: 'seer' as const, result: { playerId: '2', isWolf: true } }
  r.state.claims.push(claim)
  const trust = () => credibility(speaker(r), claim)
  const convinced = () => listeners(r.state.players, 'bare', () => 0.35, r.traits)
  expect(trust()).toBeLessThan(1)
  expect(convinced()).toEqual([])
  r.traits![1] = quiet
  expect(trust()).toBeGreaterThan(1)
  expect(convinced()).toEqual(['1'])
  expect(hunchChance(active)).toBeGreaterThan(hunchChance(quiet))
})

it.each(['seer', 'medium', 'knight', 'hunter'] as const)('sticks to the planned %s across days', (role) => {
  const r = room('madman', role)
  for (const day of [1, 2, 3]) {
    r.state.day = day
    if (day > 1) {
      const exiled = String(day)
      r.state.players[day].alive = false
      r.state.lastVote = { day: day - 1, exiled, round: 1, votes: [] }
    }
    const i = intent(speaker(r), zero, false)
    if ((role === 'medium' && day === 1) || (day > 1 && (role === 'hunter' || role === 'knight'))) {
      expect(['claim', 'declare']).not.toContain(i.kind)
      continue
    }
    expect(i).toMatchObject({ kind: role === 'seer' || role === 'medium' ? 'claim' : 'declare', role })
    const result =
      i.kind === 'claim'
        ? { playerId: r.state.players.find((p) => p.name === i.name)!.id, isWolf: i.wolf }
        : undefined
    if (role === 'medium') expect(result?.playerId).toBe(String(day))
    if (result) expect(r.state.claims.some((c) => c.result?.playerId === result.playerId)).toBe(false)
    apply(r, { type: 'line', id: '1', text: '名乗り', claim: { role, result } }, clock)
  }
})

it('waits for a possible reading and leaves a seat for the real seer', () => {
  const r = room('werewolf', 'seer')
  r.state.settings.firstNightSeer = false
  expect(intent(speaker(r), zero, false).kind).not.toBe('claim')
  r.state.day = 2
  expect(intent(speaker(r), zero, false).kind).toBe('claim')
  // Without a draw at the rival's claim it leaves the seat, with one it speaks second.
  say(r, '私は占い師です', high)
  expect(intent(speaker(r), zero, false).kind).not.toBe('claim')
  const rival = room('werewolf', 'seer')
  say(rival, '私は占い師です')
  expect(intent(speaker(rival), zero, false)).toMatchObject({ kind: 'claim', role: 'seer' })
})

it('lets one liar at most answer a claim, never a teammate, and keeps the role for good', () => {
  const r = room('madman')
  say(r, '私は占い師です')
  const liars = Object.keys(r.counters!)
  expect(liars).toHaveLength(1)
  expect(r.disguises).toEqual({ [liars[0]]: 'seer' })
  const wolves = room('madman')
  wolves.state.players[6].isNpc = wolves.state.players[7].isNpc = true
  Object.assign(wolves.traits!, { 6: active, 7: active })
  say(wolves, '私は占い師です')
  expect(Object.keys(wolves.counters!)).toHaveLength(1)
  // The result that follows draws nobody else.
  say(wolves, 'ハナを占ったよ。人狼じゃなかった')
  expect(wolves.state.claims).toHaveLength(2)
  expect(Object.keys(wolves.counters!)).toHaveLength(1)
  const pack = room('madman')
  pack.state.players[6].isNpc = pack.state.players[7].isNpc = true
  pack.traits![7] = active
  apply(pack, { type: 'line', id: '6', text: '占い師だよ', claim: { role: 'seer' } }, clock)
  expect(pack.counters).toEqual({ 1: expect.any(String) })
  const planned = room('madman', 'knight')
  planned.state.players[6].role = planned.state.players[7].role = 'villager'
  say(planned, '私は占い師です')
  expect(planned.counters ?? {}).toEqual({})
})

it('leaves both truth and lies to a fellow villager', () => {
  for (const role of ['villager', 'madman'] as const) {
    const r = room(role)
    r.state.settings.roles.villager = 2
    say(r, '村人だよ')
    expect(intent(speaker(r), zero, false)).toMatchObject({ kind: 'declare', role: 'villager', fellow: true })
  }
})

it('attracts an attack through the public knight declaration alone', () => {
  const r = room('villager', 'knight')
  r.state.phase = 'night'
  r.traits![6] = quiet
  const target = () => decide(mind(r, r.state.players[6], 1), zero)
  expect(target()).not.toBe('1')
  r.state.claims.push({ day: 1, from: '1', role: 'knight' })
  expect(target()).toBe('1')
  r.traits![1] = quiet
  delete r.disguises
  expect(target()).toBe('1')
})

it('never lets a decoy counter a knight or offer a reading', () => {
  const r = room('villager', 'knight')
  expect(intent(speaker(r), zero, false)).toMatchObject({ kind: 'declare', role: 'knight' })
  say(r, '騎士です')
  expect(['claim', 'declare']).not.toContain(intent(speaker(r), zero, false).kind)
})

it('adds the daydream once, retains the answer and keeps the prompt private', () => {
  const r = room()
  say(r, 'おなかすいた')
  const m = speaker(r)
  const i = speak(r)
  expect(i).toMatchObject({ kind: 'reply', daydream: true })
  if (i.kind !== 'reply') throw Error()
  expect(r.state.log.at(-1)?.text).toContain(i.topic)
  expect(nextOwed(r)).toBeUndefined()
  expect(check(JSON.stringify({ say: daydream }), m, i)).toBeNull()
  const messages = prompt(m, i)
  const data = JSON.parse(messages[1].content)
  expect(data.気質).toContain('目立ちたがり・ほら吹き・疑い深い・ノリがいい・うっかり屋')
  expect(data.意図).toContain(daydream)
  expect(messages.map((x) => x.content).join('').length).toBeLessThan(1600)
  r.state.day++
  say(r, 'おはよう')
  const next = speak(r)
  expect(next).not.toHaveProperty('daydream')
  expect(check(JSON.stringify({ say: daydream + 'おはよう！' }), speaker(r), next)).toBeNull()
  expect(nextOwed(r)).toBeUndefined()
})

it('keeps the bluff plan, private role and other traits out of a full prompt', () => {
  const r = room('madman', 'seer')
  const i = {
    kind: 'reply',
    name: 'こむぎ',
    source: 'おはよう'.repeat(20),
    topic: 'やっほー',
    daydream: true,
  } as const
  for (let id = 1; id <= 20; id++)
    r.state.log.push({ id, kind: 'chat', channel: 'public', phase: 'day', day: 1, from: '0', text: i.source })
  const messages = prompt(speaker(r), i)
  expect(messages.map((x) => x.content).join('').length).toBeLessThan(1600)
  r.state.players[1].role = 'villager'
  r.traits![2] = quiet
  delete r.disguises
  expect(prompt(speaker(r), i)).toEqual(messages)
  delete r.traits
  expect(JSON.parse(prompt(speaker(r), i)[1].content)).not.toHaveProperty('気質')
})

it('checks every voice and skips sensitive replies', () => {
  const r = room()
  const m = speaker(r)
  const reply = (text: string) => smalltalkReply(m, { line: 1, from: '0', text }, zero)
  for (const text of ['ソラ、おはよう', 'ハナが怪しい', 'ハナを占ったら黒', '人狼だった', '私は占い師です'])
    expect(reply(text)).not.toHaveProperty('daydream')
  for (const [avatar] of personas.entries()) {
    const self = m.view.players[1]
    self.avatar = avatar
    for (const text of [
      'おはよう',
      'こわい',
      'ありがとう',
      'ごめん',
      'おなかすいた',
      'わからない',
      'ははは',
      'どうする',
      '静かだね',
      '足音がした',
      '元気？',
      'なるほど',
    ]) {
      for (const draw of [0, 0.4, 0.9]) {
        const i = smalltalkReply(m, { line: 1, from: '0', text }, () => draw)
        for (const say of builtLines(i, self)) {
          expect(say.startsWith(daydream), text).toBe(true)
          expect(rejection(say, m, i), say).toBeUndefined()
        }
      }
    }
  }
})

it('rejects borrowed or conditional readings even after the reader comes forward', () => {
  const m = speaker(room('seer'))
  m.claims.push({ from: '1', day: 1, role: 'seer' })
  const i = { kind: 'claim', role: 'seer', name: 'ハナ', wolf: true } as const
  for (const intro of [
    'こむぎさんの占いを信じるなら、',
    'こ む ぎさんの占いでは、',
    '占いが正しいなら、',
    '本当だったら、',
    '占いが正しければ、',
    '別の占い師によると、',
  ]) {
    expect(
      check(JSON.stringify({ say: 'あたしゃ占い師だよ。' + intro + 'ハナさんは人狼だったねえ' }), m, i),
    ).toBeNull()
  }
  expect(check('{"say":"占い師です。ハナさんは人狼でした"}', m, i)).toBeTruthy()
})

function play(seed: number, seats: number) {
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  const r = start(random, seats)
  const first = structuredClone(r.traits)
  for (let j = 0; j < 1000 && r.state.phase !== 'ended'; j++) {
    const now = Math.min(r.next ?? Infinity, deadline(r.state))
    const c = { now, random }
    apply(r, { type: 'tick' }, c)
    if (r.next !== undefined && r.next <= now && begin(r, c)) complete(r, { now: r.publish!, random })
  }
  expect(r.state.phase).toBe('ended')
  expect(r.traits).toEqual(first)
  return r
}

it('limits competing seers and false claimants throughout random games', async () => {
  await fc.assert(
    fc.property(fc.integer(), fc.constantFrom(6, 8, 10), (seed, seats) => {
      const r = play(seed, seats)
      const claims = r.state.claims
      expect(new Set(claims.filter((c) => c.role === 'seer').map((c) => c.from)).size).toBeLessThanOrEqual(3)
      for (const p of r.state.players) {
        const own = claims.filter((c) => c.from === p.id)
        expect(new Set(own.map((c) => c.role)).size).toBeLessThanOrEqual(1)
        for (const c of own.filter((c) => c.role !== p.role)) {
          expect(r.disguises?.[p.id]).toBe(c.role)
          expect(['werewolf', 'madman', 'villager']).toContain(p.role)
          if (p.role === 'villager') {
            expect(r.traits?.[p.id].bold).toBe(true)
            expect(c.role).toBe('knight')
            expect(c.result).toBeUndefined()
          }
        }
      }
    }),
    { numRuns: 35 },
  )
})

it('takes back a decoy declaration when a knight comes forward first', () => {
  const r = room('villager', 'knight')
  r.greeted = ['1']
  expect(begin(r, clock)!.i).toMatchObject({ kind: 'declare', role: 'knight' })
  say(r, '騎士です')
  expect(r.pending).toBeUndefined()
  expect(speak(r).kind).not.toBe('declare')
})
it('keeps a planned bluff where the role has more than one seat', () => {
  const r = room('madman', 'seer')
  r.state.settings.roles.seer = 2
  r.state.players[2].isNpc = true
  apply(r, { type: 'line', id: '2', text: '占い師です', claim: { role: 'seer' } }, clock)
  expect(intent(speaker(r), zero, false)).toMatchObject({
    kind: expect.stringMatching(/claim|declare/),
    role: 'seer',
  })
})

it('takes back a planned reading when the draw to counter fails, and keeps a drawn one', () => {
  for (const random of [high, zero]) {
    const r = room('madman', 'seer')
    r.greeted = ['1']
    expect(begin(r, clock)!.i).toMatchObject({ kind: 'claim', role: 'seer' })
    say(r, '占い師です', random)
    if (random === high) expect(r.pending).toBeUndefined()
    else expect(r.pending?.intent.kind).toBe('claim')
  }
})
it('remembers a counter when the rival adds a result', () => {
  const r = room('seer')
  say(r, '占い師です')
  say(r, 'ハナを占ったよ。人狼じゃなかった')
  expect(r.state.claims).toHaveLength(2)
  expect(intent(speaker(r), high, false)).toMatchObject({ kind: 'declare', role: 'seer' })
})

it('opens the first day with a harmless result as a real seer may, not only as a liar', () => {
  const r = room('seer')
  r.state.players[1].results = [{ day: 0, id: '2', wolf: false }]
  r.reportDraws![1] = 0.3
  expect(intent(speaker(r), zero, false)).toMatchObject({ kind: 'claim', wolf: false })
  r.traits![1] = quiet
  expect(intent(speaker(r), zero, false).kind).not.toBe('claim')
})

it.each(['knight', 'hunter'] as const)('lets a real %s come forward unasked now and then', (role) => {
  const r = room(role)
  r.reportDraws![1] = 0.1
  expect(intent(speaker(r), zero, false)).toMatchObject({ kind: 'declare', role })
  r.reportDraws![1] = 0.5
  expect(intent(speaker(r), zero, false).kind).not.toBe('declare')
})

it('drops a daydream when a newer line arrives, once', () => {
  const r = room()
  r.greeted = ['1']
  say(r, 'こわいよー')
  expect(begin(r, clock)!.i).toMatchObject({ daydream: true })
  say(r, '私は占い師です')
  expect(r.pending).toBeUndefined()
  expect(r.publish).toBeGreaterThanOrEqual(3001)
  expect(speak(r)).not.toHaveProperty('daydream')
  expect(r.daydreamed).toEqual(['1'])
})
it('speaks of a real one only against a rival', () => {
  const m = speaker(room('knight'))
  const i = { kind: 'declare', role: 'knight', name: '', fellow: false } as const
  expect(rejection('本物の騎士はぼくだぜ！', m, i)).toBeTruthy()
  expect(rejection('本物の騎士はぼくだぜ！', m, { ...i, name: 'こむぎ' })).toBeUndefined()
  expect(rejection('本物の騎士はぼくだぜ！', m, { ...i, name: 'こむぎ', fellow: true })).toBeTruthy()
  for (const [avatar] of personas.entries())
    for (const line of builtLines(i, { name: 'ソラ', avatar }))
      expect(rejection(line, m, i), line).toBeUndefined()
})

it('takes a daydream back after a claim by button too', () => {
  const r = room()
  r.greeted = ['1']
  say(r, 'こわいよー')
  expect(begin(r, clock)!.i).toMatchObject({ daydream: true })
  apply(r, { type: 'message', id: '0', message: { type: 'claim', role: 'seer' } }, clock)
  expect(r.state.claims).toHaveLength(1)
  expect(r.pending).toBeUndefined()
})
