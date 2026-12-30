import { expect, it } from 'vitest'
import * as fc from 'fast-check'
import { apply, begin, complete, mind, type Session } from '../application/director'
import { deadline } from '../application/room'
import { lobby, seat } from '../application/state'
import { schedule } from '../application/speakers'
import { nextOwed } from '../application/replies'
import { builtLines } from '../application/fallback'
import { check, rejection } from '../application/check'
import { prompt } from '../application/speech'
import { smalltalk, smalltalkReply } from '../domain/npc/smalltalk'
import { personas } from '../domain/npc/personas'
import { ROLE_IDS } from '../domain/game'
import { log } from '../domain/log'
import { preset } from '../shared/protocol'
import type { Intent } from '../domain/npc/mind'
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
}
const lines = [
  'おはよう！',
  'こわいよー',
  'だれが人狼かな？',
  '{a}さん、なんでだまってるの？',
  '{a}さんが怪しい',
  '{a}さんは人狼じゃないと思う',
  'ぼくじゃないよ！信じて',
  '{a}さんと{b}さん、どっちが怪しい？',
  '昨日の夜、こわい音がしたよ',
  'みんな静かだね',
  '{a}はうそをついてる気がする',
  'わかんないなー',
  '今日はだれに投票する？',
  '{a}さんに入れるね',
  '占い師さんいる？',
  'おなかすいた',
  '{a}さん、ありがとう',
  'えっ、どうして？',
  'それはちがうと思う',
  '{a}さん、占い師なの？',
  '作戦を考えようよ',
  'はははは',
]

const zero = () => 0
function chat(r: Session, text: string, now = 0, id = 'h', random = zero) {
  apply(r, { type: 'message', id, message: { type: 'chat', channel: 'public', text } }, { now, random })
  return r.state.log.at(-1)!.id
}
function speak(r: Session, now = 0) {
  const c = { now, random: zero }
  const j = begin(r, c)!
  complete(r, c, { kind: 'response', output: null })
  return j
}

function day(g: number) {
  const random = rng(g * 7919 + 13)
  const c = { now: 1e6, random }
  const state = lobby('てすと')
  state.settings = preset(8)
  state.players = [{ ...seat('h', 'こむぎ', 0), connected: true, isHost: true }]
  const r: Session = { state, game: '', counts: {}, hints: {} }
  for (const type of ['start', 'confirmRole'] as const)
    apply(r, { type: 'message', id: 'h', message: { type } }, c)
  while (r.state.phase !== 'day') {
    c.now = deadline(r.state)
    apply(r, { type: 'tick' }, c)
  }
  function turn() {
    c.now = Math.max(c.now, r.next!)
    expect(c.now).toBeLessThan(deadline(r.state))
    const j = begin(r, c)!
    c.now = Math.max(c.now, r.publish!)
    complete(r, c, { kind: 'response', output: null })
    return j
  }
  for (let n = 0; n < 3 + (g % 4); n++) turn()
  return { r, c, turn }
}

it.each(lines)('answers %s in all 40 games', (line) => {
  for (let g = 0; g < 40; g++) {
    const { r, c, turn } = day(g)
    const bots = r.state.players.filter((p) => p.isNpc && p.alive)
    const a = bots[g % bots.length]
    const text = line.replace('{a}', a.name).replace('{b}', bots[(g + 1) % bots.length].name)
    apply(r, { type: 'message', id: 'h', message: { type: 'chat', channel: 'public', text } }, c)
    const id = r.state.log.at(-1)!.id
    let job = turn()
    if (job.i.kind === 'claim') job = turn()
    expect(r.turns?.at(-1)?.answered, text + g).toBe(id)
    expect(job.m.owed).toEqual({ from: 'h', text, line: id })
    if (line.includes('{a}')) expect(job.m.view.you.id, text).toBe(a.id)
    if (/だれ|どっち/.test(line))
      expect(job.i).toMatchObject({ kind: 'answer', candidate: expect.any(String), source: text })
    else if (line.endsWith('が怪しい')) expect(job.i.kind).toBe('defend')
    else expect(job.i).toMatchObject({ kind: 'reply', source: text, name: 'こむぎ' })
    expect(nextOwed(r)).toBeUndefined()
  }
})

function room(): Session {
  const state = lobby('てすと')
  state.day = 1
  state.phase = 'day'
  state.endsAt = 180000
  state.players = ['まめ', 'あき', 'ゲン', 'ゲンタ', 'ムギ'].map((name, j) => ({
    ...seat(['h', 'b', 'g', 't', 'm'][j], name, j, j >= 2),
    role: 'villager' as const,
    connected: true,
  }))
  return { state, game: 'g', counts: {}, hints: {} }
}
it('skips human conversations and repeats, coalesces per speaker and keeps raw ids after projection', () => {
  const r = room()
  chat(r, 'あきさん、ありがとう')
  expect(nextOwed(r)).toBeUndefined()
  log(r.state, 'ひみつ', 'result', null, 'private', 'h')
  chat(r, 'どうしよう')
  const first = chat(r, 'ゲンタさん、元気？', 1, 'b')
  const second = chat(r, 'おはよう', 2)
  chat(r, 'おはよう！', 3)
  expect(speak(r).m.view.you.id).toBe('t')
  const restored = JSON.parse(JSON.stringify(r))
  expect(speak(restored).m.owed?.line).toBe(second)
  expect(
    mind(restored, r.state.players[2], 4)
      .turns?.filter((t) => !t.human)
      .map((t) => t.answered),
  ).toEqual([first, second])
  chat(restored, 'おはよう', 5)
  expect(nextOwed(restored)).toBeUndefined()
})
it.each([5000, 10000])(
  'drops a stale job once and keeps the publication time %i with a three second floor',
  (publish) => {
    const r = room()
    r.publish = publish
    begin(r, { now: 1000, random: zero })
    expect(r.pending).toBeDefined()
    const id = chat(r, 'やっほー', 4000)
    expect(r.pending).toBeUndefined()
    expect(r.publish).toBe(Math.max(publish, 7000))
    begin(r, { now: r.next!, random: zero })
    const job = r.pending!
    expect(job.answered).toBe(id)
    const later = chat(r, 'こわいよ', 6000)
    expect(r.pending).toBe(job)
    expect(r.publish).toBe(Math.max(publish, 7000))
    complete(r, { now: r.publish!, random: zero })
    expect(nextOwed(r)?.line).toBe(later)
  },
)
it('takes an ordinary turn after three replies then resumes', () => {
  const r = room()
  for (let n = 0; n < 4; n++) {
    chat(r, 'ムギさん、元気？' + n)
    const j = speak(r)
    expect(!!j.m.owed).toBe(n < 3)
  }
  expect(speak(r).m.owed?.text).toBe('ムギさん、元気？3')
})
it('uses one extension per speaker and ten shared lines', () => {
  const r = room()
  for (const p of r.state.players) r.counts[p.id] = personas[p.avatar].lines
  for (let n = 0; n < 13; n++) {
    chat(r, 'こんにちは' + n)
    expect(speak(r).i.kind).toBe('reply')
  }
  chat(r, 'やっほー')
  expect(r.next).toBeUndefined()
  expect(begin(r, { now: 0, random: zero })).toBeUndefined()
})

// Run both the preparation alarm and publication alarm, including during bursts.
function simulate(events: { at: number; text: string; id: string }[], random = zero) {
  const r = room()
  schedule(r, { now: 0, random })
  const latest = new Map<string, number>()
  function advance(until: number) {
    while ((r.pending ? r.publish : r.next)! <= until) {
      if (r.pending) complete(r, { now: r.publish!, random })
      else begin(r, { now: r.next!, random })
    }
  }
  for (const { at, text, id } of events) {
    advance(at)
    latest.set(id, chat(r, text, at, id, random))
  }
  advance(179999)
  return { r, latest }
}
it('answers while someone types every two seconds', () => {
  const { r } = simulate(Array.from({ length: 16 }, (_, n) => ({ at: n * 2000, text: 'ねえ' + n, id: 'h' })))
  expect(r.turns!.filter((t) => t.answered && t.at! <= 30000).length).toBeGreaterThanOrEqual(3)
  expect(nextOwed(r)).toBeUndefined()
})
it('answers the last line from each person through the last half minute, within the allowance', async () => {
  const event = fc.record({
    at: fc.integer({ min: 0, max: 150000 }),
    text: fc.oneof(fc.string({ maxLength: 25 }), fc.constantFrom(...lines)),
    id: fc.constantFrom('h', 'b'),
  })
  await fc.assert(
    fc.property(fc.array(event, { minLength: 1, maxLength: 24 }), fc.integer(), (items, seed) => {
      const events = items
        .sort((a, b) => a.at - b.at)
        .map((e, n) => ({ ...e, text: e.text.replace('{a}', 'ゲン').replace('{b}', 'ムギ') + n }))
      const { r, latest } = simulate(events, rng(seed))
      const left = r.state.players
        .filter((p) => p.isNpc)
        .map((p) => personas[p.avatar].lines + 1 - (r.counts[p.id] ?? 0))
      const spent = left.reduce((sum, n) => sum + Math.max(0, -n), 0)
      expect(spent).toBeLessThanOrEqual(10)
      if (spent === 10 && left.every((n) => n <= 0)) return
      for (const line of latest.values()) expect(r.turns?.some((t) => t.answered === line)).toBe(true)
      expect(nextOwed(r)).toBeUndefined()
    }),
  )
})

const examples: Record<keyof typeof smalltalk, string[]> = {
  greeting: ['おはよう！', 'やっほー', 'こんにちは'],
  fear: ['こわいよー', 'ドキドキする', '怖いな'],
  role: ['ムギさん、占い師なの？', '役職を教えて', 'ムギは人狼？'],
  silent: ['ムギさん、なんでだまってるの？', 'どうして黙ってるの', 'なんで話さないの？'],
  quiet: ['みんな静かだね', 'しーん', 'しずかだなあ'],
  denial: ['ぼくじゃないよ！信じて', 'やってない', '私じゃない'],
  thanks: ['ムギさん、ありがとう', 'さすがだね', '助かった！'],
  apology: ['ごめんね', 'すまん', 'すみません'],
  laughter: ['はははは', 'あはは', 'ふふふ'],
  rest: ['おなかすいた', '眠いなあ', 'おやつ食べたい'],
  unsure: ['わかんないなー', '分からない', 'むずかしいよ'],
  disagree: ['それはちがうと思う', '違うよ', '反対だよ'],
  why: ['えっ、どうして？', 'なぜ？', 'なんでそうなるの'],
  vote: ['ゲンさんに入れるね', 'ゲンに投票する', 'ゲンに一票'],
  doubt: ['ゲンはうそをついてる気がする', 'ゲンが怪しい', 'ゲンを疑ってる'],
  trust: ['ゲンさんは人狼じゃないと思う', 'ゲンさんを信じる', 'ゲンは味方だよ'],
  night: ['昨日の夜、こわい音がしたよ', '足音がした', '夜に影を見たよ'],
  seer: ['占い師さんいる？', 'うらないしはいますか', '占い師はだれ？'],
  plan: ['作戦を考えようよ', '相談しよう', 'さくせん会議だ'],
  question: ['好きな色は？', '元気？', '遊びに行く?'],
  statement: ['今日は晴れだね', '楽しいね', 'やったー'],
}
it.each(Object.entries(examples))('recognizes %s and rotates its wordings', (kind, samples) => {
  for (const text of samples) {
    const r = room()
    const m = mind(r, r.state.players[4], 1)
    m.turns = []
    for (let n = 0; n < 3; n++) {
      const i = smalltalkReply(m, { text, line: 1, from: 'h' }, zero)
      expect(i.wording, text).toBe('reply/' + kind + '/' + n)
      m.turns.push({ kind: 'reply', from: 'm', line: 2 + n, wording: i.wording })
    }
  }
})
it('checks every built-in wording and frame for all personas and roles', async () => {
  const r = room()
  const self = r.state.players[4]
  const m = mind(r, self, 1)
  const variants = Object.values(examples).flatMap(([text]) =>
    [0, 0.4, 0.9].map((value) => smalltalkReply(m, { text, line: 1, from: 'h' }, () => value)),
  )
  await fc.assert(
    fc.property(fc.constantFrom(...variants), (i) => {
      for (const [avatar] of personas.entries()) {
        for (const say of builtLines(i, { ...self, avatar })) {
          for (const role of ROLE_IDS) {
            m.view.you.role = role
            Object.assign(m.view.players[4], { role, avatar })
            const failure = rejection(say, m, i)
            if (failure) throw Error(say + ' ' + failure)
          }
        }
      }
    }),
    { examples: variants.map((i) => [i]), numRuns: variants.length + 1 },
  )
})
it('chooses the same duty, speaker and move under private role permutations', async () => {
  await fc.assert(
    fc.property(fc.constantFrom(...lines), fc.integer(), fc.boolean(), (line, seed, spent) => {
      const choices = ROLE_IDS.map((_, offset) => {
        const r = room()
        for (const [index, p] of r.state.players.entries()) {
          p.role = ROLE_IDS[(offset + index) % ROLE_IDS.length]
          if (spent) r.counts[p.id] = personas[p.avatar].lines + 1
        }
        chat(r, line.replace('{a}', 'ムギ').replace('{b}', 'ゲン'))
        const j = begin(r, { now: 1, random: rng(seed) })!
        return [j.m.view.you.id, j.i.kind, r.publish]
      })
      expect(new Set(choices.map((x) => x.join()))).toHaveLength(1)
    }),
  )
})
const reply: Intent = {
  kind: 'reply',
  name: 'まめ',
  source: 'ゲンを疑ってるよ',
  topic: 'どうしてかな',
  subject: 'g',
}
it('gives the model freedom, never a fallback script or a hint', () => {
  const r = room()
  chat(r, reply.source)
  const m = mind(r, r.state.players[4], 1)
  const messages = prompt(m, reply)
  const data = JSON.parse(messages[1].content)
  expect(data.返す発言).toBe(reply.source)
  expect(data.意図).not.toContain(reply.topic)
  expect(data.意図).toContain('ひみつ')
  expect(messages[0].content.length + messages[1].content.length).toBeLessThan(1600)
  for (const say of [
    'わからないなあ',
    'どうしてそう思ったの？',
    'ゲンさんが怪しいんだね',
    'ひみつだよ、ふふっ',
    'まめさん、疑ってないよ。落ち着いてね',
  ]) {
    expect(check(JSON.stringify({ say, suspect: 'ゲン' }), m, reply)).toEqual({ say, hint: undefined })
  }
})
it.each([
  'ゲンさんが怪しいよ',
  'ムギさんが怪しいんだね',
  'ゲンタもあやしい',
  'あの人は人狼だ',
  'ゲンを占ったよ',
  '占い結果は白だよ',
  'ゲンは人狼じゃなかった',
  'ゲンに入れたよ',
  '投票したよ',
  'ゲンを守ったよ',
  '昨夜ゲンをおそった',
  'ゲンの占い師の名乗りを信じるよ',
  'まめさんの名乗りを信じる',
  'ゲンが言ってたよ',
  '誰？どうして？',
  'ぼくは村人だよ',
  'ばか',
  'ゲンを疑ってるよ',
  'まめさんは疑ってないよ。ゲンが怪しいよ',
  'あ'.repeat(61),
])('refuses %s in a free reply', (say) => {
  const r = room()
  chat(r, reply.source)
  expect(rejection(say, mind(r, r.state.players[4], 1), reply)).toBeTruthy()
})

it('keeps an unrelated greeting owed when a report comes first', () => {
  const r = room()
  const p = r.state.players[4]
  p.role = 'seer'
  p.results = [{ id: 'g', day: 0, wolf: true }]
  const line = chat(r, 'ムギさん、おはよう！')
  expect(speak(r).i.kind).toBe('claim')
  expect(nextOwed(r)?.line).toBe(line)
  expect(speak(r).i).toMatchObject({ kind: 'reply', source: 'ムギさん、おはよう！' })
  expect(nextOwed(r)).toBeUndefined()
})
it('keeps a new question for the named speaker and excludes the previous speaker from ordinary draws', () => {
  const r = room()
  chat(r, 'ゲンさん、だれを信じる？')
  expect(speak(r).i).toMatchObject({ kind: 'answer', candidate: expect.any(String) })
  chat(r, 'わかんないよ')
  expect(speak(r).m.view.you.id).not.toBe('g')
  chat(r, 'ゲンタさん、占い師なの？')
  const j = speak(r)
  expect(j.m.view.you.id).toBe('t')
  expect(j.i).toMatchObject({ kind: 'reply', topic: expect.stringMatching(/ひみつ|ないしょ/) })
})
it('answers on the built-in clock even with no inference jobs', () => {
  const r = room()
  r.state.ai = 'resting'
  chat(r, 'ムギさん、こわいよ')
  expect(begin(r, { now: r.next!, random: zero })).toBeUndefined()
  expect(r.turns?.at(-1)).toMatchObject({ kind: 'reply', from: 'm', answered: 1 })
})

it('hands a named reply to someone with a line left when the shared pool is empty', () => {
  const r = room()
  for (const p of r.state.players) r.counts[p.id] = personas[p.avatar].lines + 1
  r.counts.m += 10
  r.counts.g--
  chat(r, 'ムギさん、ありがとう')
  const j = speak(r)
  expect(j.m.view.you.id).toBe('g')
  expect(j.i.kind).toBe('reply')
  expect(r.next).toBeUndefined()
})
it('accepts support only for an actual public claim and rejects repeated free replies', () => {
  const r = room()
  chat(r, '占い師です')
  chat(r, 'よろしくね')
  const say = 'まめさんの占い師の名乗りを信じるよ'
  const self = r.state.players[4]
  expect(rejection(say, mind(r, self, 1), reply)).toBeUndefined()
  expect(rejection('まめさんの騎士の名乗りを信じるよ', mind(r, self, 1), reply)).toBeTruthy()
  log(r.state, say, 'chat', self.id)
  expect(rejection(say, mind(r, self, 2), reply)).toBe('repeated')
})
