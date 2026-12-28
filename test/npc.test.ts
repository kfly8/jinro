import { expect, it, vi } from 'vitest'
import { lobby, seat, type State } from '../engine/state'
import { step } from '../engine/game'
import { check, prompt, fallback, personalities, requestBody } from '../server/npc/speech'
import { apply, begin, complete, mind as buildMind, speak, type Session } from '../server/npc/director'
import { decide, intent, suspicion, credibility, type Mind } from '../server/npc/strategy'
import { normalize, suggest } from '../server/passphrase'
import { join, parse } from '../server/validate'
import type { BudgetGuard } from '../server/budget'
import { ROLE_IDS, type RoleId } from '../shared/protocol'

function setup(role: RoleId = 'seer') {
  const s: State = lobby('ひみつのへや')
  s.day = 1
  s.phase = 'day'
  s.endsAt = 120000
  s.players = ([role, 'werewolf', 'villager', 'knight'] as RoleId[]).map((r, i) => ({
    ...seat(String(i), ['ソラ', 'あき', 'リク', 'カイ'][i], i, i !== 1),
    role: r,
    connected: true,
  }))
  return s
}
function mind(s: State): Mind {
  return buildMind({ state: s, game: 'g', hints: {}, counts: {} }, s.players[0], 1)
}
const zero = () => 0
const greet = { kind: 'greet' } as const
it('claims on the first wolf, otherwise waits for day two and votes on the reading', () => {
  const s = setup()
  s.players[0].results.push({ id: '2', day: 0, wolf: false })
  expect(intent(mind(s), zero, false)).toEqual(greet)
  s.day++
  expect(intent(mind(s), zero, false)).toMatchObject({ kind: 'claim', wolf: false })
  s.day = 1
  s.players[0].results.push({ id: '1', day: 1, wolf: true })
  expect(intent(mind(s), zero, false)).toMatchObject({ kind: 'claim', wolf: true })
  s.phase = 'vote'
  expect(decide(mind(s), zero)).toBe('1')
  s.phase = 'night'
  expect(decide(mind(s), zero)).toBe('3')
})
it('occasionally bluffs, avoids known allies, and nudges only eligible suspects', () => {
  const s = setup('werewolf')
  expect(intent(mind(s), zero, false)).toMatchObject({ kind: 'claim', role: 'seer' })
  expect(intent(mind(s), () => 0.9, false).kind).not.toBe('claim')
  const m = mind(s)
  const say = '話を聞きたいな'
  for (const suspect of ['ソラ', 'いない'])
    expect(check(JSON.stringify({ say, suspect }), m, greet)?.hint).toBeUndefined()
  m.hint = check(
    '```json\n' + JSON.stringify({ say, suspect: 'カイ', extra: true }) + '\n```',
    m,
    greet,
  )?.hint
  expect(suspicion(m, '3')).toBeGreaterThan(suspicion(m, '2'))
  s.phase = 'night'
  expect(decide(mind(s), zero)).toBe('2')
})
it('rejects malformed, unsafe or revealing speech', () => {
  const m = mind(setup())
  for (const say of [
    '',
    false,
    'hi',
    'あ'.repeat(61),
    '死ね',
    'バカだね',
    'ころす',
    '猫 https://example.com',
    '猫 www.example.jp',
    '私は占い師です',
    'うらないしです',
    'ひとつ\nふたつ',
  ])
    expect(check(JSON.stringify({ say }), m, greet), String(say)).toBeNull()
  expect(check('text', m, greet)).toBeNull()
  const claim = { kind: 'claim', name: 'あき', role: 'seer', wolf: true } as const
  expect(check('{"say":"占い師です。あきさんは人狼です"}', m, claim)).toBeTruthy()
  expect(check('{"say":"占い師です。あきさんは人狼じゃないよ"}', m, claim)).toBeNull()
  expect(personalities).toHaveLength(12)
  expect(new Set(personalities.map((_, i) => fallback(greet, i, zero))).size).toBe(12)
})
it('quotes only the last 20 public lines without the room or private details', () => {
  const s = setup()
  for (let i = 0; i < 24; i++)
    s.log.push({
      id: i,
      day: 1,
      phase: 'day',
      kind: 'chat',
      from: '1',
      text: '行' + i,
      channel: i === 23 ? 'wolves' : 'public',
    })
  const text = prompt(mind(s), greet)[1].content
  expect(JSON.parse(text).引用会話).toHaveLength(20)
  expect(text).not.toContain('行23')
  expect(text).not.toContain(s.passphrase)
  expect(text).not.toContain('占い師')
})
it('prefers a mentioned speaker and caps fallback turns at two each', () => {
  const r: Session = { state: setup(), game: 'game', hints: {}, counts: {} }
  const c = { now: 0, random: zero }
  r.state.ai = 'resting'
  apply(
    r,
    { type: 'message', id: '1', message: { type: 'chat', channel: 'public', text: 'カイさんは？' } },
    c,
  )
  for (let i = 0; i < 6; i++) {
    c.now += 4000
    expect(begin(r, c)).toBeUndefined()
    if (!i) expect(r.state.log.at(-1)?.from).toBe('3')
    if (i < 5) expect(r.next).toBe(c.now + 4000)
  }
  expect(r.next).toBeUndefined()
  expect(Object.values(r.counts)).toEqual([2, 2, 2])
})
it('reserves before inference, settles invalid answers too, and never retries', async () => {
  const r: Session = { state: setup(), game: 'game', hints: {}, counts: {} }
  const job = begin(r, { now: 1, random: zero })!
  const run = vi.fn(async () => ({ choices: [{ message: { content: 'bad' } }], usage: { neurons: 3.7 } }))
  const ai = { run } as unknown as Ai
  const reserve = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce('ticket')
  const settle = vi.fn()
  const guard = { reserve, settle } as unknown as DurableObjectStub<BudgetGuard>
  expect(await speak(job, ai, guard)).toEqual({ kind: 'budget' })
  expect(run).not.toHaveBeenCalled()
  expect(await speak(job, ai, guard)).toEqual({ kind: 'response', output: null })
  expect(run).toHaveBeenCalledTimes(1)
  expect(settle).toHaveBeenCalledWith('ticket', 3.7)
})
it('validates normalized passphrases and incoming frames', () => {
  expect(normalize(' Ａb・ｶﾞ ッツ　')).toBe('abがっつ')
  for (let i = 0; i < 100; i++) expect(join({ name: 'あき', passphrase: suggest() })).toBeTruthy()
  expect(join({ name: 'あき', passphrase: 'あ・・・' })).toBeNull()
  for (const input of [
    'bad',
    'null',
    '[]',
    '{"type":"tick"}',
    '{"type":"chat","channel":"private","text":"あ"}',
    '{"type":"settings","settings":{}}',
    '{"type":"claim","role":"__proto__"}',
    '{"type":"vote","playerId":7}',
  ])
    expect(parse(input)).toBeNull()
})
const clock = { now: 10, random: zero }
function report(s: State, from: string, playerId: string, isWolf: boolean) {
  return step(
    s,
    { type: 'message', id: from, message: { type: 'claim', role: 'seer', result: { playerId, isWolf } } },
    clock,
  ).state
}
function session(state = setup()): Session {
  return { state, hints: {}, counts: {}, game: 'g' }
}
it('records human results and changes votes, guard and speech without fixing every vote', () => {
  const s = report(setup('knight'), '1', '3', true)
  expect(s.claims).toEqual([{ day: 1, from: '1', role: 'seer', result: { playerId: '3', isWolf: true } }])
  expect(suspicion(mind(s), '3')).toBeGreaterThan(1)
  expect(intent(mind(s), zero, false)).toEqual({ kind: 'doubt', name: 'カイ' })
  s.phase = 'vote'
  expect(decide(mind(s), zero)).toBe('3')
  const rolls = [0, 0.99, 0]
  expect(decide(mind(s), () => rolls.shift()!)).toBe('2')
  s.phase = 'night'
  expect(decide(mind(s), zero)).toBe('1')
  const clear = report(setup('knight'), '1', '3', false)
  expect(suspicion(mind(clear), '3')).toBeLessThan(0)
  clear.phase = 'night'
  expect(decide(mind(clear), zero)).toBe('1')
  const liar = report(setup('knight'), '1', '0', true)
  liar.phase = 'night'
  expect(decide(mind(liar), zero)).not.toBe('1')
})
it('discounts rivals, rejects contradictions and only uses the public timing of departures', () => {
  const s = report(setup('villager'), '1', '3', true)
  const weight = (state: State) => credibility(mind(state), state.claims[0])
  const base = weight(s)
  expect(weight(report(s, '2', '3', false))).toBeLessThan(base)
  expect(weight(report(s, '1', '3', false))).toBe(0)
  s.players[1].alive = false
  s.players[1].left = { day: 1, cause: 'attacked' }
  expect(weight(s)).toBeGreaterThan(base)
  const before = mind(s)
  s.players[1].left.cause = 'cursed'
  expect(mind(s)).toEqual(before)
  const rival = report(setup(), '1', '3', true)
  expect(weight(rival)).toBe(0)
  expect(suspicion(mind(rival), '1')).toBeGreaterThan(1)
  rival.players[0].role = 'medium'
  rival.players[0].results = [{ id: '3', wolf: false, day: 1 }]
  expect(weight(rival)).toBe(0)
})
it.each(['0', '1'])('wolves counter a truthful accusation of pack member %s', (id) => {
  const s = report(setup('werewolf'), '3', id, true)
  expect(intent(mind(s), zero, false)).toEqual({ kind: 'doubt', name: 'カイ' })
  s.phase = 'night'
  expect(decide(mind(s), zero)).toBe('3')
  s.phase = 'vote'
  expect(decide(mind(s), zero)).toBe('3')
})
it('caps human chip influence and ignores NPC, stale, private and ambiguous messages', () => {
  const s = setup('villager')
  const chat = (text: string, from = '1') =>
    s.log.push({ id: s.log.length, channel: 'public', day: 1, phase: 'day', kind: 'chat', from, text })
  const score = () => suspicion(mind(s), '2')
  chat('リクがあやしい', '0')
  chat('リクがあやしいとは思わない')
  chat('リクがあやしい')
  s.log.at(-1)!.channel = 'wolves'
  expect(score()).toBe(0)
  chat('リクがあやしい')
  const n = score()
  expect(n).toBeGreaterThan(0)
  for (let i = 0; i < 10; i++) chat('リクさんが怪しい！')
  expect(score()).toBe(n)
  chat('リクを信じる')
  expect(score()).toBeLessThan(0)
  s.day++
  expect(score()).toBe(0)
})
it('stores NPC claims and keeps false readings consistent across days', () => {
  const r = session(setup('madman'))
  for (let day = 1; day <= 4; day++) {
    r.state.day = day
    r.preferred = '0'
    r.counts = {}
    const job = begin(r, clock)!
    if (day <= 3) expect(job.i.kind).toBe('claim')
    complete(r, clock, { kind: 'response', output: null })
  }
  expect(r.state.claims.map((c) => c.result?.playerId)).toEqual(['1', '2', '3'])
  expect(r.state.claims.filter((c) => c.result?.isWolf)).toHaveLength(1)
  expect(r.state.claims[0]).toMatchObject({ from: '0', day: 1, role: 'seer' })
})
it('uses identical speech checks across all roles while keeping teammates out of hints', () => {
  for (const [say, allowed] of [
    ['わたしは占い師', false],
    ['ぼくが人狼', false],
    ['占い師です', false],
    ['実は、ハンターだよ', false],
    ['人狼は誰だろう？', true],
    ['あきさんは人狼です', true],
    ['占い師の話を聞こう', true],
    ['私は人狼を探してる', true],
  ] as const) {
    const outputs = ROLE_IDS.map((role) =>
      check(JSON.stringify({ say, suspect: 'あき' }), mind(setup(role)), greet),
    )
    expect(new Set(outputs.map((o) => JSON.stringify(o))).size).toBe(1)
    expect(!!outputs[0], say).toBe(allowed)
  }
  const r = session(setup('werewolf'))
  begin(r, clock)
  complete(r, clock, { kind: 'response', output: { say: '話そうよ', hint: '1' } })
  expect(r.hints).toEqual({})
})
it('sends compact Japanese direction, persona, public history and no private readings', () => {
  const s = report(setup('medium'), '1', '2', true)
  s.day = 2
  s.players[3].alive = false
  s.players[3].left = { day: 1, cause: 'attacked' }
  s.lastVote = { day: 1, round: 1, votes: [{ from: '0', to: '1' }], exiled: null }
  const body = requestBody(mind(s), { kind: 'doubt', name: 'リク' })
  const data = JSON.parse(body.messages[1].content)
  expect(data.意図).toContain('リク')
  expect(data.意図).not.toContain('doubt')
  expect(data.退場).toEqual(['カイ:1日目夜'])
  expect(data.前回投票).toContain('ソラ→あき')
  expect(data.宣言[0]).toContain('あき「占い師：リクは人狼')
  expect(body.messages[0].content).toContain('繰り返さない')
  expect(personalities.every((p) => p.name && p.tone && p.examples.length === 2)).toBe(true)
  s.players[0].results.push({ id: '1', wolf: true, day: 1 })
  expect(requestBody(mind(s), { kind: 'doubt', name: 'リク' })).toEqual(body)
  expect(body.messages.reduce((n, m) => n + m.content.length, 0)).toBeLessThan(800)
})
function nextDay(r: Session) {
  r.state.phase = 'morning'
  r.state.endsAt = clock.now
  r.state.day++
  apply(r, { type: 'tick' }, clock)
}
it('falls back on errors, resets the streak on bad output, and retries after a day of rest', async () => {
  const r = session()
  const first = begin(r, clock)!
  const failed = await speak(
    first,
    {
      run: async () => {
        throw Error('timeout')
      },
    } as unknown as Ai,
    { reserve: async () => 'ticket' } as unknown as DurableObjectStub<BudgetGuard>,
  )
  expect(failed.kind).toBe('failure')
  complete(r, clock, failed)
  expect(r.state.ai).toBe('on')
  expect(r.state.log.at(-1)?.text).toBeTruthy()
  begin(r, clock)
  complete(r, clock, { kind: 'response', output: null })
  expect(r.failures).toBe(0)
  for (let i = 1; i <= 3; i++) {
    expect(begin(r, clock)).toBeTruthy()
    complete(r, clock, { kind: 'failure' })
    expect(r.state.ai).toBe(i === 3 ? 'resting' : 'on')
  }
  expect(begin(r, { ...clock, now: r.publish! })).toBeUndefined()
  nextDay(r)
  expect(r.state.ai).toBe('on')
  expect(begin(r, clock)).toBeTruthy()
  complete(r, clock, { kind: 'response', output: { say: 'おはよう', hint: undefined } })
  expect(r.state.log.at(-1)?.text).toBe('おはよう')
  expect(r.failures).toBe(0)
})
it('keeps budget refusal across days and clears it on rematch', () => {
  const r = session()
  begin(r, clock)
  complete(r, clock, { kind: 'budget' })
  nextDay(r)
  expect(r.state.ai).toBe('resting')
  expect(begin(r, { ...clock, now: r.publish! })).toBeUndefined()
  r.state.phase = 'ended'
  r.state.players[1].isHost = true
  apply(r, { type: 'message', id: '1', message: { type: 'rematch' } }, clock)
  apply(r, { type: 'message', id: '1', message: { type: 'start' } }, clock)
  expect(r.exhausted).toBe(false)
  expect(r.state.ai).toBe('on')
})
it('uses built-ins when disconnected even if the next call was already scheduled', () => {
  const r = session()
  nextDay(r)
  r.state.players[1].connected = false
  expect(begin(r, { ...clock, now: r.next! })).toBeUndefined()
  expect(r.next).toBe(r.publish)
  expect(begin(r, { ...clock, now: r.next! })).toBeUndefined()
  expect(r.state.log.at(-1)?.text).toBeTruthy()
  r.state.players[1].connected = true
  expect(begin(r, { ...clock, now: r.next! })).toBeTruthy()
})
it('uses a human reading in actual precommitted NPC votes and supports a cleared player', () => {
  const r = session(report(setup('villager'), '1', '3', true))
  apply(r, { type: 'message', id: '1', message: { type: 'readyToVote', ready: true } }, clock)
  expect(r.state.phase).toBe('vote')
  expect(r.state.players[0].choice).toBe('3')
  const cleared = report(setup('villager'), '1', '3', false)
  expect(intent(mind(cleared), zero, false)).toEqual({ kind: 'support', name: 'カイ' })
})
it('checks the subject of a spoken result and accepts the same claim for every role', () => {
  const i = { kind: 'claim', name: 'あき', role: 'seer', wolf: true } as const
  for (const role of ROLE_IDS) {
    const m = mind(setup(role))
    expect(check('{"say":"占い師です。あきさんは人狼でした"}', m, i)).toBeTruthy()
    expect(check('{"say":"占い師です。あきさん、カイさんは人狼です"}', m, i)).toBeNull()
  }
})

it('rejects support-style paraphrases and ten-character echoes of the question being answered', () => {
  const s = setup('villager')
  const question = 'ソラさん、昨日の投票についてどう思う？'
  s.log.push(
    { id: 1, day: 1, phase: 'day', channel: 'public', kind: 'chat', from: '1', text: question },
    {
      id: 2,
      day: 1,
      phase: 'day',
      channel: 'public',
      kind: 'chat',
      from: '3',
      text: 'みんなの意見がそれぞれ違うね',
    },
  )
  const m = mind(s)
  const answer = { kind: 'answer', name: 'あき' } as const
  const checkLine = (say: string) => check(JSON.stringify({ say }), m, answer)
  expect(checkLine('なるほど、とのことだね')).toBeNull()
  expect(checkLine('「' + question + '」だね')).toBeNull()
  expect(checkLine('うーん…' + question.slice(5, 15) + 'だよね')).toBeNull()
  expect(checkLine('うーん…' + question.slice(5, 14) + 'だよね')).toBeTruthy()
  expect(checkLine('みんなの意見がそれぞれ違うね')).toBeTruthy()
  expect(checkLine('票が割れたのが気になるなあ')).toBeTruthy()
  expect(prompt(m, answer)[0].content).toContain('友だち')
})
it.each(['villager', 'werewolf', 'madman', 'seer'] as const)(
  'usually pushes back on a fresh accusation as %s and never supports the accuser',
  (role) => {
    const s = setup(role)
    s.log.push({ id: 1, day: 1, phase: 'day', channel: 'public', kind: 'chat', from: '0', text: 'おはよう' })
    const accused = report(s, '3', '0', true)
    const m = mind(accused)
    let pushes = 0
    for (let n = 0; n < 100; n++) {
      const i = intent(m, () => n / 100, true)
      if (i.kind === 'defend' || (i.kind === 'doubt' && i.name === 'カイ')) pushes++
      expect(i).not.toEqual({ kind: 'support', name: 'カイ' })
    }
    expect(pushes).toBeGreaterThanOrEqual(80)
    expect(intent(m, zero, true)).toEqual({ kind: 'doubt', name: 'カイ' })
    expect(intent(m, () => 0.6, true)).toEqual({ kind: 'defend' })
    accused.day++
    accused.players[0].results.push({ id: '3', wolf: false, day: 1 })
    expect(intent(mind(accused), zero, true)).not.toEqual({ kind: 'support', name: 'カイ' })
  },
)

it.each([
  ['です', true],
  ['だったよ！', true],
  ['だぞ', true],
  ['でした。', true],
  ['ではございません', false],
  ['ではありませんでした', false],
  ['じゃないよ', false],
  ['ではなかったです', false],
  ['でない', false],
  ['じゃありません', false],
  ['ですか？', null],
  ['じゃない？', null],
  ['ではありませんか', null],
  ['じゃないかも', null],
  ['とは限らない', null],
  ['かも', null],
  ['だと思う', null],
  ['…', null],
  ['と違う', null],
  ['とちがうよ', null],
  ['ではあります', null],
  ['だよ。いや、違う', null],
] as const)('accepts only an unambiguous reading for 人狼%s', (ending, expected) => {
  const m = mind(setup('seer'))
  const raw = JSON.stringify({ say: '占い師です。あきさんは人狼' + ending })
  for (const wolf of [true, false]) {
    expect(Boolean(check(raw, m, { kind: 'claim', name: 'あき', role: 'seer', wolf }))).toBe(wolf === expected)
  }
})

it.each([
  ['ソラはどう思う？', 'え、ソラは どう思う！って？', false],
  ['ソラ、どうだ？', 'ソラどうだって？', false],
  ['ソラ、どう？', 'ソラどうって？', true],
] as const)('checks whole short echoes of %s without punctuation', (text, say, accepted) => {
  const s = setup('villager')
  s.log.push({ id: 1, day: 1, phase: 'day', channel: 'public', kind: 'chat', from: '1', text })
  expect(Boolean(check(JSON.stringify({ say }), mind(s), { kind: 'answer', name: 'あき' }))).toBe(accepted)
})
