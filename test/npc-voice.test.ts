import { expect, it } from 'vitest'
import { builtLines } from '../application/fallback'
import { npcNames } from '../application/players'
import { personas } from '../domain/npc/personas'
import { reactions } from '../domain/npc/reactions'
import { smalltalk } from '../domain/npc/smalltalk'
import { voiced } from '../domain/npc/voice'

const shared = [...Object.values(reactions), ...Object.values(smalltalk)].flatMap(({ lines }) => [...lines])
const voice = (name: string) => personas[npcNames.indexOf(name)].voice

it.each([
  ['ココ', 'ミケさんに票が行くか注目だね', 'ミケさんに票が行くか注目なのだ'],
  ['リク', 'ミケさんに票が行くか注目だね', 'ミケさんに票が行くか注目だな'],
  ['ゲン', '次の票も見てね。頼りにしてるよ', '次の票も見ておくれ。頼りにしてるぞ'],
  ['アオ', '候補を比べてから投票しよう', '候補を比べてから投票するであります'],
  ['ナナ', 'みんなで話そうよ', 'みんなで話しましょう'],
  ['ナナ', '力を合わせて人狼をさがそう', '力を合わせて人狼をさがしましょう'],
  ['マル', 'いっしょに遊ぼう', 'いっしょに遊ぶべ'],
  ['チコ', '何だったのか気になるね', '何だったのか気になるっすね'],
  ['フク', 'どこでそう思ったの', 'どこでそう思ったんだい？'],
  ['ハナ', 'ミケさんに入れた時から考えが変わったんだね', 'ミケさんに入れた時から考えが変わったのですね'],
  [
    'ゲン',
    'ミケさんに票が集まりそう。理由はみんな同じかな',
    'ミケさんに票が集まりそうじゃのう。理由はみんな同じかのう',
  ],
  ['ムギ', 'もう一度考えてみるね', 'もう一度考えてみるよ'],
  ['ムギ', 'どこでそう思ったの', 'どこでそう思ったの？'],
  ['ココ', '質問し合うのはどう', '質問し合うのはどうだろうか？'],
  ['ココ', '今夜はたのんだよ', '今夜はたのんだのだ'],
  ['ココ', 'どこから話そうか', 'どこから話そうか'],
  ['ココ', '守ってくれるの！ありがとう', '守ってくれるの！ありがとう'],
  // These two cry only once, at the end.
  ['モカ', 'お手がらだね。一歩前進だ', 'お手がらだね。一歩前進だワン'],
  ['ミケ', '候補がしぼれたね。残りの人を見よう', '候補がしぼれたね。残りの人を見ようにゃ'],
  // A poet and a chatty girl speak the plain way.
  ['ウタ', '今度も注目だね', '今度も注目だね'],
])('lets %s say 「%s」 as 「%s」', (name, text, say) => {
  expect(voiced(text, voice(name))).toBe(say)
})

it('knows the ending of every shared line', () => {
  // A new line that no rule matches would sound the same from everybody. Add it here only if that is fine.
  expect(shared.filter((text) => voiced(text, voice('ココ')) === text)).toEqual([
    'ねらいは{}さんか。当たりますように',
    '守ってくれるの！ありがとう',
    '深呼吸しよ、すー、はー',
    'じゃあ声を出してみよう、やっほー',
    '笑いがうつった、ふふっ',
    '背のびしてみよっか',
  ])
})

it('keeps the names and the words before an ending', () => {
  for (const text of shared) {
    for (const { voice } of personas) {
      const say = voiced(text, voice)
      expect(say.split('{}')).toHaveLength(text.split('{}').length)
      expect(say.slice(0, 3)).toBe(text.slice(0, 3))
      expect(say).not.toMatch(/undefined|[。！？]{2}/)
      if (voice.once) expect(say.split(voice.once).length).toBeLessThan(3)
    }
  }
})

it('leaves a name with an ending or a mark in it alone', () => {
  for (const name of ['あきだよ！', 'あきだよ！くん', 'まめ？！', '見よう。', '$&']) {
    expect(voiced(name + 'さんに入れたよ', voice('ココ'), name)).toBe(name + 'さんに入れたのだ')
    const i = { kind: 'reply', name: 'まめ', source: '', topic: name + 'さんに入れたよ', slot: name } as const
    for (const say of builtLines(i, { name: 'ココ', avatar: npcNames.indexOf('ココ') }))
      expect(say).toContain(name + 'さんに入れたのだ。')
  }
})

it('never repeats a cry or ends a question with a full stop', () => {
  for (const [avatar, { voice }] of personas.entries()) {
    for (const topic of shared) {
      for (const kind of ['react', 'reply'] as const) {
        for (const say of builtLines({ kind, name: 'まめ', source: '', topic }, { name: 'ソラ', avatar })) {
          expect(say).not.toMatch(/？[。！]/)
          if (/[たる]の$/.test(topic)) expect(say).toContain('？')
          if (voice.once) expect(say.split(voice.once).length, say).toBeLessThan(3)
        }
      }
    }
  }
})
