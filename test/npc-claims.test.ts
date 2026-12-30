import { expect, it } from 'vitest'
import * as fc from 'fast-check'
import { apply, begin, complete, mind, type Session } from '../application/director'
import { seat, lobby } from '../application/state'
import { builtLines } from '../application/fallback'
import { check, rejection } from '../application/check'
import { names } from '../domain/roles'
import { log } from '../domain/log'
import { ROLE_IDS, type RoleId } from '../domain/game'
import { about, statedRole, statedClaims } from '../domain/npc/claims'
import { declare, followupOptions, followup } from '../domain/npc/followups'
import { discussion } from '../domain/npc/conversation'
import { accusations } from '../domain/npc/mentions'
import { credibility } from '../domain/npc/credibility'
import { personas } from '../domain/npc/personas'
import { intent } from '../domain/npc/intent'
import { prompts, cheers } from '../domain/npc/claim-phrases'
import { fill } from '../domain/npc/wording'
import type { Intent } from '../domain/npc/mind'
import { question } from '../domain/npc/questions'
import { roomReply } from '../domain/npc/reactions'

it.each([
  ['私は占い師です', 'seer'],
  ['はい、実は、ぼくの役は占師', 'seer'],
  ['ねえ、私がうらないしだよ', 'seer'],
  ['みんな、じつは、私は 占い師 ですけど', 'seer'],
  ['えっと、あの、俺こそ占い師', 'seer'],
  ['わたしの役職は、占い師', 'seer'],
  ['役職は占い師', 'seer'],
  ['占い師は私だよ', 'seer'],
  ['占い師は僕', 'seer'],
  ['占い師やってます', 'seer'],
  ['占い師を名乗ります', 'seer'],
  ['占い師ＣＯ', 'seer'],
  ['占いco', 'seer'],
  ['霊媒師です', 'medium'],
  ['ぼくも霊媒だぜ', 'medium'],
  ['れいばいしなんだ', 'medium'],
  ['狩人です', 'knight'],
  ['かりうどだよ', 'knight'],
  ['ナイトなの', 'knight'],
  ['きしですから', 'knight'],
  ['騎士なので', 'knight'],
  ['本当は、ﾊﾝﾀｰです', 'hunter'],
  ['はんたーだよ', 'hunter'],
  ['私って村人', 'villager'],
  ['市民だよ', 'villager'],
  ['むらびとです', 'villager'],
  ['私が人狼', 'werewolf'],
  ['おれは狼だ', 'werewolf'],
  ['ぼくはおおかみ', 'werewolf'],
  ['じんろうは私', 'werewolf'],
  ['きょうじんです', 'madman'],
  ['てるてるぼうずだよ', 'jester'],
  ['ようこです', 'fox'],
  ['おはよう！ねこまただよ', 'nekomata'],
  ['私は占い師だよー', 'seer'],
  ['占い師だよ〜', 'seer'],
  ['ハンターだよーん', 'hunter'],
  ['うち占い師やねん', 'seer'],
  ['いや、私が占い師です', 'seer'],
  ['モカさん、私は占い師だよ', 'seer'],
  ['えー、私占い師なのに', 'seer'],
  ['わたしね、占い師なの', 'seer'],
  ['ただの村人です', 'villager'],
  ['霊能者だよ', 'medium'],
])('reads %s', (text, role) => expect(statedRole(text)).toBe(role))
it.each([
  '人狼だよ',
  '狼です',
  '役職は人狼',
  '人狼CO',
  '占い師',
  '占い師？',
  '占い師なの！？',
  '私は占い師ですか',
  'ぼくは占い師？',
  '占い師じゃない',
  '私は占い師ではありません',
  '占い師だと思う',
  'ぼくは占い師かも',
  '占い師だったら',
  '私が占い師なら',
  'もし私が占い師だったら',
  '占い師に聞きたい',
  '占い師が怪しい',
  '占い師さん、いる？',
  'モカは、ぼくは占い師だよって言ってた',
  'モカさんは占い師です',
  'モカは、占い師です',
  '「占い師です」と言った',
  'ぼくは占い師だよって言った',
  '占い師です。なんちゃって',
  '私は占い師！冗談だよ',
  '村人です。うそだよ！',
  '占い師です。うそ',
  '占い師じゃなかった',
  'ハンターを信じたい',
  '私は占い師ですって',
  '占い師ですかね',
  'モカさん、村人だよ',
  'モカさん、占い師だよね',
  '占い師はモカだよ',
  '私は占い師じゃ、ないよ',
])('ignores %s', (text) => expect(statedRole(text)).toBeUndefined())

const zero = () => 0
const clock = { now: 1, random: zero }
function room(role: RoleId = 'villager'): Session {
  const state = lobby('へや')
  state.day = 1
  state.phase = 'day'
  state.endsAt = 120000
  state.settings.roles.hunter = 1
  state.players = ['まめ', 'ソラ', 'モカ', 'ゲン', 'ゲンタ'].map((name, j) => ({
    ...seat(String(j), name, j, j !== 0),
    role: j === 1 ? role : ('villager' as const),
    connected: true,
  }))
  return { state, hints: {}, game: 'g', counts: {}, greeted: ['1', '2'] }
}
function say(r: Session, text: string) {
  apply(r, { type: 'message', id: '0', message: { type: 'chat', channel: 'public', text } }, clock)
}
function speak(r: Session) {
  const job = begin(r, clock)!
  complete(r, clock)
  return job.i
}
function view(r: Session, j = 1) {
  return mind(r, r.state.players[j], 1)
}
function reports(text: string, claim: RoleId = 'seer') {
  return statedClaims(text, '0', { players: room().state.players, claim }).map((c) => c.result)
}
it('binds each reading to one name, or the previous completed action', () => {
  const wolf = { playerId: '2', isWolf: true }
  expect(reports('モカさんを占ったら人狼だった')).toEqual([wolf])
  expect(reports('モカを占ったよ。人狼じゃなかった')).toEqual([{ ...wolf, isWolf: false }])
  expect(reports('結果、モカは白、ゲンは黒')).toEqual([
    { ...wolf, isWolf: false },
    { playerId: '3', isWolf: true },
  ])
  expect(reports('占い師です。モカさんは人狼でした', 'knight')).toEqual([wolf])
  expect(reports('ゲンタを調べたら人狼だった')).toEqual([{ ...wolf, playerId: '4' }])
  expect(reports('霊媒結果、モカは黒', 'medium')).toEqual([])
  const { players } = room().state
  players[2].alive = false
  expect(statedClaims('霊媒結果、モカは黒', '0', { players, claim: 'medium' })).toEqual([
    { role: 'medium', result: wolf },
  ])
})
it.each([
  ['モカさんを占って人狼じゃなかった', false],
  ['占ったのはモカさん。白でした', false],
  ['モカが人狼だったよー', true],
  ['モカを見たら白だった', false],
  ['モカさんは占いで人狼じゃないと出たよ', false],
])('reads the result in %s', (text, isWolf) => expect(reports(text)).toEqual([{ playerId: '2', isWolf }]))
it('understands short results from the question or from the line before', () => {
  const { players } = room().state
  const read = (text: string, context: object) =>
    statedClaims(text, '0', { players, claim: 'seer', ...context }).map((c) => c.result?.isWolf)
  for (const text of ['モカさん。人狼じゃなかったよ', 'モカ、白'])
    expect(read(text, { asked: { topic: 'reading' } })).toEqual([false])
  for (const text of ['ちがったよ', '大丈夫だった', 'シロ'])
    expect(read(text, { asked: { topic: 'outcome', subject: '2' } })).toEqual([false])
  expect(read('人狼だった', { previous: 'モカさんを占ったよ' })).toEqual([true])
  expect(read('人狼だった', { previous: 'おはよう' })).toEqual([])
  expect(read('ちがったよ', {})).toEqual([])
  // Telling a reading without naming the role is a claim too, but only for the speaker's own reading.
  expect(read('モカさんを占ったら人狼だった', { claim: null })).toEqual([true])
  expect(read('モカが占ったらゲンは人狼だった', { claim: null })).toEqual([])
})
it('answers what a claimant tells without being asked', () => {
  const r = room()
  say(r, 'ハンターです')
  speak(r)
  say(r, 'ゲンをねらうよ')
  const m = view(r, 4)
  expect(followup(m, discussion(m), false, zero)).toMatchObject({ reactionKind: 'aimed', subject: '3' })
  expect(speak(r)).toMatchObject({ reactionKind: 'aimMe' })
  const last = view(r, 3)
  expect(followup(last, discussion(last), false, () => 0.99)).not.toMatchObject({ topic: 'aim' })
})
it('keeps a suspicion told together with a claim', () => {
  const r = room()
  say(r, '私は占い師です。モカさんが怪しい')
  expect(r.history?.[1].said['0']).toBe('2')
  expect(discussion(view(r)).opinions.get('2')?.has('0')).toBe(true)
})
it('keeps each reading with its own subject and its own reader', () => {
  const { players } = room().state
  const read = (text: string, context: object = {}) =>
    statedClaims(text, '0', { players, claim: 'seer', ...context }).map((c) => c.result)
  expect(read('モカが占った結果、ゲンは黒', { claim: null })).toEqual([])
  expect(read('モカが占った結果、ゲンは黒')).toEqual([])
  expect(read('モカは白じゃない')).toEqual([{ playerId: '2', isWolf: true }])
  expect(read('モカは黒じゃなかった')).toEqual([{ playerId: '2', isWolf: false }])
  expect(read('モカは黒。今夜はゲンを占う')).toEqual([{ playerId: '2', isWolf: true }])
  expect(read('モカは黒。たぶん')).toEqual([])
  expect(
    read('人狼だった', { asked: { topic: 'outcome', subject: '2' }, previous: 'ゲンを占ったよ' }),
  ).toEqual([{ playerId: '3', isWolf: true }])
})
it('counts a repeated report once and lets the accused answer a suspicion told with a claim', () => {
  const r = room()
  say(r, '占い師です。モカは人狼です')
  say(r, '占い師です。モカは人狼です')
  expect(r.state.claims).toHaveLength(1)
  expect(discussion(view(r)).opinions.get('2')?.size ?? 0).toBe(0)
  expect(accusations(r.state, '2', r.turns, r.told)).toHaveLength(1)
  const other = room()
  say(other, '私は占い師です。モカさんが怪しい')
  expect(accusations(other.state, '2')).toMatchObject([{ from: '0', direct: true }])
})
it('takes a retraction, a guess or a question only for the sentence it belongs to', () => {
  const { players } = room().state
  const read = (text: string, context: object = {}) => statedClaims(text, '0', { players, ...context })
  const wolf = [{ role: 'seer', result: { playerId: '2', isWolf: true } }]
  expect(read('私は占い師です。取り消します')).toEqual([])
  expect(read('ゲンは黒', { previous: 'モカを占った？' })).toEqual([])
  expect(read('モカは人狼だよ。今夜はゲンを占う', { claim: 'seer' })).toEqual([])
  expect(read('モカは黒。ゲンはどう思う？', { claim: 'seer' })).toEqual(wolf)
  expect(read('モカは黒。みんなどう思う？', { claim: 'seer' })).toEqual(wolf)
  expect(read('占い師です。撤回します。実は騎士です')).toEqual([{ role: 'knight' }])
  expect(read('人狼だった', { previous: 'モカが占ったよ' })).toEqual([])
  expect(read('モカを占って！人狼だった')).toEqual([])
  expect(read('モカを占ってください。ゲンは黒')).toEqual([])
  expect(read('モカは黒。信じてくれる？', { claim: 'seer' })).toEqual(wolf)
  expect(read('モカは人狼だよ。今夜はモカを占います', { claim: 'seer' })).toEqual([])
  expect(read('ゲンは黒', { previous: 'モカを占ったよ。撤回します' })).toEqual([])
  expect(read('モカに占ってもらった結果、ゲンは黒')).toEqual([])
  expect(read('モカが占いで黒だった', { claim: 'seer' })).toEqual(wolf)
  expect(read('モカは黒。今夜はだれを占う？', { claim: 'seer' })).toEqual(wolf)
  expect(read('モカを占ったら黒だった。ゲンは人狼だよ', { claim: 'seer' })).toEqual(wolf)
  const asked = { topic: 'outcome', subject: '2' }
  expect(read('違うよ', { claim: 'seer', asked, stale: true })).toEqual([])
})
it('decides what a line told when it was said', () => {
  const r = room()
  say(r, 'モカは白')
  const trusted = discussion(view(r)).opinions.get('2')?.get('0')?.value
  say(r, '私は占い師です。ゲンを占ったら人狼だった')
  expect(discussion(view(r)).replies.filter((x) => x.about)).toEqual([])
  expect(discussion(view(r)).opinions.get('2')?.get('0')?.value).toBe(trusted)
  const asked = room()
  say(asked, '占い師です')
  asked.turns = [{ kind: 'ask', topic: 'reading', name: 'まめ', from: '1', line: 1 }]
  say(asked, 'モカは人狼だよ')
  expect(accusations(asked.state, '2', asked.turns, asked.told)).toHaveLength(1)
})
it('uses a question once and joins a reading told in two lines', () => {
  const r = room()
  say(r, '占い師です')
  r.turns = [{ kind: 'ask', topic: 'outcome', subject: '2', name: 'まめ', from: '1', line: 1 }]
  say(r, '人狼だった')
  say(r, '違うよ')
  expect(r.state.claims.filter((c) => c.result)).toHaveLength(1)
  const other = room()
  say(other, 'モカを占ったよ')
  say(other, '人狼だった')
  expect(other.state.claims).toMatchObject([{ role: 'seer', result: { playerId: '2', isWolf: true } }])
})
it('leaves quoted words and somebody else’s reading alone', () => {
  const { players } = room().state
  for (const text of ['モカが『みんな聞いて！私は占い師です！』と言った', 'モカさんの占った結果、ゲンは黒'])
    expect(statedClaims(text, '0', { players })).toEqual([])
})
it('hears a plan beside a report, but not one from before the claim', () => {
  const r = room()
  say(r, '占い師です。モカは黒。今夜はゲンを占う')
  expect(discussion(view(r)).replies).toMatchObject([{ topic: 'next', subject: { id: '3' } }])
  const other = room()
  say(other, 'モカを守ってほしい')
  say(other, '騎士です')
  expect(discussion(view(other)).replies.some((x) => x.about)).toBe(false)
})
it('drops a question whose answer has just been told, and does not cheer an absent role on', () => {
  const r = room()
  say(r, '騎士です')
  const m = view(r)
  const i = followup(m, discussion(m), false, zero)!
  expect(i).toMatchObject({ topic: 'guard' })
  r.pending = { key: 'x', speaker: '1', intent: i, expires: 100 }
  say(r, 'モカを守るよ')
  expect(r.pending).toBeUndefined()
  const absent = room()
  absent.state.settings.roles.hunter = 0
  say(absent, 'ハンターです。モカをねらうよ')
  expect(speak(absent)).toMatchObject({ reactionKind: 'absent' })
  const next = view(absent, 3)
  expect(followup(next, discussion(next), false, zero)).toBeUndefined()
})
it('does not turn a refusal into a plan', () => {
  const r = room()
  say(r, '騎士です')
  say(r, 'モカは守らないよ')
  expect(discussion(view(r)).replies.some((x) => x.about)).toBe(false)
})
it('does not ask to hear an exiled wolf', () => {
  const r = room()
  r.state.players[3].alive = false
  r.state.settings.roles.medium = 1
  say(r, '霊媒師です。ゲンは人狼でした')
  const m = view(r)
  expect(followup(m, discussion(m), false, zero)).toMatchObject({ reactionKind: 'exiledWolf' })
})
it.each([
  'モカは人狼だよ',
  'モカを占うね',
  '結果、モカは人狼かも',
  '結果はモカが人狼だと思う',
  '結果、モカはたぶん人狼',
  '占ったらモカは人狼っぽい',
  'モカを占いたい',
  '結果、モカは人狼？',
  'モカとゲンを占ったら人狼だった',
  'まめを占ったら人狼だった',
  '結果、モカが人狼なら',
  'モカを占う予定。人狼だよ',
])('ignores ambiguous readings in %s', (text) => expect(reports(text)).toEqual([]))

it('cancels a pending reveal, then asks whom and what, preserving the raw chat line', () => {
  const r = room()
  log(r.state, '秘密', 'result', null, 'private', '0')
  r.asked = [JSON.stringify(['0', 'opinion', '1']), JSON.stringify(['0', 'trust', '1'])]
  r.state.endsAt = 24000
  // Skip the optional opening and leave too little time for an NPC question.
  log(r.state, 'おはよう', 'chat', '2')
  expect(begin(r, clock)!.i).toMatchObject({ topic: 'reveal' })
  say(r, '私は占い師です')
  expect(r.pending).toBeUndefined()
  expect(r.next).toBeDefined()
  complete(r, clock)
  expect(r.state.log.at(-1)).toMatchObject({
    kind: 'chat',
    text: '私は占い師です',
    id: r.state.claims[0].line,
  })
  expect(r.state.players[0].claim).toBe('seer')
  expect(speak(r)).toMatchObject({ kind: 'ask', topic: 'reading', name: 'まめ' })
  say(r, 'ゲンタさん')
  expect(speak(r)).toMatchObject({ kind: 'ask', topic: 'outcome', subject: '4' })
  say(r, '人狼じゃなかった')
  expect(r.state.claims.at(-1)).toMatchObject({ role: 'seer', result: { playerId: '4', isWolf: false } })
  expect(discussion(view(r)).replies).toHaveLength(1)
  expect(speak(r)).toMatchObject({ reactionKind: 'readClear' })
  expect(r.state.log.map((e) => e.text).join('')).not.toContain('名乗')
})
it('gives the hunter two different voices and respects closing and NPC limits', () => {
  const r = room()
  say(r, 'ハンターです')
  const c = r.state.claims[0]
  expect(speak(r)).toMatchObject({ reactionKind: 'hunter', about: about(c) })
  expect(r.state.log.at(-1)?.text).toContain('人狼をやっつけてね')
  const m = view(r, 2)
  expect(followup(m, discussion(m), true, zero)).toBeUndefined()
  expect(followup(view(r), discussion(view(r)), false, zero)).toBeUndefined()
  expect(speak(r)).toMatchObject({ topic: 'aim' })
  expect(new Set(r.turns?.map((t) => t.from)).size).toBe(2)
  expect(followup(view(r, 3), discussion(view(r, 3)), false, zero)).toBeUndefined()
  m.view.players[0].isNpc = true
  expect(followup(m, discussion(m), false, zero)).toBeUndefined()
  m.turns = []
  expect(followup(m, discussion(m), false, () => 0.99)?.kind).toBe('react')
})
it('counts a denial and a claim once and grants a single extra late reply', () => {
  const r = room()
  r.turns = [{ from: '1', line: 1, kind: 'doubt', target: '0' }]
  log(r.state, 'まめさんが怪しい', 'chat', '1')
  for (const p of r.state.players) r.counts[p.id] = personas[p.avatar].lines
  say(r, '違うよ。私はハンターです')
  expect(r.defences).toHaveLength(1)
  expect(speak(r).about).toBeTruthy()
  expect(r.next).toBeUndefined()
})
it.each([
  ['hunter', 0.8],
  ['madman', 0.3],
  ['werewolf', 0.15],
] as const)('draws once for %s', (role, threshold) => {
  const r = room(role)
  say(r, 'ハンターです')
  const m = view(r)
  expect(declare(m, () => threshold)).toBeUndefined()
  expect(declare(m, () => threshold - 0.001)).toMatchObject({
    kind: 'declare',
    role: 'hunter',
    fellow: false,
  })
  m.turns = [{ line: 2, from: '1', kind: 'react' }]
  expect(declare(m, zero)).toBeUndefined()
  m.turns = []
  m.view.settings.roles.hunter = 0
  expect(declare(m, zero)).toBeUndefined()
  m.view.settings.roles.hunter = 2
  expect(declare(m, () => 0.25)).toBeUndefined()
  expect(declare(m, () => 0.249)).toMatchObject({ fellow: true })
  expect(credibility(m, m.claims[0])).toBeGreaterThan(0)
  m.turns = [{ from: '2', line: 2, kind: 'declare', about: about(m.claims[0]) }]
  expect(declare(m, zero)).toBeUndefined()
})
it('records a declaration without a result and does not switch to seer', () => {
  const r = room('madman')
  say(r, 'ハンターです')
  expect(speak(r).kind).toBe('declare')
  expect(r.state.claims[1]).toEqual({ role: 'hunter', day: 1, from: '1', line: 2 })
  r.state.day++
  expect(intent(view(r), zero, false).kind).not.toBe('claim')
  const holder = room('seer')
  say(holder, '村人です')
  expect(declare(view(holder), zero)).toBeUndefined()
  holder.state.players[1].results = [{ day: 0, id: '2', wolf: false }]
  say(holder, '占い師です')
  expect(speak(holder)).toMatchObject({ kind: 'claim', wolf: false })
})
it('never calls for a seer after even a departed seer claimed yesterday', () => {
  const r = room()
  say(r, '占い師です')
  r.state.day++
  r.state.players[0].alive = false
  const m = view(r)
  m.turns = [{ kind: 'ask', topic: 'reveal', line: 1, from: '2' }]
  expect(roomReply(m, discussion(m), zero)).toBeUndefined()
  m.turns = []
  expect(question(m, discussion(m))?.intent.topic).not.toBe('reveal')
})
it('accepts acknowledgements without accepting a new claim, doubt or hint', () => {
  const r = room()
  say(r, 'ハンターです')
  const m = view(r)
  const i = followup(m, discussion(m), false, zero)!
  expect(rejection('占い師なんだね。まめさん、人狼をやっつけて', m, i)).toBeTruthy()
  for (const start of ['ハンターなの！？', 'ハンターなんだね。']) {
    const say = start + 'まめさん、人狼をやっつけて'
    expect(check(JSON.stringify({ say, suspect: 'まめ' }), m, i)).toEqual({ say, hint: undefined })
  }
  for (const start of ['ハンターだよ', 'ぼくはハンター', '怪しいな'])
    expect(rejection(start + '。人狼をやっつけて', m, i)).toBeTruthy()
  const d: Intent = { kind: 'declare', role: 'hunter', fellow: false, name: 'まめ' }
  for (const text of [
    'ハンターです',
    'ぼくはハンターかも',
    'ぼくはハンター？',
    '僕は占い師だよ',
    'ぼくはハンター。モカは人狼',
    'ぼくはハンター。結果は白',
  ])
    expect(rejection(text, m, d)).toBeTruthy()
  for (const text of ['ほんとうのハンターは、わたくしですわ。', 'ほんもののハンターはわしじゃよ'])
    expect(rejection(text, m, d)).toBeUndefined()
})

it('records chat claims and button claims identically', async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(...ROLE_IDS),
      fc.option(fc.boolean()),
      fc.constantFrom('ぼく', 'わたし', '私', 'おれ'),
      (role, wolf, first) => {
        const chat = room(),
          button = room()
        const result =
          wolf !== null && (role === 'seer' || role === 'medium')
            ? { playerId: '2', isWolf: wolf }
            : undefined
        if (role === 'medium') chat.state.players[2].alive = button.state.players[2].alive = false
        say(
          chat,
          first +
            'は' +
            names[role] +
            'です' +
            (result ? '。モカさんは人狼' + (result.isWolf ? 'です' : 'ではありません') : ''),
        )
        apply(button, { type: 'message', id: '0', message: { type: 'claim', role, result } }, clock)
        expect(chat.state.claims).toEqual(button.state.claims)
      },
    ),
  )
})
it('offers only public choices regardless of the listener’s role', async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(...ROLE_IDS),
      fc.boolean(),
      fc.boolean(),
      fc.integer({ min: 0, max: 2 }),
      (role, closing, npc, count) => {
        const r = room()
        say(r, '私は' + names[role] + 'です')
        r.state.settings.roles[role] = count
        r.state.players[0].isNpc = npc
        const choices = (privateRole: RoleId) => {
          r.state.players[1].role = privateRole
          const m = view(r)
          return followupOptions(m, m.claims[0], discussion(m), closing)
        }
        const expected = choices('villager')
        for (const privateRole of ROLE_IDS) expect(choices(privateRole)).toEqual(expected)
      },
    ),
  )
})
function* lines(): Generator<Intent> {
  const common = { name: 'まめ', about: 'claim' }
  for (const role of ['seer', 'medium', 'knight', 'hunter', 'nekomata', 'villager'] as const)
    for (const fellow of [false, true]) yield { ...common, kind: 'declare', role, fellow }
  for (const topic of Object.keys(prompts) as (keyof typeof prompts)[])
    for (const line of prompts[topic].lines)
      yield { ...common, kind: 'ask', topic, key: 'key', question: fill(line, 'モカ'), subject: '2' }
  for (const reactionKind of Object.keys(cheers) as (keyof typeof cheers)[])
    for (const line of cheers[reactionKind].lines) {
      const slot = reactionKind === 'absent' || reactionKind === 'rivalClaim' ? '占い師' : 'モカ'
      yield { ...common, kind: 'react', reactionKind, source: '', topic: fill(line, slot), subject: '2' }
    }
}
it('accepts every follow-up and declaration in every voice and private role', async () => {
  const r = room()
  say(r, '私は占い師です')
  await fc.assert(
    fc.property(fc.constantFrom(...ROLE_IDS), (role) => {
      r.state.players[1].role = role
      const m = view(r)
      for (const [avatar] of personas.entries()) {
        m.view.players[1].avatar = avatar
        for (const i of lines())
          for (const say of builtLines(i, { avatar, name: 'ソラ' })) {
            const reason = rejection(say, m, i)
            if (reason) throw new Error(say + ' ' + reason)
          }
      }
    }),
    { examples: ROLE_IDS.map((role) => [role] as [RoleId]), numRuns: ROLE_IDS.length },
  )
}, 15000)

it.each([
  ['knight', 'guard', 'モカ', 'guarded'],
  ['knight', 'guard', 'ゲン', 'guardMe'],
  ['hunter', 'aim', 'ゲン', 'aimMe'],
  ['hunter', 'aim', '内緒', 'secret'],
  ['knight', 'guard', 'まだ決めてない', 'undecided'],
  ['seer', 'next', 'ゲン', 'nextMe'],
] as const)('responds to %s plans about %s with %s', (role, topic, name, kind) => {
  const r = room()
  r.state.settings.firstNightSeer = false
  say(r, '私は' + names[role] + 'です')
  const m = view(r)
  const i = followup(m, discussion(m), false, () => (role === 'hunter' ? 0.99 : 0))!
  expect(i).toMatchObject({ kind: 'ask', topic })
  r.pending = { key: 'x', speaker: '1', intent: i, expires: 100 }
  complete(r, clock)
  say(r, name)
  const next = view(r, 3)
  expect(followup(next, discussion(next), false, zero)).toMatchObject({ reactionKind: kind })
})

it('binds conditional wolf remarks only to the subject of the reading', () => {
  const r = room()
  say(r, '占い師です。モカは人狼でした')
  const m = view(r)
  const i = followup(m, discussion(m), false, zero)!
  expect(rejection('モカさんが人狼なら大発見だね', m, i)).toBeUndefined()
  expect(rejection('ゲンさんが人狼なら大発見だね', m, i)).toBeTruthy()
  expect(rejection('まめさんが怪しいよ。モカさんは大発見だね', m, i)).toBeTruthy()
})
it('asks a medium about the last exile and records a short answer', () => {
  const r = room()
  r.state.day = 2
  r.state.settings.roles.medium = 1
  r.state.players[3].alive = false
  r.state.lastVote = { day: 1, round: 1, votes: [], exiled: '3' }
  say(r, '霊媒師です')
  expect(speak(r)).toMatchObject({ topic: 'outcome', subject: '3' })
  expect(r.state.log.at(-1)?.text).not.toContain('占')
  say(r, '人狼だった')
  expect(r.state.claims.at(-1)?.result).toEqual({ playerId: '3', isWolf: true })
})
it('reacts while a human owes a reply, and notices absent and rival roles first', () => {
  const r = room()
  r.turns = [{ kind: 'ask', name: 'まめ', from: '2', topic: 'opinion', line: 1 }]
  log(r.state, 'まめさん、だれがあやしい？', 'chat', '2')
  say(r, '私は占い師です')
  const m = view(r)
  const next = () => followup(m, discussion(m), false, zero)
  expect(next()?.kind).toBe('react')
  m.claims.unshift({ from: '3', day: 1, role: 'seer' })
  expect(next()?.reactionKind).toBe('rivalClaim')
  m.view.settings.roles.seer = 0
  expect(next()?.reactionKind).toBe('absent')
})
it('keeps unrelated questions and replaces one directed to the claimant', () => {
  for (const name of ['まめ', 'ソラ']) {
    const r = room()
    r.pending = {
      key: 'x',
      expires: 100,
      speaker: '2',
      intent: { kind: 'ask', name, topic: 'trust', key: 'x', question: 'だれを信じる？' },
    }
    apply(r, { type: 'message', id: '0', message: { type: 'claim', role: 'knight' } }, clock)
    expect(!!r.pending).toBe(name === 'ソラ')
  }
})
