import { speak } from '../server/ai'
import { npcNames } from '../application/players'
import { expect, it, vi } from 'vitest'
import { lobby, seat, type State } from '../application/state'
import { personas } from '../domain/npc/personas'
import { voiced } from '../domain/npc/voice'
import { step } from '../application/room'
import { check, prompt, fallback, requestBody } from '../application/speech'
import { apply, begin, complete, mind as buildMind, type Session } from '../application/director'
import { question } from '../domain/npc/questions'
import { discussion, opinion } from '../domain/npc/conversation'
import { evidence, publicReason, suspicion } from '../domain/npc/evidence'
import { decide, gut } from '../domain/npc/strategy'
import { credibility } from '../domain/npc/credibility'
import { freshAccuser } from '../domain/npc/mentions'
import { intent } from '../domain/npc/intent'
import type { Intent, Mind } from '../domain/npc/mind'
import { normalize } from '../application/passphrase'
import { suggest } from '../server/passphrase'
import { join, parse } from '../application/validate'
import type { BudgetGuard } from '../server/budget'
import { faces } from '../components/entry-form'
import { woodcuts } from '../components/woodcuts'
import { AVATAR_COUNT, NAME_MAX, ROLE_IDS, type RoleId } from '../shared/protocol'

function setup(role: RoleId = 'seer') {
  const s: State = lobby('ひみつのへや')
  s.day = 1
  s.phase = 'day'
  s.endsAt = 120000
  s.players = ([role, 'werewolf', 'villager', 'knight'] as RoleId[]).map((r, i) => ({
    ...seat(String(i), i === 1 ? 'あき' : npcNames[i], i, i !== 1),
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
  chatLine(s, 'おはよう')
  expect(intent(mind(s), zero, false)).toMatchObject({ kind: 'claim', role: 'seer' })
  expect(intent(mind(s), () => 0.9, false).kind).not.toBe('claim')
  chatLine(s, 'ココさんが怪しい', '2')
  const m = mind(s)
  const say = '話を聞きたいな'
  for (const suspect of ['ソラ', 'いない'])
    expect(check(JSON.stringify({ say, suspect }), m, greet)?.hint).toBeUndefined()
  m.hint = check(
    '```json\n' +
      JSON.stringify({ say: 'ゲンさん、ココさんへの票を見よう', suspect: 'ココ', extra: true }) +
      '\n```',
    m,
    { kind: 'react', name: 'ゲン', source: 'ココさんが怪しい', topic: 'ココさんへの票を見よう' },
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
})
it('checks the barking voice as strictly as the others', () => {
  const m = mind(setup('villager'))
  for (const say of ['占い師だワン！', '占い師ワン！', 'わたしは占い師だワン！', 'わたしは占い師ワン！'])
    expect(check(JSON.stringify({ say }), m, greet), say).toBeNull()
  const guess = { kind: 'conclude', name: 'あき', why: gut } as const
  expect(check('{"say":"ただの勘だけど、わたしはあきさんだと思うワン！"}', m, guess)).toBeTruthy()
  expect(check('{"say":"あきさん、ワンさんに一票。ただの勘。"}', m, guess)).toBeNull()
})
it.each([
  ['おら', 'だべ'],
  ['うち', 'っす'],
  ['アタイ', 'にゃ'],
])('checks role claims and hunches in the voice of %s', (first, ending) => {
  const m = mind(setup('villager'))
  for (const say of [`占い師${ending}！`, `${first}は占い師${ending}！`, `${first}の役職は占い師。`])
    expect(check(JSON.stringify({ say }), m, greet), say).toBeNull()
  const guess = { kind: 'conclude', name: 'あき', why: gut } as const
  const say = `ただの勘だけど、${first}はあきさん${ending}！`
  expect(check(JSON.stringify({ say }), m, guess)).toBeTruthy()
  expect(check(JSON.stringify({ say: 'さっき笑った。' + say }), m, guess)).toBeNull()
})
it('allows うち meaning among', () => {
  expect(check('{"say":"3人のうち、占い師だったのはだれっすか？"}', mind(setup()), greet)).toBeTruthy()
  expect(check('{"say":"3人のうち占い師だったのはだれっすか？"}', mind(setup()), greet)).toBeTruthy()
  expect(check('{"say":"リスのうちは占い師っす！"}', mind(setup()), greet)).toBeNull()
})
it('has a name, voice, woodcut and label for every avatar', () => {
  expect(npcNames).toHaveLength(AVATAR_COUNT)
  expect(new Set(npcNames).size).toBe(AVATAR_COUNT)
  expect(personas).toHaveLength(AVATAR_COUNT)
  expect(faces).toHaveLength(AVATAR_COUNT)
  expect(woodcuts.match(/id="face-\d+"/g)).toEqual(npcNames.map((_, i) => `id="face-${i}"`))
  expect(new Set(personas.map((_, i) => fallback(greet, { name: 'ソラ', avatar: i }, zero))).size).toBe(
    AVATAR_COUNT,
  )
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
it('prefers a mentioned speaker and keeps the hello outside regular turns', () => {
  const r: Session = { state: setup(), game: 'game', hints: {}, counts: {} }
  const c = { now: 0, random: zero }
  r.state.ai = 'resting'
  apply(
    r,
    { type: 'message', id: '1', message: { type: 'chat', channel: 'public', text: 'ココさんは？' } },
    c,
  )
  for (let i = 0; i < 7; i++) {
    c.now += 4000
    expect(begin(r, c)).toBeUndefined()
    if (!i) expect(r.state.log.at(-1)?.from).toBe('3')
    if (i < 6) expect(r.next).toBe(c.now + 4000)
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
  expect(s.claims).toEqual([
    { day: 1, from: '1', role: 'seer', result: { playerId: '3', isWolf: true }, line: expect.any(Number) },
  ])
  expect(suspicion(mind(s), '3')).toBeGreaterThan(1)
  expect(intent(mind(s), zero, false)).toMatchObject({
    kind: 'react',
    name: 'あき',
    reactionKind: 'readWolf',
  })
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
  expect(intent(mind(s), zero, false)).toMatchObject(
    id === '0' ? { kind: 'defend' } : { kind: 'declare', name: 'ココ', role: 'seer' },
  )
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
  chat('ゲンがあやしい', '0')
  chat('ゲンがあやしいとは思わない')
  chat('ゲンがあやしい')
  s.log.at(-1)!.channel = 'wolves'
  expect(score()).toBe(0)
  chat('ゲンがあやしい')
  const n = score()
  expect(n).toBeGreaterThan(0)
  for (let i = 0; i < 10; i++) chat('ゲンさんが怪しい！')
  expect(score()).toBe(n)
  chat('ゲンを信じる')
  expect(score()).toBeLessThan(0)
  s.day++
  expect(score()).toBe(0)
})
it('stores NPC claims and keeps false readings consistent across days', () => {
  const r = session(setup('madman'))
  chatLine(r.state, 'おはよう', '2')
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
    ['あきさんは人狼です', false],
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
  const body = requestBody(mind(s), { kind: 'doubt', name: 'ゲン', why: '占い師に人狼と言われた' })
  const data = JSON.parse(body.messages[1].content)
  expect(data.意図).toContain('ゲン')
  expect(data.意図).not.toContain('doubt')
  expect(data.退場).toEqual(['ココ:1日目夜'])
  expect(data.前回投票).toContain('ソラ→あき')
  expect(data.宣言[0]).toContain('あき「占い師：ゲンは人狼')
  expect(body.messages[0].content).toContain('くり返さない')
  expect(personas.every((p) => p.who && p.style && p.examples.length === 2)).toBe(true)
  s.players[0].results.push({ id: '1', wolf: true, day: 1 })
  expect(requestBody(mind(s), { kind: 'doubt', name: 'ゲン', why: '占い師に人狼と言われた' })).toEqual(body)
  expect(body.messages.reduce((n, m) => n + m.content.length, 0)).toBeLessThan(1600)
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
  expect(r.greeted).toEqual([])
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
  const ask = intent(mind(cleared), zero, false)
  expect(ask).toMatchObject({ kind: 'react', name: 'あき', reactionKind: 'readClear' })
  chatLine(cleared, 'あきさんを信じる', '3')
  cleared.players[3].isNpc = false
  const turns = [{ kind: 'react' as const, line: 2, from: '0', about: ask.about }]
  chatLine(cleared, 'なるほど', '0')
  expect(intent({ ...mind(cleared), turns }, zero, true)).toMatchObject({ kind: 'support', name: 'ココ' })
})
it('checks the subject of a spoken result and accepts the same claim for every role', () => {
  const i = { kind: 'claim', name: 'あき', role: 'seer', wolf: true } as const
  for (const role of ROLE_IDS) {
    const m = mind(setup(role))
    expect(check('{"say":"占い師です。あきさんは人狼でした"}', m, i)).toBeTruthy()
    expect(check('{"say":"占い師です。あきさん、ココさんは人狼です"}', m, i)).toBeNull()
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
  expect(prompt(m, answer)[0].content).toContain('仲間うち')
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
      if (i.kind === 'claim' || i.kind === 'defend' || (i.kind === 'doubt' && i.name === 'ココ')) pushes++
      expect(i).not.toEqual({ kind: 'support', name: 'ココ' })
    }
    expect(pushes).toBeGreaterThanOrEqual(80)
    expect(intent(m, () => 0.3, true)).toEqual({ kind: 'defend' })
    expect(intent(m, () => 0.6, true)).toEqual({ kind: 'defend' })
    accused.day++
    accused.players[0].results.push({ id: '3', wolf: false, day: 1 })
    expect(intent(mind(accused), zero, true)).not.toEqual({ kind: 'support', name: 'ココ' })
  },
)

it.each([
  ...[
    'だぜ',
    'だったぞ',
    'だったのじゃ',
    'じゃ',
    'じゃのう',
    'だったのだ',
    'なのだ',
    'さ',
    'ですわ',
    'でしたわ',
    'であります',
    'ですぅ',
    'だなあ',
    'だねえ',
    'だったよ♪',
  ].map((e) => [e, true] as const),
  ...[
    'じゃない',
    'じゃなかったぞ',
    'ではないのじゃ',
    'じゃないのだ',
    'じゃなかったさ',
    'ではありませんでしたわ',
    'じゃなかったよ♪',
  ].map((e) => [e, false] as const),
  ['だったりして', null],
  ['じゃろう', null],
  ['じゃないかな', null],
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
    expect(Boolean(check(raw, m, { kind: 'claim', name: 'あき', role: 'seer', wolf }))).toBe(
      wolf === expected,
    )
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

it('checks every built-in line with a maximum-length name', () => {
  const name = 'あ'.repeat(NAME_MAX)
  const m = mind(setup())
  for (const [avatar, { built, voice }] of personas.entries()) {
    expect(fallback({ kind: 'hello' }, { name: npcNames[avatar] + 'ん', avatar }, zero)).toContain(
      npcNames[avatar] + 'ん',
    )
    for (const kind of [
      'hello',
      'greet',
      'defend',
      'answer',
      'support',
      'doubt',
      'ask',
      'react',
      'conclude',
    ] as const) {
      const why = '占い師に人狼と言われた'
      const question = name + 'さんを占ったのはどうして？'
      const topic = name + 'さんに票が行くか注目だね'
      const i: Intent =
        kind === 'ask'
          ? { kind, name, question, topic: 'claim', key: '' }
          : kind === 'react'
            ? { kind, name, topic, source: '答え' }
            : kind === 'doubt' || kind === 'conclude'
              ? { kind, name, why }
              : kind === 'support' || kind === 'answer'
                ? { kind, name }
                : { kind }
      built[kind].forEach((template, index, lines) => {
        const say = fallback(i, { name: npcNames[avatar], avatar }, () => index / lines.length)
        m.view.players[0].name = npcNames[avatar]
        expect(say).toBe(
          template
            .replace('{me}', npcNames[avatar])
            .replace('{n}', name + 'さん')
            .replace('{why}', why)
            .replace('{question}', question)
            .replace(
              '{topic}',
              voice.once && template.includes(voice.once) ? voiced(topic, {}) : voiced(topic, voice),
            ),
        )
        expect(check(JSON.stringify({ say }), m, i), say).toBeTruthy()
      })
    }
    for (const role of ['seer', 'medium'] as const) {
      for (const wolf of [true, false]) {
        const i = { kind: 'claim', name, role, wolf } as const
        const say = fallback(i, { name: npcNames[avatar], avatar }, zero)
        const raw = JSON.stringify({ say })
        expect(check(raw, m, i), say).toBeTruthy()
        expect(check(raw, m, { ...i, wolf: !wolf }), say).toBeNull()
        expect(check(raw, m, greet), say).toBeNull()
      }
    }
  }
})

it('rejects bare and first-person role claims in every voice', () => {
  const m = mind(setup())
  for (const first of ['', ...personas.map((p) => p.first + 'は')]) {
    for (const ending of ['だぜ', 'じゃ', 'なのだ', 'であります', 'ですわ', 'ですぅ', 'さ']) {
      const say = first.replace('{me}', 'モカ') + '村人' + ending
      expect(check(JSON.stringify({ say }), m, greet), say).toBeNull()
    }
  }
})

it('greets once each before discussion, independently of role, without costing a claim', () => {
  for (const role of ROLE_IDS) {
    const r = session(setup(role))
    r.state.players[0].results = [{ day: 1, id: '1', wolf: true }]
    for (const avatar of [5, 7, 8]) {
      const p = seat(String(avatar), npcNames[avatar], avatar, true)
      p.alive = avatar !== 5
      r.state.players.push(p)
    }
    for (const id of ['0', '7']) {
      expect(begin(r, clock)).toMatchObject({ i: { kind: 'hello' }, m: { view: { you: { id } } } })
      complete(r, clock)
    }
    expect(r.greeted).toEqual(['0', '7'])
    expect(r.counts).toEqual({})
    const job = begin(r, clock)!
    expect(job.i.kind).not.toBe('hello')
    if (role === 'seer') expect(job.i.kind).toBe('claim')
    complete(r, clock)
  }
  const r = session()
  nextDay(r)
  expect(begin(r, clock)!.i.kind).not.toBe('hello')
})

it('weights by remaining lines and stops at each persona’s daily allowance', () => {
  const r = session()
  r.state.day = 2
  for (const [index, avatar] of [
    [0, 4],
    [2, 2],
    [3, 1],
  ]) {
    Object.assign(r.state.players[index], { avatar, name: npcNames[avatar] })
  }
  const turn = (random: number) => {
    const job = begin(r, { ...clock, random: () => random })!
    complete(r, clock)
    return job.m.view.you.id
  }
  expect(turn(0.51)).toBe('3')
  expect(turn(0.55)).toBe('2')
  for (let n = 0; n < 4; n++) turn(0)
  expect(r.counts).toEqual({ 0: 1, 2: 2, 3: 3 })
  expect(r.next).toBeUndefined()
  apply(
    r,
    { type: 'message', id: '1', message: { type: 'chat', channel: 'public', text: 'リクさん？' } },
    clock,
  )
  expect(r.next).toBeDefined()
  expect(turn(0)).toBe('0')
  expect(r.next).toBeUndefined()
})

it('lets a quiet seer answer a new accusation and still report', () => {
  for (const first of ['claim', 'defend']) {
    const r = session()
    r.state.day = 2
    Object.assign(r.state.players[0], {
      avatar: 11,
      name: 'ハナ',
      results: [{ day: 1, id: '1', wolf: true }],
    })
    r.counts = { 2: 2, 3: 2 }
    const accuse = () =>
      apply(
        r,
        {
          type: 'message',
          id: '1',
          message: {
            type: 'claim',
            role: 'seer',
            result: { playerId: '0', isWolf: true },
          },
        },
        clock,
      )
    if (first === 'defend') accuse()
    expect(begin(r, clock)!.i.kind).toBe(first === 'claim' ? 'claim' : 'defend')
    complete(r, clock)
    if (first === 'claim') accuse()
    expect(r.next).toBeDefined()
    r.preferred = '0'
    expect(begin(r, clock)!.i.kind).toBe(first === 'claim' ? 'doubt' : 'claim')
    complete(r, clock)
    for (let n = 0; n < (first === 'claim' ? 1 : 2); n++) {
      expect(begin(r, clock)!.i.about).toBeTruthy()
      complete(r, clock)
      expect(r.counts['0']).toBe(2)
    }
    expect(r.next).toBeUndefined()
  }
})

it('omits empty facts and drops oldest conversation first under the combined budget', () => {
  const s = setup()
  expect(Object.keys(JSON.parse(prompt(mind(s), greet)[1].content))).toEqual([
    '名前',
    '人物',
    '一人称',
    '口調',
    '例',
    '長さ',
    '意図',
    '今回の話し方',
    '日',
    '生存者',
  ])
  for (let id = 0; id < 20; id++)
    s.log.push({
      id,
      day: 1,
      phase: 'day',
      kind: 'chat',
      channel: 'public',
      from: '1',
      text: '話'.repeat(75) + id,
    })
  const messages = prompt(mind(s), greet)
  expect(messages[0].content.length + messages[1].content.length).toBeLessThan(1600)
  const history = JSON.parse(messages[1].content).引用会話
  expect(history.length).toBeLessThan(20)
  expect(history.at(-1)).toMatch(/話19$/)
})
it.each([
  ['人狼だったんだよ。', true],
  ['人狼だったであります！', true],
  ['人狼だったですぅ…！', true],
  ['人狼だったべ。', true],
  ['人狼っす！', true],
  ['人狼にゃ。', true],
  ['人狼じゃないだべ。', false],
  ['人狼ではないっす！', false],
  ['人狼じゃないにゃ。', false],
  ['人狼だったかも', null],
  ['人狼だったりして？', null],
  ['人狼じゃなかったですぅ…', false],
])('reads the result in a characterful ending: %s', (ending, wolf) => {
  const m = mind(setup())
  const say = 'わたしは占い師ですぅ。あきさんは' + ending
  const passes = (w: boolean) =>
    !!check(JSON.stringify({ say, suspect: '' }), m, { kind: 'claim', role: 'seer', name: 'あき', wolf: w })
  expect(passes(true)).toBe(wolf === true)
  expect(passes(false)).toBe(wolf === false)
})
it('treats only a claim about this player as a new accusation', () => {
  const r = session()
  r.state.day = 2
  const claim = (playerId: string) =>
    apply(
      r,
      {
        type: 'message',
        id: '1',
        message: { type: 'claim', role: 'seer', result: { playerId, isWolf: true } },
      },
      clock,
    )
  // Private lines shift the ids that a player sees.
  for (const id of ['1', '2', '3'])
    r.state.log.push({
      ...r.state.log[0],
      id: r.state.log.length + 1,
      day: 2,
      phase: 'day',
      kind: 'chat',
      text: 'ひみつ',
      from: id,
      channel: 'wolves',
    })
  const fresh = () => freshAccuser(r.state, '0')
  claim('0')
  expect(fresh()).toBe('1')
  apply(r, { type: 'line', id: '0', text: 'ちがうよ' }, clock)
  expect(fresh()).toBeUndefined()
  expect(buildMind(r, r.state.players[0], 1).accuser).toBeUndefined()
  claim('2')
  expect(fresh()).toBeUndefined()
})
it.each([
  ['……村人だ……', false],
  ['……占い師だ…', false],
  ['わしは占い師じゃな。', false],
  ['……村人だなあ。', false],
  ['……おれは村人……', false],
  ['人狼さがしを始めよう！', true],
  ['わしは人狼じゃ。', false],
  ['わしは人狼じゃないぞ。', true],
  ['わしは人狼じゃありませんぞ。', true],
])('tells a role claim from a denial: %s', (say, allowed) => {
  expect(!!check(JSON.stringify({ say, suspect: '' }), mind(setup()), { kind: 'defend' })).toBe(allowed)
})
it.each(['werewolf', 'madman'] as const)('lets an accused %s bluff on its second turn, once', (role) => {
  const s = report(setup(role), '1', '0', true)
  expect(intent(mind(s), zero, true)).toMatchObject({ kind: 'claim' })
  s.log.push({
    id: 900,
    phase: 'day',
    day: s.day,
    kind: 'chat',
    from: '0',
    text: 'ちがうよ',
    channel: 'public',
  })
  expect(intent(mind(s), zero, true)).toMatchObject({ kind: 'claim', role: 'seer' })
  s.claims.push({ from: '0', day: s.day, role: 'seer', result: { playerId: '2', isWolf: false } })
  expect(intent(mind(s), zero, true).kind).not.toBe('claim')
})
it('requires a name in an introduction', () => {
  const m = mind(setup())
  expect(check('{"say":"みんな、よろしくね！"}', m, { kind: 'hello' })).toBeNull()
  expect(check('{"say":"ソラだぜ、よろしくな！"}', m, { kind: 'hello' })).toBeTruthy()
})
it('does not introduce an NPC that has already spoken', () => {
  const r = session()
  r.state.players.forEach((p) => (p.avatar = p.id === '0' ? 1 : 2))
  r.counts = { 0: 1 }
  expect(begin(r, clock)!.i.kind).not.toBe('hello')
})

function chatLine(s: State, text: string, from = '1') {
  s.log.push({ id: s.log.length + 1, day: s.day, phase: 'day', kind: 'chat', channel: 'public', from, text })
}

it('reads opinions within a line without turning questions or negations into accusations', () => {
  for (const text of [
    'ねえ、ゲンちゃんが怪しいと思うよ！',
    'ぼくはゲンさんが人狼だと思う',
    'ゲンくんはうそをついてる',
    'そうだね。ゲンはあやしい。',
  ])
    expect(opinion(text, 'ゲン'), text).toBe(1)
  for (const text of ['ゲンくんは白だよ', 'わたしはゲンちゃんを信じる', 'ゲンさんは違うと思う'])
    expect(opinion(text, 'ゲン'), text).toBe(-1)
  for (const text of [
    'ゲンさんが怪しい？',
    'ゲンってうそじゃない',
    'ゲンが人狼だと思う？',
    'ゲンは怪しいとは思わない',
    'ゲン、ココが怪しい',
    'ゲンは怪しくない',
  ])
    expect(opinion(text, 'ゲン'), text).toBeLessThanOrEqual(0)
  const pair = [{ name: 'ゲン' }, { name: 'ゲンタ' }, { name: 'ケンゲン' }]
  expect(opinion('ゲンタが怪しい', 'ゲンタ', pair)).toBe(1)
  expect(opinion('ケンゲンが怪しい', 'ゲン', pair)).toBe(0)
})

it('uses only independent, capped NPC doubts and late minority silence', () => {
  const s = setup('villager')
  chatLine(s, 'ゲンが怪しい', '3')
  chatLine(s, 'こんにちは', '0')
  const m = mind(s)
  m.turns = ['3', '4', '5'].map((from) => ({ kind: 'doubt', name: 'ゲン', from, line: 1 }))
  expect(suspicion(m, '2')).toBe(0)
  m.view.now = 115000
  expect(suspicion(m, '2')).toBe(0)
  chatLine(s, 'こんにちは')
  const later = mind(s)
  expect(suspicion(later, '2')).toBe(0)
  later.view.now = 115000
  expect(suspicion(later, '2')).toBeCloseTo(0.06)
  chatLine(s, 'ゲンは怪しい')
  const biased = mind(s)
  expect(suspicion({ ...biased, turns: m.turns }, '2')).toBeCloseTo(0.43)
  chatLine(s, 'おはよう', '2')
  expect(suspicion(buildMind(session(s), s.players[0], 115000), '2')).toBeCloseTo(0.35)
})

it('preserves public reasons across roles and precommits only a fitting public vote reason', () => {
  const explanations = ROLE_IDS.map((role) => {
    const s = report(setup(role), '1', '3', true)
    s.players[0].results = role === 'seer' ? [{ id: '3', day: 1, wolf: false }] : []
    const r = session(s)
    const facts = evidence(mind(s))
    const visible = [...facts].map(([id, items]) => [id, items.filter((e) => e.public)])
    apply(r, { type: 'message', id: '1', message: { type: 'readyToVote', ready: true } }, clock)
    const target = r.state.players[0].choice!
    const expected = publicReason(facts.get(target)) ?? '勘で選んだ'
    expect(r.reasons?.['0']).toBe(expected)
    apply(r, { type: 'tick' }, { ...clock, now: r.state.endsAt! })
    const vote = r.state.lastVote!.votes.find((t) => t.from === '0')!
    expect(vote).toMatchObject({ to: target, reason: expected })
    if (target === '3') expect(vote.reason).toBe('あきさんの占いで人狼と出た')
    for (const t of r.state.lastVote!.votes) {
      if (t.from === '1') expect(t.reason).toBeUndefined()
      else expect(t.reason).toMatch(/^.{1,24}$/u)
    }
    return visible
  })
  expect(new Set(explanations.map((x) => JSON.stringify(x))).size).toBe(1)
  const s = setup('seer')
  s.players[0].results = [{ id: '1', day: 1, wolf: true }]
  const r = session(s)
  apply(r, { type: 'message', id: '1', message: { type: 'readyToVote', ready: true } }, clock)
  expect(r.state.players[0].choice).toBe('1')
  expect(r.reasons?.['0']).toBe('勘で選んだ')
})

it('connects an earlier exile to a medium report, without confusing it with a night departure', () => {
  const s = setup('villager')
  s.day = 3
  s.players[3].alive = false
  s.players[3].left = { cause: 'exiled', day: 1 }
  s.claims = [{ day: 2, from: '1', role: 'medium', result: { playerId: '3', isWolf: true } }]
  const m = mind(s)
  m.votes = [{ day: 1, round: 1, exiled: '3', votes: [{ from: '2', to: '3' }] }]
  expect(suspicion(m, '2')).toBeLessThan(0)
  s.claims[0].result!.isWolf = false
  expect(publicReason(evidence(m).get('2'))).toBe('霊媒師が人狼じゃないと見たココさんに投票した')
})

it('asks a human once, waits, reacts to the actual answer, then narrows down', () => {
  const r = session(setup('villager'))
  r.state.day = 2
  r.state.lastVote = { day: 1, round: 1, exiled: null, votes: [{ from: '1', to: '2' }] }
  const first = begin(r, clock)!
  expect(first.i).toMatchObject({
    kind: 'ask',
    name: 'あき',
    question: 'きのうゲンさんに入れたのはどうして？',
  })
  complete(r, clock)
  const next = intent(buildMind(r, r.state.players[2], 1), zero, false)
  expect(next).not.toMatchObject({ kind: 'ask', name: 'あき' })
  const source = 'わたしはゲンくんが怪しいと思う'
  apply(r, { type: 'message', id: '1', message: { type: 'chat', channel: 'public', text: source } }, clock)
  const m = buildMind(r, r.state.players[0], 1)
  const reaction = intent(m, zero, true)
  expect(reaction).toMatchObject({ kind: 'react', name: 'あき', source })
  expect(JSON.parse(prompt(m, reaction)[1].content).返す発言).toBe(source)
  for (const suspect of ['ゲン', 'あき', 'ココ']) {
    const raw = JSON.stringify({
      say: reaction.kind === 'react' ? 'あきさん、' + reaction.topic : '',
      suspect,
    })
    expect(check(raw, m, reaction)?.hint).toBe(
      suspect === 'ゲン' ? '2' : suspect === 'あき' ? '1' : undefined,
    )
    expect(check(raw, m, greet)?.hint).toBeUndefined()
  }
  chatLine(r.state, 'なるほど', '0')
  expect(intent(buildMind(r, r.state.players[0], 1), zero, true)).not.toMatchObject({
    kind: 'ask',
    name: 'あき',
    topic: 'vote',
  })
  const end = buildMind(r, r.state.players[0], 115000)
  expect(intent(end, zero, true)).toMatchObject({
    kind: 'conclude',
    name: 'ゲン',
    why: 'あきさんも疑っている',
  })
})

it('allows one direct human question after the regular allowance', () => {
  const r = session(setup('villager'))
  r.counts = { 0: 2, 2: 2, 3: 2 }
  const ask = () =>
    apply(
      r,
      {
        type: 'message',
        id: '1',
        message: { type: 'chat', channel: 'public', text: 'ソラさん、どう思う？' },
      },
      clock,
    )
  ask()
  expect(begin(r, clock)?.i).toMatchObject({ kind: 'answer', name: 'あき' })
  complete(r, clock)
  ask()
  expect(begin(r, clock)).toBeUndefined()
})

it('rejects invented speech and off-target suspicion', () => {
  const s = setup('villager')
  const raw = (say: string) => JSON.stringify({ say })
  for (const line of [
    'ゲンさんのはなし、いいね',
    'ゲンの話は筋が通る',
    'ゲンくんが言ってたよ',
    'ゲンちゃんの意見に賛成',
    'ゲンに賛成だよ',
    'ココがあやしい',
    'あやしいのはココさん',
  ])
    expect(check(raw(line), mind(s), greet), line).toBeNull()
  chatLine(s, 'あきさんが怪しい', '2')
  expect(check(raw('ゲンさんの意見を信じる'), mind(s), { kind: 'support', name: 'ゲン' })).toBeTruthy()
  for (const say of ['ゲンさんは信じていないよ', 'ゲンさんを信じるわけがない', 'ゲンさんは信じられない'])
    expect(check(raw(say), mind(s), { kind: 'support', name: 'ゲン' }), say).toBeNull()
  expect(
    check(raw('ゲンさんよりココさんが怪しい。話し合いで疑われている'), mind(s), {
      kind: 'doubt',
      name: 'ゲン',
      why: '話し合いで疑われている',
    }),
  ).toBeNull()
})

it('never comments on a silent speaker in seeded discussions, including built-ins', () => {
  for (let seed = 1; seed <= 64; seed++) {
    let n = seed
    const c = { now: 1, random: () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296 }
    const r = session(setup(seed % 2 ? 'werewolf' : 'villager'))
    r.state.players[0].avatar = seed % AVATAR_COUNT
    const initial = intent(mind(r.state), c.random, false)
    expect(['greet', 'ask']).toContain(initial.kind)
    for (let turn = 0; turn < 12; turn++) {
      if (turn === 3) chatLine(r.state, 'ゲンくんは人狼だと思う')
      const job = begin(r, c)
      if (!job) break
      const i = job.i
      const spoken = new Set(r.state.log.filter((e) => e.channel === 'public').map((e) => e.from))
      if (i.kind === 'doubt' || i.kind === 'support' || i.kind === 'react') {
        expect(spoken.has(r.state.players.find((p) => p.name === i.name)!.id)).toBe(true)
        if (i.kind === 'doubt') expect(i.why).toBeTruthy()
      }
      complete(r, c)
      const say = r.state.log.at(-1)!.text
      for (const p of r.state.players)
        if (!spoken.has(p.id)) {
          expect(say).not.toContain(p.name + 'さんに賛成')
          expect(say).not.toContain(p.name + 'さんの話')
        }
      c.now += 6500
    }
  }
})

it('keeps the reaction source under the total prompt limit with long names and a full ballot', () => {
  const s = setup('villager')
  for (let i = 4; i < 12; i++) s.players.push(seat(String(i), String(i), i))
  for (const p of s.players) p.name = '🍊'.repeat(8) + p.id
  s.lastVote = { day: 1, round: 1, exiled: '1', votes: s.players.map((p) => ({ from: p.id, to: '1' })) }
  const source = 'あ'.repeat(80)
  const messages = prompt(mind(s), {
    kind: 'react',
    name: s.players[1].name,
    source,
    topic: 'まだ迷ってるんだね',
  })
  expect(messages.reduce((n, m) => n + m.content.length, 0)).toBeLessThan(1600)
  expect(JSON.parse(messages[1].content).返す発言).toBe(source)
})

it('reserves uncertainty for an undecided reply and appearance for introductions', () => {
  const m = mind(setup())
  const ask: Intent = { kind: 'ask', name: 'あき', key: '', topic: 'trust', question: 'だれを信じる？' }
  const data = (i: Intent) => JSON.parse(prompt(m, i)[1].content)
  expect(data(ask).根拠).toBeUndefined()
  expect(data(ask).人物).not.toContain('帽子')
  expect(data({ kind: 'hello' }).人物).toContain('帽子')
  expect(check('{"say":"あきさん、だれを信じる？まだわからないよ"}', m, ask)).toBeNull()
  expect(check('{"say":"帽子が気になるぞ"}', m, greet)).toBeNull()
  expect(
    check('{"say":"占い師だ。まだわからないが、あきさんは人狼だった"}', m, {
      kind: 'claim',
      name: 'あき',
      role: 'seer',
      wolf: true,
    }),
  ).toBeNull()
})

it('keeps a daily feeling, names evidence when available and never invents an observation', () => {
  const r = session(setup('werewolf'))
  r.state.players.push(seat('4', 'リク', 4, true))
  nextDay(r)
  const self = r.state.players[0]
  expect(r.hunches?.['0']).toBe('2')
  chatLine(r.state, 'ソラさん、だれがあやしいと思う？')
  const m = buildMind(r, self, 12)
  const answer = intent(m, () => 0.7, false)
  expect(answer).toMatchObject({ kind: 'answer', candidate: 'ゲン', why: 'ただの直感' })
  chatLine(r.state, 'おはよう', '2')
  expect(
    check('{"say":"ただの勘だけどゲンさんがさっき笑ったから"}', buildMind(r, self, 13), answer),
  ).toBeNull()
  expect(check('{"say":"ただの勘だけどココさんかな"}', m, answer)).toBeNull()
  expect(intent(m, () => 0.9, false)).toEqual(answer)
  m.view.players[0].avatar = 4
  expect(intent(m, () => 0.9, false)).not.toHaveProperty('candidate')
  chatLine(r.state, 'ココがあやしい')
  expect(intent(buildMind(r, self, 14), zero, false)).toMatchObject({
    kind: 'answer',
    candidate: 'ココ',
    why: 'あきさんも疑っている',
  })
})

it('voices a feeling, vote and room question in every persona', () => {
  const m = mind(setup('villager'))
  const name = 'あ'.repeat(NAME_MAX)
  for (const [avatar] of personas.entries()) {
    const self = { avatar, name: npcNames[avatar] }
    const intents: Intent[] = [
      { kind: 'answer', candidate: name, name: 'あき', why: 'ただの勘' },
      { kind: 'conclude', name, why: 'ただの勘', confirm: true },
      {
        kind: 'ask',
        name: '',
        topic: 'quiet',
        question: '静かな人とよく話す人、どっちに注目する？',
        key: '',
      },
    ]
    for (const i of intents) {
      const say = fallback(i, self, zero)
      expect(say).not.toContain('undefined')
      expect(check(JSON.stringify({ say }), m, i), say).toBeTruthy()
    }
  }
})

it('follows the latest public candidate on 85 of 100 rolls until evidence changes', () => {
  const r = session(setup('villager'))
  r.hunches = { 0: '2' }
  chatLine(r.state, 'ソラさん、だれがあやしいと思う？')
  r.preferred = '0'
  begin(r, clock)
  complete(r, clock)
  expect(r.history?.[1].said['0']).toBe('2')
  apply(r, { type: 'message', id: '1', message: { type: 'readyToVote', ready: true } }, clock)
  expect(r.reasons?.['0']).toBe('勘で選んだ')
  const m = buildMind(r, r.state.players[0], 12)
  const votes = Array.from({ length: 100 }, (_, n) => decide(m, () => n / 100))
  expect(votes.filter((id) => id === '2')).toHaveLength(85)
  const sure = { ...m, results: [{ id: '2', wolf: true, day: 0 }] }
  expect(Array.from({ length: 100 }, (_, n) => decide(sure, () => n / 100)).every((id) => id === '2')).toBe(
    true,
  )
  m.claims.push({ day: 1, from: '1', role: 'seer', result: { playerId: '3', isWolf: true } })
  expect(decide(m, zero)).toBe('3')
})

it('records both human and NPC reversals and caps small clues across days', () => {
  const r = session(setup('villager'))
  apply(
    r,
    { type: 'message', id: '1', message: { type: 'chat', channel: 'public', text: 'ゲンさんが怪しい' } },
    clock,
  )
  r.hunches = { 0: '2' }
  r.preferred = '0'
  chatLine(r.state, 'ソラ、だれがあやしい？')
  begin(r, clock)
  complete(r, clock)
  expect(r.history?.[1].said).toMatchObject({ 0: '2', 1: '2' })
  nextDay(r)
  r.votes = [
    {
      day: 1,
      round: 1,
      exiled: null,
      votes: [
        { from: '0', to: '3' },
        { from: '1', to: '3' },
      ],
    },
  ]
  const m = buildMind(r, r.state.players[2], 12)
  for (const id of ['0', '1'])
    expect(evidence(m).get(id)).toContainEqual({
      public: true,
      weight: 0.35,
      kind: 'namedMismatch',
      reason: '言ったのと違ってココさんに入れた',
    })
  m.history![2] = m.history![1]
  m.votes!.push({ ...m.votes![0], day: 2 })
  m.view.day++
  expect(suspicion(m, '1')).toBeCloseTo(0.6)
})

it('needs twenty seconds and further speech to count an unanswered question, once only', () => {
  const r = session(setup('villager'))
  r.greeted = ['0', '1']
  r.state.day = 2
  const job = begin(r, clock)!
  expect(job.i).toMatchObject({ kind: 'ask', topic: 'opinion', name: 'あき' })
  complete(r, clock)
  const score = (elapsed: number) => suspicion(buildMind(r, r.state.players[0], clock.now + elapsed), '1')
  expect(score(21000)).toBe(0)
  chatLine(r.state, 'おはよう')
  chatLine(r.state, 'こんにちは')
  expect(score(19999)).toBe(0)
  expect(score(20000)).toBeCloseTo(0.15)
  chatLine(r.state, 'ゲンさんかな')
  expect(score(21000)).toBe(0)
})

it('uses only later, publicly credible reports against trust', () => {
  const r = session(setup('villager'))
  const trust = () =>
    apply(
      r,
      { type: 'message', id: '1', message: { type: 'chat', channel: 'public', text: 'ゲンを信じる' } },
      clock,
    )
  trust()
  r.state = report(r.state, '3', '2', true)
  const score = () => suspicion(buildMind(r, r.state.players[0], 20), '1')
  expect(score()).toBeCloseTo(0.15)
  r.state = report(r.state, '3', '2', false)
  expect(score()).toBe(0)
})

it('chooses different public questions and reserves the next regular line for an NPC answer', () => {
  const r = session(setup('villager'))
  r.greeted = ['0', '1']
  r.state.players[1].isNpc = true
  const turn = () => {
    const c = { now: r.next ?? 1, random: () => 0.6 }
    begin(r, c)
    return r.turns!.at(-1)!
  }
  const ask = turn()
  expect(ask).toMatchObject({ kind: 'ask', topic: 'opinion' })
  const answer = turn()
  expect(answer.kind).toBe('answer')
  expect(r.state.players.find((p) => p.id === answer.from)?.name).toBe(ask.name)
  while (r.next) turn()
  expect(r.turns!.filter((t) => t.kind === 'ask' && t.name)).toHaveLength(1)
  expect(r.counts[answer.from]).toBe(
    personas[r.state.players.find((p) => p.id === answer.from)!.avatar].lines,
  )
})

it('prioritizes humans, caps plain questions room-wide and switches topics with the evidence', () => {
  const r = session(setup('villager'))
  const m = buildMind(r, r.state.players[0], 10)
  const ask = () => question(m, discussion(m))?.intent
  expect(ask()).toMatchObject({ topic: 'opinion', name: 'あき' })
  m.turns = [{ kind: 'ask', from: '0', line: 1, name: 'あき', topic: 'opinion' }]
  expect(ask()?.topic).not.toBe('opinion')
  m.turns.push(
    { kind: 'ask', from: '0', line: 2, name: '', topic: 'quiet' },
    { kind: 'ask', from: '2', line: 3, name: 'ココ', topic: 'opinion' },
    { kind: 'ask', from: '2', line: 4, name: '', topic: 'wolf' },
  )
  m.view.players[2].isNpc = false
  expect(ask()?.topic).toBe('trust')
  m.turns = []
  m.view.day = 2
  m.view.lastVote = { day: 1, round: 1, exiled: null, votes: [{ from: '1', to: '2' }] }
  m.history = { 1: { said: { 1: '3' }, missed: [], trusted: {} } }
  m.view.log.push({
    day: 2,
    id: 1,
    phase: 'day',
    from: '1',
    channel: 'public',
    kind: 'chat',
    text: 'おはよう',
  })
  expect(ask()).toMatchObject({ topic: 'switch', name: 'あき' })
  m.history = {}
  m.claims = ['2', '3'].map((from) => ({ day: 2, from, role: 'seer' }))
  expect(ask()).toMatchObject({ topic: 'rivals', name: '' })
})

it('neither asks about nor holds against anybody a vote drawn at random', () => {
  const s = setup('villager')
  s.day = 2
  s.lastVote = { day: 1, round: 1, exiled: null, votes: [{ from: '1', to: '0', random: true }] }
  const why = (random: boolean) => {
    s.lastVote!.votes[0].random = random
    return (evidence(mind(s)).get('1') ?? []).map((e) => e.reason)
  }
  expect(why(false)).toContain('きのう自分に入れられた')
  expect(why(true)).not.toContain('きのう自分に入れられた')
})
