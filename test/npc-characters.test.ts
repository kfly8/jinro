import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { apply, begin, complete, mind, type Session } from '../application/director'
import { charactersOf } from '../application/session'
import { evidence, scores, total } from '../domain/npc/evidence'
import { deadline } from '../application/room'
import { lobby, seat } from '../application/state'
import { enterPhase } from '../application/phases'
import { project } from '../application/view'
import { check, rejection } from '../application/check'
import { builtLines } from '../application/fallback'
import { prompt } from '../application/speech'
import { nextOwed } from '../application/replies'
import { preset, type Phase, type RoleId } from '../shared/protocol'
import {
  characterIds,
  characters,
  dealCharacters,
  disguise,
  type Character,
  type Disguise,
} from '../domain/npc/characters'
import { decide } from '../domain/npc/strategy'
import { assess, intent } from '../domain/npc/intent'
import { question } from '../domain/npc/questions'
import { discussion } from '../domain/npc/conversation'
import { listeners } from '../domain/npc/defence'
import { credibility } from '../domain/npc/credibility'
import { personas } from '../domain/npc/personas'
import { smalltalkReply } from '../domain/npc/smalltalk'

const zero = () => 0
const high = () => 0.999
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
    characters: { 1: 'star' },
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

it('repeats no character before all of them are out', async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 26 }),
      fc.array(fc.nat(999), { minLength: 1, maxLength: 24 }),
      (count, draws) => {
        let n = 0
        const dealt = dealCharacters(count, () => draws[n++ % draws.length] / 1000)
        expect(dealt).toHaveLength(count)
        for (let i = 0; i < count; i += characterIds.length) {
          const deck = dealt.slice(i, i + characterIds.length)
          expect(new Set(deck).size).toBe(deck.length)
        }
      },
    ),
  )
})

it('keeps the table average that the game was balanced with', () => {
  const all: Character[] = Object.values(characters)
  const mean = (value: (c: Character) => number) => all.reduce((sum, c) => sum + value(c), 0) / all.length
  expect(mean((c) => c.claims.counter)).toBeCloseTo(0.43, 1)
  expect(mean((c) => c.claims.opening)).toBeCloseTo(0.28, 1)
  expect(mean((c) => c.claims.clear)).toBeCloseTo(0.45, 1)
  expect(mean((c) => c.claims.volunteer)).toBeCloseTo(0.09, 1)
  expect(mean((c) => c.lies.werewolf)).toBeCloseTo(0.13, 1)
  expect(mean((c) => c.lies.madman)).toBeCloseTo(0.5, 1)
  expect(mean((c) => c.lies.villager)).toBeCloseTo(0.06, 1)
  expect(mean((c) => c.trust)).toBeCloseTo(1, 1)
  expect(mean((c) => c.defence)).toBeCloseTo(0, 1)
  expect(mean((c) => c.hunch)).toBeCloseTo(0.3, 1)
})

it('deals characters before consulting any role or avatar', () => {
  const r = start()
  const draw = () => {
    let n = 0
    return () => ((n++ * 37) % 100) / 100
  }
  enterPhase(r, r.state, { now: 1, random: draw() })
  const original = structuredClone(r.characters)
  const bots = r.state.players.slice(1)
  for (const p of bots) {
    p.role = 'villager'
    p.avatar = 0
  }
  enterPhase(r, r.state, { now: 1, random: draw() })
  expect(r.characters).toEqual(original)
  expect(Object.keys(original!)).toHaveLength(bots.length)
  expect(original).not.toHaveProperty('h')
})

it('keeps characters across mornings and rerolls on rematch', () => {
  const r = start()
  const first = structuredClone(r.characters)
  for (const phase of ['night', 'day', 'vote', 'day', 'ended'] as const) {
    r.state.phase = phase
    enterPhase(r, r.state, { now: 1, random: high })
    expect(r.characters).toEqual(first)
  }
  for (const type of ['rematch', 'start'] as const)
    apply(r, { type: 'message', id: 'h', message: { type } }, { now: 1, random: high })
  expect(Object.values(r.characters!)).toEqual(dealCharacters(7, high))
  expect(r.characters).not.toEqual(first)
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
      const view = project(r.state, id, 1, charactersOf(r))
      for (const p of old.players) expect(p).not.toHaveProperty('character')
      if (phase !== 'ended') expect(view).toStrictEqual(old)
      for (const p of view.players) {
        if (p.isNpc && phase === 'ended')
          expect(p.character).toStrictEqual({
            name: '目立ちたがり',
            kana: 'めだちたがり',
            habit: '真っ先に名乗りたがる',
          })
        else expect(p).not.toHaveProperty('character')
      }
    }
  }
})

it.each(['seer', 'medium', 'knight', 'hunter'] as const)(
  'draws a single counter per rival %s claim',
  (role) => {
    for (const t of ['star', 'careful'] as const) {
      const r = room(role)
      r.characters![1] = t
      if (role === 'seer') r.state.players[1].results = [{ day: 0, id: '2', wolf: false }]
      const names = { seer: '占い師', medium: '霊媒師', knight: '騎士', hunter: 'ハンター' }
      say(r, '私は' + names[role] + 'です', () => 0.5)
      for (const random of [zero, high]) {
        const i = intent(speaker(r), random, false)
        expect(['claim', 'declare'].includes(i.kind)).toBe(t === 'star')
        if (t === 'star' && role === 'seer') expect(i.kind).toBe('claim')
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
  r.characters![1] = 'careful'
  for (const random of [zero, high]) expect(intent(speaker(r), random, true).kind).not.toBe('claim')
  q.wolf = true
  expect(intent(speaker(r), high, false)).toMatchObject({ kind: 'claim', wolf: true })
})

it('reports a wolf it had no turn for ahead of a new result and still answers the person', () => {
  const r = room('seer')
  r.characters![1] = 'careful'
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

it('bluffs as often as the character does and picks only available roles', () => {
  const roles = preset(8).roles
  const { boaster, honest } = characters
  for (const role of ['werewolf', 'madman', 'villager'] as const) {
    const draw = () => (boaster.lies[role] + honest.lies[role]) / 2
    expect(disguise(boaster, role, roles, draw)).toBeDefined()
    expect(disguise(honest, role, roles, draw)).toBeUndefined()
  }
  expect(disguise(honest, 'werewolf', roles, zero)).toBeUndefined()
  expect(disguise(boaster, 'villager', { ...roles, knight: 0 }, zero)).toBeUndefined()
  for (const role of ['seer', 'medium', 'knight', 'hunter'] as const) {
    const only = { ...roles, seer: 0, medium: 0, knight: 0, hunter: 0, [role]: 1 }
    expect(disguise(boaster, 'madman', only, zero)).toBe(role)
  }
})

it('makes a doubter hard and a kind one easy to convince', () => {
  const r = room()
  const claim = { from: '0', day: 1, role: 'seer' as const, result: { playerId: '2', isWolf: true } }
  r.state.claims.push(claim)
  const trust = () => credibility(speaker(r), claim)
  const convinced = () => listeners(r.state.players, 'bare', () => 0.35, charactersOf(r))
  r.characters![1] = 'doubter'
  expect(trust()).toBeLessThan(1)
  expect(convinced()).toEqual([])
  r.characters![1] = 'kind'
  expect(trust()).toBeGreaterThan(1)
  expect(convinced()).toEqual(['1'])
})

it('turns a doubt back on its author only as a fighter, and never on a fellow wolf', () => {
  const r = room()
  say(r, 'ソラがあやしいと思う', high)
  expect(intent(speaker(r), zero, false)).toMatchObject({ kind: 'defend' })
  expect(intent(speaker(r), zero, false)).not.toHaveProperty('candidate')
  r.characters![1] = 'fighter'
  const m = speaker(r)
  const i = intent(m, zero, false)
  expect(i).toMatchObject({ kind: 'defend', candidate: 'こむぎ', reasonKind: 'doubtedMe' })
  const self = m.view.players[1]
  for (const avatar of personas.keys()) {
    self.avatar = avatar
    for (const draw of [zero, high]) {
      const back = intent(m, draw, false)
      for (const line of builtLines(back, self)) expect(rejection(line, m, back), line).toBeUndefined()
    }
  }
  expect(prompt(m, i)[1].content).toContain('こむぎさんを疑い返す')
  for (const say of [
    'こむぎさん、私を疑ったんだね。',
    'ちがうよ！こむぎさん、ぼくを疑ってるの？',
    'こむぎさんはぼくを疑っているんだね。',
    '私を疑ったこむぎさんを信じるよ。',
    'ちがうよ。ぼくはこむぎさんに疑われて悲しいよ。',
    'ぼくがあやしいって？こむぎさん、ちがうよ。',
    'ちがうよ。ぼくを疑ったこむぎさんは候補から外すよ。',
    'ちがうよ。ぼくを疑ってきたこむぎさんを候補にしないよ。',
    'ちがうよ。ぼくを疑ってきたこむぎさんが気になるけど、ぼくがあやしいかも。',
    'ちがうよ。ぼくを疑ってきたこむぎさんが気になるけど、ぼくとこむぎさんがあやしいかも。',
    'ぼくはこむぎさんを疑うよ。',
  ])
    expect(rejection(say, m, i), say).toBeDefined()
  for (const say of [
    'ちがうぞ！ぼくを疑ってきたこむぎさんこそあやしいぜ！',
    'ぼくじゃない！疑ってきたこむぎさんが気になるぞ',
    'ちがうよ。自分を疑ってきたこむぎさんを、こむぎさんを疑うよ。',
    'ちがうよ。ぼくを疑ってきたこむぎさんこそ、あやしいかもね。',
  ])
    expect(rejection(say, m, i), say).toBeUndefined()
  // A name may be a part of 「わたし」.
  m.view.players.find((p) => p.name === 'こむぎ')!.name = 'たし'
  const other = { ...i, candidate: 'たし' } as typeof i
  const back = 'ちがうよ。自分を疑ってきたたしさんが気になる'
  expect(rejection(back + '。', m, other)).toBeUndefined()
  expect(rejection(back + 'けど、わたしがあやしいかも。', m, other)).toBeDefined()
  expect(speak(r)).toMatchObject({ kind: 'defend', candidate: 'こむぎ' })
  expect(r.history![1].said[1]).toBe('0')
  r.state.players[0].role = r.state.players[1].role = 'werewolf'
  say(r, 'ソラはうそをついてる', high)
  expect(intent(speaker(r), zero, false)).not.toHaveProperty('candidate')
})

it('goes along with a person as a follower and against the crowd as a contrary one', () => {
  const r = room()
  say(r, 'ハナがあやしいと思う', high)
  const value = (id: 'star' | 'follower' | 'contrary') => {
    r.characters![1] = id
    return total(evidence(speaker(r)).get('2'))
  }
  expect(value('follower')).toBeGreaterThan(value('star') + 1)
  expect(value('contrary')).toBeLessThan(0)
  r.characters![1] = 'follower'
  expect(assess(speaker(r)).top).toMatchObject({ p: { id: '2' }, why: 'こむぎさんも疑っている' })
  // Being trusted is no reason to be doubted.
  const kind = room()
  say(kind, 'ハナを信じる', high)
  kind.characters![1] = 'contrary'
  expect(total(evidence(speaker(kind)).get('2'))).toBe(0)
})

it('follows the latest public doubt, however private its own knowledge', () => {
  const r = room('seer')
  r.characters![1] = 'follower'
  const line = (id: number, from: string, target: string) => {
    r.state.log.push({ id, kind: 'chat', channel: 'public', phase: 'day', day: 1, from, text: 'うーん' })
    ;(r.turns ??= []).push({ line: id, from, kind: 'conclude', target, why: 'ただの勘' })
  }
  line(1, '3', '2')
  line(2, '3', '4')
  const facts = () => evidence(speaker(r))
  const doubt = (id: string) =>
    facts()
      .get(id)!
      .filter((x) => x.public && x.kind === 'doubter')
  expect(doubt('2')).toEqual([])
  expect(doubt('4')).toMatchObject([{ weight: 1.2, reason: 'ゲンさんも疑っている' }])
  // A known wolf leads nobody, but the public side stays the same for every role.
  const before = scores(facts())
  r.state.players[1].results = [{ id: '3', day: 0, wolf: true }]
  expect(doubt('4')).toHaveLength(1)
  expect(scores(facts())).toEqual(before)
  expect(total(facts().get('4'))).toBeLessThan(0.1)
  r.state.players[1].results = []
  // Speaking up for the target takes the doubt back.
  r.turns!.push({ line: 2, from: '3', kind: 'object', name: 'アオ' })
  expect(doubt('4')).toEqual([])
  r.turns!.pop()
  r.defences = [{ id: '4', line: 3, convinced: ['1'] }]
  r.state.log.push({
    id: 3,
    kind: 'chat',
    channel: 'public',
    phase: 'day',
    day: 1,
    from: '4',
    text: 'ちがう',
  })
  expect(doubt('4')).toMatchObject([{ weight: 0.4 }])
})

it('does not turn on a person it knows to be innocent', () => {
  const r = room('seer')
  r.characters![1] = 'fighter'
  r.state.players[1].results = [{ id: '0', day: 0, wolf: false }]
  r.state.claims.push({ day: 1, from: '1', role: 'seer', result: { playerId: '0', isWolf: false } })
  say(r, 'ソラがあやしいと思う', high)
  const i = intent(speaker(r), zero, false)
  expect(i.kind).toBe('defend')
  expect(i).not.toHaveProperty('candidate')
})

it('votes for the wolf it found rather than for the one it doubted back', () => {
  const r = room('seer')
  r.characters![1] = 'fighter'
  r.state.players[1].results = [{ id: '6', day: 0, wolf: true }]
  say(r, 'ソラがあやしいと思う', high)
  expect(speak(r)).toMatchObject({ kind: 'defend', candidate: 'こむぎ' })
  r.state.phase = 'vote'
  for (const draw of [0, 0.3, 0.6, 0.9]) expect(decide(speaker(r), () => draw)).toBe('6')
})

it('sides with a talker as a kind one, but never with its own suspect', () => {
  const r = room()
  say(r, 'ハナがあやしいと思う', high)
  // Somebody has already reacted to the line.
  const line = r.state.log.at(-1)!.id + 1
  r.state.log.push({
    id: line,
    kind: 'chat',
    channel: 'public',
    phase: 'day',
    day: 1,
    from: '3',
    text: 'なるほど',
  })
  r.turns = [{ line, from: '3', kind: 'react', name: 'こむぎ' }]
  const talk = (id: 'star' | 'kind', hunch?: string) => {
    r.characters![1] = id
    return intent({ ...speaker(r), owed: undefined, hunch }, high, false)
  }
  const side = { kind: 'support', name: 'こむぎ' }
  expect(talk('star')).not.toMatchObject(side)
  expect(talk('kind')).toMatchObject(side)
  expect(talk('kind', '0')).not.toMatchObject(side)
})

it('asks about itself in the first person', () => {
  const r = room()
  say(r, 'ソラがあやしいと思う', high)
  const m = { ...speaker(r), owed: undefined }
  const { intent: i } = question(m, discussion(m))!
  expect(i).toMatchObject({ topic: 'why', question: 'ソラさんの名前を出したのはどうして？' })
  const first = personas[m.view.players[1].avatar].first
  expect(prompt(m, i)[0].content + prompt(m, i)[1].content).not.toContain('ソラさんの名前')
  for (const line of builtLines(i, m.view.players[1])) {
    expect(line).toContain(first + 'の名前を出した')
    expect(rejection(line, m, i), line).toBeUndefined()
  }
  expect(rejection('こむぎさん、なぜソラさんを候補に挙げたの？', m, i)).toBe('ownName')
  // 「あたしゃ」 already holds a particle.
  r.state.players[1].avatar = personas.findIndex((p) => p.first === 'あたしゃ')
  const again = { ...speaker(r), owed: undefined }
  expect(question(again, discussion(again))!.intent.spoken).toBe('あたしの名前を出したのはどうして？')
})

it('keeps the name of its own character to itself', () => {
  const m = speaker(room())
  const i = { kind: 'greet' } as const
  expect(rejection('目立ちたがりだから、先に話すね！', m, i)).toBe('ownCharacter')
  expect(rejection('さあ、話そう！', m, i)).toBeUndefined()
  for (const c of Object.values(characters)) {
    m.character = c
    expect(rejection('じつは' + c.kana + 'だよ！', m, i)).toBe('ownCharacter')
  }
  m.character = characters.fighter
  expect(rejection('ぼくは負けず嫌いだよ！', m, i)).toBe('ownCharacter')
  m.character = characters.kind
  expect(rejection('ぼくはお人好しだよ！', m, i)).toBe('ownCharacter')
  m.character = characters.detective
  for (const say of ['ぼくはめいたんていだよ！', 'ぼくは名 探偵だよ！'])
    expect(rejection(say, m, i)).toBe('ownCharacter')
})

it('asks before it doubts as a listener and doubts before it asks as a detective', () => {
  const r = room()
  r.state.day = 2
  r.state.log.push({
    id: 1,
    kind: 'chat',
    channel: 'public',
    phase: 'day',
    day: 2,
    from: '2',
    text: 'うーん',
  })
  r.state.claims.push({ day: 1, from: '3', role: 'seer', result: { playerId: '2', isWolf: true } })
  const kind = (id: 'star' | 'listener' | 'detective') => {
    r.characters![1] = id
    return intent(speaker(r), high, false).kind
  }
  // A person who has not spoken is worth a question to anybody.
  expect([kind('star'), kind('listener'), kind('detective')]).toEqual(['ask', 'ask', 'doubt'])
  for (const p of r.state.players) p.isNpc = true
  expect([kind('star'), kind('listener'), kind('detective')]).toEqual(['doubt', 'ask', 'doubt'])
})

it('gives games dealt before the characters the nearest one', () => {
  const r = room()
  delete r.characters
  r.traits = { 1: { outgoing: false, bold: true, wary: true, playful: true } }
  expect(speaker(r).character).toBe(characters.boaster)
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
  Object.assign(wolves.characters!, { 6: 'star', 7: 'star' })
  say(wolves, '私は占い師です')
  expect(Object.keys(wolves.counters!)).toHaveLength(1)
  // The result that follows draws nobody else.
  say(wolves, 'ハナを占ったよ。人狼じゃなかった')
  expect(wolves.state.claims).toHaveLength(2)
  expect(Object.keys(wolves.counters!)).toHaveLength(1)
  const pack = room('madman')
  pack.state.players[6].isNpc = pack.state.players[7].isNpc = true
  pack.characters![7] = 'star'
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
  r.characters![6] = 'careful'
  const target = () => decide(mind(r, r.state.players[6], 1), zero)
  expect(target()).not.toBe('1')
  r.state.claims.push({ day: 1, from: '1', role: 'knight' })
  expect(target()).toBe('1')
  r.characters![1] = 'careful'
  delete r.disguises
  expect(target()).toBe('1')
})

it('never lets a decoy counter a knight or offer a reading', () => {
  const r = room('villager', 'knight')
  expect(intent(speaker(r), zero, false)).toMatchObject({ kind: 'declare', role: 'knight' })
  say(r, '騎士です')
  expect(['claim', 'declare']).not.toContain(intent(speaker(r), zero, false).kind)
})

it('answers at once, never as if it had not listened, and keeps the prompt short', () => {
  const r = room()
  say(r, 'おなかすいた')
  const m = speaker(r)
  const i = speak(r)
  if (i.kind !== 'reply') throw Error()
  expect(r.state.log.at(-1)?.text).toContain(i.topic)
  expect(r.state.log.at(-1)?.text).not.toContain('ぼーっと')
  expect(nextOwed(r)).toBeUndefined()
  expect(check(JSON.stringify({ say: 'ごめん、ぼーっとしてた！' + i.topic }), m, i)).toBeNull()
  const messages = prompt(m, i)
  expect(JSON.parse(messages[1].content).性格).toContain('目立ちたがり')
  expect(messages.map((x) => x.content).join('').length).toBeLessThan(1600)
})

it('keeps the bluff plan, private role and other traits out of a full prompt', () => {
  const r = room('madman', 'seer')
  const i = {
    kind: 'reply',
    name: 'こむぎ',
    source: 'おはよう'.repeat(20),
    topic: 'やっほー',
  } as const
  for (let id = 1; id <= 20; id++)
    r.state.log.push({ id, kind: 'chat', channel: 'public', phase: 'day', day: 1, from: '0', text: i.source })
  const messages = prompt(speaker(r), i)
  expect(messages.map((x) => x.content).join('').length).toBeLessThan(1600)
  r.state.players[1].role = 'villager'
  r.characters![2] = 'careful'
  delete r.disguises
  expect(prompt(speaker(r), i)).toEqual(messages)
  delete r.characters
  expect(JSON.parse(prompt(speaker(r), i)[1].content)).not.toHaveProperty('性格')
})

it('checks every voice in casual replies', () => {
  const r = room()
  const m = speaker(r)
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
        for (const say of builtLines(i, self)) expect(rejection(say, m, i), say).toBeUndefined()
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
  const first = structuredClone(r.characters)
  for (let j = 0; j < 1000 && r.state.phase !== 'ended'; j++) {
    const now = Math.min(r.next ?? Infinity, deadline(r.state))
    const c = { now, random }
    apply(r, { type: 'tick' }, c)
    if (r.next !== undefined && r.next <= now && begin(r, c)) complete(r, { now: r.publish!, random })
  }
  expect(r.state.phase).toBe('ended')
  expect(r.characters).toEqual(first)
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
            expect(characters[r.characters![p.id]].lies.villager).toBeGreaterThan(0)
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
  r.characters![1] = 'careful'
  expect(intent(speaker(r), zero, false).kind).not.toBe('claim')
})

it.each(['knight', 'hunter'] as const)('lets a real %s come forward unasked now and then', (role) => {
  const r = room(role)
  r.reportDraws![1] = 0.1
  expect(intent(speaker(r), zero, false)).toMatchObject({ kind: 'declare', role })
  r.reportDraws![1] = 0.5
  expect(intent(speaker(r), zero, false).kind).not.toBe('declare')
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
