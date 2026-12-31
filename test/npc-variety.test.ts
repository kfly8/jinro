import * as fc from 'fast-check'
import { it, expect } from 'vitest'
import { lobby, seat } from '../application/state'
import { mind } from '../application/session'
import { rejection, check } from '../application/check'
import { builtLines, fallback } from '../application/fallback'
import { prompt } from '../application/speech'
import { personas } from '../domain/npc/personas'
import type { Intent, Mind } from '../domain/npc/mind'
import { discussion } from '../domain/npc/conversation'
import { question, questionLines, type Topic } from '../domain/npc/questions'
import { reasons, reasonWords, reasonOf, type ReasonKind } from '../domain/npc/reasons'
import { cheers } from '../domain/npc/claim-phrases'
import { reactions, roomReply } from '../domain/npc/reactions'
import { fill, conveys } from '../domain/npc/wording'
import { evidence } from '../domain/npc/evidence'

const zero = () => 0
function village(self = 'ソラ') {
  const state = lobby('へや')
  state.day = 3
  state.phase = 'day'
  state.players = [self, 'こむぎ', 'まめ', 'フク', 'モカ', 'アオ', 'ムギ', 'ゲン'].map((name, index) => ({
    ...seat(String(index), name, index, index !== 1 && index !== 2),
    role: 'villager' as const,
  }))
  const m = mind({ state, game: 'g', counts: {}, hints: {} }, state.players[0], 1)
  for (const p of state.players.slice(1)) chat(m, p.id, 'やっほー')
  return m
}
function chat(m: Mind, from: string, text: string, day = 3) {
  m.view.log.push({
    id: m.view.log.length + 1,
    day,
    phase: 'day',
    channel: 'public',
    kind: 'chat',
    from,
    text,
  })
}
function ask(topic: Topic, question: string, name = ''): Intent {
  return { kind: 'ask', topic, question, name, key: '' }
}
const good: [Intent, string][] = [
  [ask('opinion', 'だれがあやしいと思う？', 'こむぎ'), 'ホッホウ、こむぎさん。だれがあやしいと思うのだ？'],
  [
    ask('why', 'ゲンさんの名前を出したのはどうして？', 'こむぎ'),
    'こむぎさん、わしの名前を出したのはどうしてかのう？',
  ],
  [
    ask('quiet', '静かな人とよく話す人、どっちに注目する？'),
    '次はみんなに質問であります！静かな人とよく話す人、どっちに注目するであります？',
  ],
  [ask('trust', '今いちばん信じてるのはだれ？', 'まめ'), 'まめさんよ、今いちばん信じてるのはだれかのう？'],
  [
    { kind: 'doubt', name: 'ゲン', why: '話し合いで疑われている' },
    '本官もゲンさんが気になるのであります。話し合いで名前が挙がっているからであります！',
  ],
  [
    { kind: 'doubt', name: 'ゲン', why: '話し合いで疑われている' },
    'あらあら、ゲンさんは話し合いで疑われてるねえ。お茶でも飲みながら、ちょっと気になるよ。',
  ],
  [
    { kind: 'doubt', name: 'フク', why: '言ったことと投票がちがう' },
    'ふむ、フクさんよ、言うたことと前回投票がちと違うのが気になるのう。',
  ],
  [
    { kind: 'answer', name: 'こむぎ', candidate: 'モカ', why: 'ただの勘' },
    'ふぉっふぉ、わしもモカさんが気になるのう。ただの勘じゃが。',
  ],
  [
    {
      kind: 'react',
      name: 'アオ',
      topic: '名乗るなら投票前がいいな。結果を比べられるから',
      source: '占い師はいつ名乗る？',
    },
    'あらあら、名乗るなら投票前がいいねえ。結果を比べられるからね。',
  ],
  [{ kind: 'support', name: 'アオ' }, 'アオさんの占い、焼きたてパンみたいに信じられるなあ。'],
  [
    { kind: 'conclude', name: 'フク', why: 'きのうの投票が気になる' },
    'ホッホウ、前回投票でフクさんがワガハイに票を入れたのが気になるのだ。',
  ],
  [
    { kind: 'claim', name: 'モカ', role: 'medium', wolf: false },
    'ホッホウ、ワガハイは霊媒師なのだ。前回投票で追放されたモカさんは人狼じゃなかった、なのだ。',
  ],
  [
    { kind: 'answer', name: 'まめ', candidate: 'まめ', why: 'ただの勘' },
    'まめさん、オイラの候補はまめさんだなあ。ただの勘だけど、気になって夜もパンが喉を通らないんだ。',
  ],
  [
    ask('why', 'なぜゲンさんを候補に挙げたの？', 'こむぎ'),
    'こむぎさん、どうしてゲンさんを候補にしたの？気になったワン',
  ],
  [
    {
      kind: 'react',
      name: 'こむぎ',
      topic: 'ゲンさんへの票が多ければ、理由を比べてみよう',
      source: 'ゲンさんが怪しい',
    },
    'ホッホウ、ゲンさんに票が集まるなら、その理由を比べてみるのだ。',
  ],
  [
    { kind: 'conclude', name: 'こむぎ', why: '占いで黒だと知らせた' },
    'こむぎさん、本官の占いで黒が出たであります。発車の合図はこの一点であります！',
  ],
  [
    { kind: 'conclude', name: 'モカ', why: '占いで黒だと知らせた' },
    'モカさんは黒って知らせたので、わたしはすごく不安ですぅ…',
  ],
  [
    { kind: 'conclude', name: 'ゲン', why: 'アオさんの占いでは黒だった' },
    'まめさん、アオさんの占いで黒だったゲンさんが怪しいと思うべ。',
  ],
  [
    {
      kind: 'react',
      name: 'まめ',
      topic: '票にも注目だね。ゲンさんの結果と同じだよ',
      source: 'ゲンさんが怪しい',
    },
    'まめさん、票にも注目だなあ。ゲンさんの結果とおんなじだべ。',
  ],
]
it.each(good)('accepts a paraphrase of %j: %s', (i, say) => {
  const m = village()
  // The asker is the one named in the question.
  if (i.kind === 'ask' && i.topic === 'why' && !say.includes('ゲンさん'))
    [m.view.players[0].name, m.view.players[7].name] = ['ゲン', 'ソラ']
  expect(rejection(say, m, i)).toBeUndefined()
  expect(check(JSON.stringify({ say }), m, i)?.say).toBe(say)
})
it('keeps observations out of feelings and resolves first-person names before pronouns', () => {
  const m = village()
  const i: Intent = { kind: 'conclude', name: 'ムギ', why: 'ただの勘' }
  expect(rejection('ホッホウ、前回投票の流れからムギさんにしぼるのだ。理由はただの勘なのだ。', m, i)).toBe(
    'inventedObservation',
  )
  for (const name of ['うち', 'わし']) {
    m.view.players[2].name = name
    expect(rejection('ムギさん、' + name + 'さんかな。ただの勘。', m, i)).toBeTruthy()
    expect(rejection('ムギさん、' + name + 'に一票。ただの勘。', m, i)).toBeTruthy()
    m.view.players[2].name = '小' + name
    expect(rejection('ムギさん、小' + name + 'さんかな。ただの勘。', m, i)).toBeTruthy()
  }
  expect(rejection('こむぎさん、モカさんが気になるのう。ただの勘じゃが。', m, good[7][0])).toBeUndefined()
})
it.each([
  [
    { kind: 'conclude', name: 'モカ', why: 'ただの直感' },
    'あたしゃなんとなくだけど、モカさんが怪しい気がするねえ。',
  ],
  [
    { kind: 'answer', name: 'まめ', candidate: 'モカ', why: 'ただの勘' },
    'オイラの勘だけど、モカさんがちょっと気になるなあ。',
  ],
  [{ kind: 'claim', role: 'seer', name: 'まめ', wolf: true }, 'うちが占い師っす！まめさんは人狼だったっす！'],
] as [Intent, string][])('accepts a loose voice for %j: %s', (i, say) => {
  expect(rejection(say, village(), i)).toBeUndefined()
})
it('takes a habit for no repetition, but the same line about somebody else for one', () => {
  const m = village('フク子')
  chat(m, '0', 'あらあら、アオさんの言葉は信じられるねえ。', 2)
  const say = (name: string, rest: string) =>
    rejection('あらあら、' + name + 'さんの' + rest, m, { kind: 'support', name })
  expect(say('モカ', '話なら、あたしは信じるよ。')).toBeUndefined()
  expect(say('モカ', '言葉は信じられるねえ。')).toBe('repeated')
})
it('may name the rival seers when asking whom to believe', () => {
  const m = village()
  const say = 'フクさんとアオさん、どっちの占いを信じたらいいと思うワン？'
  const i = ask('rivals', 'どの占い師を信用する？')
  expect(rejection(say, m, i)).toBe('incompleteQuestion')
  m.claims = ['3', '5'].map((from) => ({ from, day: 3, role: 'seer' as const }))
  expect(rejection(say, m, i)).toBeUndefined()
})
it('rejects substitutions, extra questions and other accusations', () => {
  const m = village()
  for (const [i, say] of [
    [good[0][0], 'こむぎさん、だれがあやしい？だれを信じる？'],
    [good[0][0], 'こむぎさん、だれを信じる？'],
    [good[1][0], 'こむぎさん、わしの名前を出したのはなぜ？'],
    [good[4][0], 'ゲンさんが気になる。きのうの投票だよ。'],
    [good[4][0], 'ゲンさんは疑われてる。モカさんも怪しい！'],
    [good[8][0], 'アオさん、投票まで待とう。'],
    [good[11][0], '霊媒師なのだ。モカさんは人狼じゃなかった、かもなのだ。'],
  ] as [Intent, string][])
    expect(rejection(say, m, i), say).toBeTruthy()
})
const kinds = Object.keys(reasons) as ReasonKind[]
function example(kind: ReasonKind, index: number) {
  const slot =
    (
      {
        rivals: '占い師',
        claimed: '占い師',
        declared: '占い師',
        result: '占い師',
        ballot: 'きのう',
      } as Partial<Record<ReasonKind, string>>
    )[kind] ?? 'アオ'
  return fill(reasons[kind].lines[index], slot)
}
it('recognizes every public reason and both forms of each reaction', () => {
  for (const kind of kinds)
    for (const index of [0, 1]) {
      const why = example(kind, index)
      expect(why).not.toMatch(/[黒白]/)
      expect(reasonOf(why)?.kind, why).toBe(kind)
      expect(conveys(reasons[kind], why), why).toBe(true)
      expect([...why].length).toBeLessThanOrEqual(24)
    }
  for (const rule of Object.values(reactions))
    for (const line of rule.lines) expect(conveys(rule, fill(line, 'アオさんへの一票')), line).toBe(true)
})
const speakable = kinds.filter((k) => !['voteGut', 'undecided'].includes(k))
it('checks all variants of each sampled persona and reason against swapped targets and unrelated evidence', async () => {
  const m = village()
  await fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 16 }),
      fc.constantFrom(...speakable),
      fc.integer({ min: 0, max: 1 }),
      (avatar, kind, index) => {
        const why = example(kind, index)
        const base = { why, reasonKind: kind }
        const intents: Intent[] = [
          { kind: 'conclude', name: 'モカ', ...base },
          { kind: 'conclude', name: 'モカ', confirm: true, ...base },
          { kind: 'answer', name: 'こむぎ', candidate: 'モカ', ...base },
        ]
        if (kind !== 'gut')
          intents.push(
            { kind: 'doubt', name: 'モカ', ...base },
            { kind: 'object', name: 'フク', candidate: 'モカ', ...base },
          )
        for (const i of intents) {
          for (const say of builtLines(i, { avatar, name: 'ソラ' })) {
            expect(rejection(say, m, i), say).toBeUndefined()
            expect(rejection(say.replaceAll('モカ', 'ムギ'), m, i), say).toBeTruthy()
          }
          const other =
            kind === 'ballot' || kind === 'votedMe' ? '占い師に人狼と言われた' : 'きのうの投票が気になる'
          const objection = i.kind === 'object' ? 'フクさんはまだ早い。' : ''
          expect(rejection(objection + 'モカさんだよ。' + other, m, i), kind).toBeTruthy()
        }
      },
    ),
    { numRuns: 350 },
  )
})
it('voices every built-in sentence in every avatar', () => {
  const m = village()
  const name = 'モカ',
    why = 'アオさんの占いで人狼と出た'
  const intents: Intent[] = [
    { kind: 'hello' },
    { kind: 'greet' },
    { kind: 'defend' },
    { kind: 'defend', why: '言った通りに投票した' },
    { kind: 'defend', candidate: name, why: '自分を疑ってきた' },
    { kind: 'object', name },
    { kind: 'object', name, candidate: 'フク', why },
    { kind: 'object', name, why: '占い師に人狼じゃないと言われた' },
    { kind: 'answer', name },
    { kind: 'support', name },
    { kind: 'doubt', name, why },
    { kind: 'claim', role: 'medium', name, wolf: true },
    { kind: 'claim', role: 'seer', name, wolf: false },
    ...good.filter(([i]) => i.kind === 'ask' && i.topic !== 'why').map(([i]) => i),
  ]
  for (const topic of Object.keys(questionLines) as Topic[]) {
    const name = ['switch', 'why', 'claim', 'vote', 'opinion', 'trust'].includes(topic) ? 'こむぎ' : ''
    const variants = questionLines[topic]('フク', topic === 'switch' ? 'アオ' : undefined)

    for (const text of variants) intents.push(ask(topic, text, name))
  }
  for (const reason of [why, 'ただの勘', 'ただの直感', 'こむぎさんも疑っている']) {
    intents.push(
      { kind: 'answer', name: 'こむぎ', candidate: name, why: reason },
      { kind: 'conclude', name, why: reason },
      { kind: 'conclude', name, why: reason, confirm: true },
    )
  }
  for (const reaction of Object.values(reactions))
    for (const line of reaction.lines)
      intents.push({
        kind: 'react',
        name,
        topic: fill(line, reaction === reactions.own ? 'フクさんへの一票' : 'フクさん'),
        about: Object.values(cheers).includes(reaction) ? 'claim' : undefined,
        source: 'こんにちは',
      })
  for (const [avatar, p] of personas.entries()) {
    for (const [key, lines] of Object.entries(p.built)) {
      if (typeof lines === 'string' || key === 'hello') continue
      if (['rival', 'fellow', 'own'].includes(key)) {
        expect([1, 2]).toContain(lines.length)
        continue
      }
      expect(new Set(lines).size).toBeGreaterThanOrEqual(['greet', 'defend'].includes(key) ? 2 : 3)
    }
    for (const i of intents)
      for (const say of builtLines(i, { avatar, name: 'ソラ' })) {
        expect(say).not.toMatch(/(それなら|じゃあ|だから).*\1/)
        expect(rejection(say, m, i), say).toBeUndefined()
      }
  }
})
it('names only the actual public speaker, ballot and seer, falling back for long names', () => {
  const m = village()
  chat(m, '1', 'モカが怪しい')
  m.votes = [{ day: 2, round: 1, exiled: null, votes: [{ from: '4', to: '0' }] }]
  m.claims = [{ from: '5', role: 'seer', day: 3, result: { playerId: '4', isWolf: true } }]
  const facts = () =>
    evidence(m)
      .get('4')!
      .map((e) => e.reason)
  expect(facts()).toEqual(
    expect.arrayContaining([
      'きのう自分に入れられた',
      'こむぎさんも疑っている',
      'アオさんの占いで人狼と出た',
    ]),
  )
  chat(m, '1', 'フクが怪しい')
  m.view.players[5].name = 'い'.repeat(25)
  m.votes[0].votes[0].random = true
  expect(facts()).toEqual(['占い師に人狼と言われた'])
})
it('draws unused wording across speakers while retaining semantic question keys', () => {
  const m = village()
  const first = question(m, discussion(m), zero)!.intent
  const reason = reasonWords(m, 'ただの勘', zero)
  const from = '2'
  m.turns = [
    { kind: 'ask', name: first.name, line: 1, topic: first.topic, wording: first.wording, from },
    { kind: 'ask', name: '', topic: 'quiet', line: 2, from },
  ]
  const next = question(m, discussion(m), zero)!.intent
  expect(next.topic).toBe(first.topic)
  expect(next.question).not.toBe(first.question)
  expect(next.key).not.toBe(first.key)
  const reply = roomReply(m, discussion(m), zero)!
  m.turns.unshift(
    { kind: 'react', line: 1, from, wording: reply.wording },
    { kind: 'conclude', line: 1, from, ...reason },
  )
  expect(roomReply(m, discussion(m), zero)?.wording).not.toBe(reply.wording)
  expect(reasonWords(m, 'ただの勘', zero).text).not.toBe(reason.text)
})
it('quotes only previous public speech, varies delivery and avoids near repeats', () => {
  const m = village(),
    i: Intent = { kind: 'greet' },
    self = { name: 'ソラ', avatar: 0 }
  const line = fallback(i, self, zero)
  chat(m, '0', '古い言葉は忘れたよ', 1)
  chat(m, '0', line, 2)
  chat(m, '0', 'ねえねえ、今日はよく晴れてるね。', 2)
  chat(m, '0', 'これはモカさんの考えを聞いてからにしたいな')
  expect(rejection('ねえねえ！今日は雨だよ', m, i)).toBe('repeated')
  expect(rejection('うん、フクさんの考えを聞いてからにしたいな', m, i)).toBe('repeated')
  expect(rejection('古い言葉は忘れたよ', m, i)).toBeUndefined()
  expect(fallback(i, self, zero, m)).not.toBe(line)
  const data = (n: number) => JSON.parse(prompt(m, i, () => n)[1].content)
  expect(data(0).自分の前の発言).toEqual(m.view.log.slice(-3).map((e) => e.text))
  expect(data(0).今回の話し方).not.toBe(data(0.99).今回の話し方)
})

it('separates names from reasons and keeps the direction of a public ballot', () => {
  const m = village()
  const i: Intent = { kind: 'conclude', name: 'モカ', why: 'きのう自分に入れられた' }
  expect(rejection('前回、モカさんがぼくに投票したのが気になるぞ。', m, i)).toBeUndefined()
  expect(rejection('前回、ぼくがモカさんに投票したんだ。', m, i)).toBeTruthy()
  m.view.players[4].name = '投票'
  expect(
    rejection('投票さんが気になるぞ。', m, { kind: 'doubt', name: '投票', why: 'きのうの投票が気になる' }),
  ).toBeTruthy()
  expect(rejection('投票さんだね。', m, { kind: 'answer', name: 'こむぎ', candidate: '投票' })).toBeTruthy()
})

function suspect(name: string, kind: ReasonKind): Intent {
  return { kind: 'conclude', name, why: example(kind, 0) }
}
it.each([
  ['namedWolf', 'ゲンさんの占いでアオさんに黒が出た'],
  ['namedWolf', 'ゲンさんがアオさんを占って人狼と出た'],
  ['namedWolf', 'アオさんの占いもゲンさんの占いも黒だった'],
  ['namedExileWolf', 'アオさんは霊媒師が黒と見たゲンさんに投票した'],
  ['namedMismatch', 'アオさんは言ったのと違ってゲンさんに入れた'],
  ['namedTrustWolf', 'アオさんが信じたゲンさんに人狼と出た'],
  ['doubter', 'ゲンさんもアオさんを疑ってる'],
  ['seerWolf', 'ゲンさんは占い師に人狼と言われてない'],
  ['seerWolf', 'ゲンさんは占い師に人狼と言われなかった'],
  ['seerWolf', 'ゲンさんは占い師に人狼と言われたけど、うそだと思う'],
  ['seerWolf', 'ゲンさんは占い師に人狼と言われた。だから安心'],
  ['namedWolf', 'アオさんの占いでゲンさんに黒が出ていない'],
  ['doubter', 'アオさんもゲンさんを疑っていない'],
  ['doubter', 'アオさんも疑ってないゲンさんだよ'],
  ['conflict', 'ゲンさんは同じ人に違う結果を出してない'],
  ['consistent', 'ゲンさんは言った通りに投票しなかった'],
  ['consistent', 'ゲンさんの票は話した候補と同じじゃない'],
  ['votedMe', 'ゲンさんにきのうぼくが入れた'],
  ['votedMe', 'ゲンさんがぼくに投票した。ありがとう'],
  ['gut', 'ゲンさん、ただの勘だよ'],
  ['gut', 'ゲンさんが笑ったから怪しい。勘だよ'],
  ['gut', 'ゲンさんが怪しい。さっきこっそり逃げたよ。ただの勘だけど'],
] as [ReasonKind, string][])('rejects a changed %s fact: %s', (kind, say) => {
  expect(rejection(say, village(), suspect('ゲン', kind))).toBeTruthy()
})
const switched = ask('switch', questionLines.switch('アオ', 'ゲン')[0], 'まめ')
const objection: Intent = { kind: 'object', name: 'ゲン' }
it.each([
  [suspect('モカ', 'votedMe'), 'ぼくは昨日モカさんへ投票した'],
  [suspect('モカ', 'gut'), 'モカさんが気になるのう。勘じゃが、しっぽのゆれが妙に見えたわい。'],
  [switched, 'まめさん、ゲンさんからアオさんに変えたのはなぜ？'],
  [ask('vote', questionLines.vote('ゲン')[0], 'こむぎ'), 'ゲンさん、こむぎさんに投票したのはどうして？'],
  [
    { kind: 'conclude', name: 'ゲン', why: '1日目に自分に入れられた' },
    'ゲンさんがきのうぼくに投票したのが気になる',
  ],
  [
    { kind: 'react', name: 'まめ', source: '', topic: fill(reactions.changed.lines[0], 'ゲンさん') },
    'ゲンさんに投票した時から考えは変わってないね',
  ],
  [
    { kind: 'react', name: 'まめ', source: '', topic: fill(reactions.agrees.lines[0], 'ゲンさん') },
    'まめさん、票にも注目。ゲンさんの結果と同じじゃない',
  ],
  [
    { kind: 'react', name: 'まめ', source: '', topic: fill(reactions.disagrees.lines[0], 'ゲンさん') },
    'ゲンさんの結果と逆じゃないね。どちらを信じる？',
  ],
  [
    { kind: 'react', name: 'まめ', source: '', topic: reactions.propose.lines[0] },
    '投票前に候補を一人ずつ出さないで',
  ],
  [objection, 'まだ早いけど、ゲンさんに決めたよ'],
  [objection, 'ゲンさんは白だよ。まだ早い'],
  [
    { ...objection, candidate: 'モカ', why: example('namedWolf', 0) },
    'ゲンさんは白だよ。まだ早い。候補はモカさん。アオさんの占いで人狼と出た。',
  ],
  [objection, 'ゲンさんは占い師だから、まだ早いよ'],
  [
    { ...objection, candidate: 'モカ', why: example('namedWolf', 0) },
    'ゲンさんはきっと占い師だよ。まだ早い。候補はモカさん。アオさんの占いで人狼と出た。',
  ],
] as [Intent, string][])('rejects a reversal of %j: %s', (i, say) => {
  expect(rejection(say, village(), i)).toBeTruthy()
})
it.each([
  'ぼくが疑われたのは正しい',
  'ぼくがあやしいのは当たってる',
  'ぼくは人狼かも',
  'ぼくは怪しいかも',
  'ぼくに投票していいよ',
  'ぼくに投票してね',
])('rejects a concession: %s', (say) => {
  expect(rejection(say, village(), { kind: 'defend' })).toBeTruthy()
})
it.each([
  [suspect('まめ', 'gut'), 'あらあら、まめさんかい。あたしゃの勘だけど、まめさんが怪しい気がするねえ。'],
  [suspect('アオ', 'gut'), 'クスクス、アオさんが怪しいかもね？ ボクの勘だけどね。'],
  [suspect('こむぎ', 'gut'), 'こむぎさん、ただの直感だが赤信号であります。'],
  [
    ask('why', questionLines.why('ゲン')[0], 'こむぎ'),
    'こむぎさん、ゲンさんの名前を出したのはどうしてだい？お茶でも飲みながら聞かせておくれ。',
  ],
  [
    ask('opinion', questionLines.opinion('')[0], 'まめ'),
    'あらあら、まめさん。今あやしいと思う人はいるかい？',
  ],
  [
    { kind: 'react', name: 'こむぎ', source: '', topic: fill(reactions.reasons.lines[0], 'ゲンさん') },
    'ホッホウ、票が集まったら、みんなの理由を見比べてみるのだ。',
  ],
  [{ kind: 'defend' }, '疑われる理由がわからないワン'],
  [{ kind: 'defend' }, 'ぼくに投票しているのは、まめさんだけだよ。ちがうよ'],
  [
    ask('switch', questionLines.switch('ソラ', 'ゲン')[0], 'まめ'),
    'まめさん、ぼくからゲンさんに変えたのはなぜ？',
  ],
  [
    ask('vote', questionLines.vote('ソラ')[0], 'こむぎ'),
    'こむぎさん、きのうわしに入れたのはどうしてかのう？',
  ],
  [ask('vote', questionLines.vote('ゲン')[0], 'こむぎ'), 'こむぎさん、ゲンさんに投票したのはどうして？'],
  [suspect('モカ', 'result'), 'モカさんの占いの結果が気になるだべ。'],
  [
    { kind: 'react', name: 'まめ', source: '', topic: fill(reactions.listen.lines[1], 'ゲンさん') },
    'ふぉっふぉ、ゲンさんに票が集まったら、そのわけを聞いてみようかのう。',
  ],
  [suspect('ゲン', 'namedMismatch'), 'ゲンさんは言ったのと違ってアオさんへ投票した'],
  [suspect('ゲン', 'votedMe'), 'ゲンさんがぼくへ投票した'],
  [{ ...objection, why: example('seerClear', 0) }, 'ゲンさんは占い師に人狼じゃないと言われた。まだ早いよ'],
  [suspect('ゲン', 'namedWolf'), 'アオさんの結果でゲンさんに人狼と出たよ'],
  [
    { ...objection, why: example('namedClear', 0) },
    'ゲンさんはアオさんの占いで人狼じゃないと出た。まだ早いよ',
  ],
] as [Intent, string][])('accepts natural wording for %j: %s', (i, say) => {
  expect(rejection(say, village(), i)).toBeUndefined()
})
it('matches a spaced name in the fact and the reply', () => {
  const m = village()
  m.view.players[5].name = 'ア オ'
  const i: Intent = { kind: 'doubt', name: 'ゲン', why: 'ア オさんの占いで人狼と出た' }
  expect(rejection('ゲンさんはアオさんの占いで人狼と出たよ', m, i)).toBeUndefined()
})

it('introduces an alternative candidate separately from the reason', () => {
  for (const kind of ['doubter', 'votedMe', 'rivals'] as const) {
    const why = example(kind, 0)
    const i: Intent = { kind: 'object', name: 'ゲン', candidate: 'モカ', why }
    for (const line of builtLines(i, { avatar: 0, name: 'ソラ' }))
      expect(line).toContain('候補はモカさん。' + why)
  }
})
it('allows a new claim even when its wording repeats', () => {
  const m = village()
  const say = '占い師だよ。ゲンさんは人狼だったよ。'
  chat(m, '0', say, 2)
  expect(rejection(say, m, { kind: 'claim', name: 'ゲン', role: 'seer', wolf: true })).toBeUndefined()
})
it('keeps the announced role in a later report', () => {
  const m = village()
  m.claims = [{ from: '0', day: 2, role: 'seer' }]
  const i: Intent = { kind: 'claim', role: 'seer', name: 'ゲン', wolf: true }
  expect(rejection('占いによるとゲンさんは人狼だったよ', m, i)).toBeUndefined()
  expect(rejection('ぼくは霊媒師だよ。占いによるとゲンさんは人狼だったよ', m, i)).toBe('invalidResult')
})
