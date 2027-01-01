import { CHAT_MAX } from '../shared/protocol'

/** What each key types: tap, then flick left, up, right and down. A space is an unused direction. */
export const flicks: Record<string, string> = {
  あ: 'あいうえお',
  か: 'かきくけこ',
  さ: 'さしすせそ',
  た: 'たちつてと',
  な: 'なにぬねの',
  は: 'はひふへほ',
  ま: 'まみむめも',
  や: 'や ゆ よ',
  ら: 'らりるれろ',
  わ: 'わをんー ',
  '、': '、。？！ ',
}
export const rows = Object.keys(flicks).filter((row) => row !== '、')
export type Key = { row: string; kana?: string }
export type Mark = '゛' | '゜' | '小'

const LARGE: Record<string, string> = {
  ぁ: 'あ',
  ぃ: 'い',
  ぅ: 'う',
  ぇ: 'え',
  ぉ: 'お',
  っ: 'つ',
  ゃ: 'や',
  ゅ: 'ゆ',
  ょ: 'よ',
}
const SMALL = Object.fromEntries(Object.entries(LARGE).map(([small, large]) => [large, small]))
// Exact input also finds voiced and small variants.
const plain = (c: string) => LARGE[c] ?? c.normalize('NFD')[0]
const marked = (c: string, mark: Mark) =>
  mark === '小' ? SMALL[c] : (c + (mark === '゛' ? '\u3099' : '\u309a')).normalize('NFC')

export const rowOf: Record<string, string> = {}
for (const row of rows) {
  for (const c of flicks[row].replaceAll(' ', '')) {
    for (const kana of [c, marked(c, '゛'), marked(c, '゜'), marked(c, '小')])
      if (kana?.length === 1) rowOf[kana] = row
  }
}

/** Adds a mark to the last character typed, or takes the same mark off again. */
export function withMark(key: Key, mark: Mark): Key {
  const now = key.kana ?? key.row
  const next = marked(plain(now), mark)
  if (!rowOf[next]) return key
  return { row: key.row, kana: next === now ? plain(now) : next }
}

const hira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
const kata = (s: string) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96))

const hits = (key: Key, c: string) => rowOf[c] === key.row && (!key.kana || plain(key.kana) === plain(c))

// Each word is text[:reading]. A star makes it optional when typing.
export const sentences = `
N が* あやしい
N は* どう* 思う:おもう ？
N を* 信じる:しんじる
N は* 人狼:じんろう だと* 思う:おもう
N は* あやしくない
N は* 人狼:じんろう じゃない と* 思う:おもう
N は* 本物:ほんもの の* 占い師:うらないし だと* 思う:おもう
N は* にせもの だと* 思う:おもう
N の* 占いは:うらないは 本当:ほんとう ？
N は* うそを* ついてる
N に* 投票する:とうひょうする
N は* だれが あやしい ？
N を* 占って:うらなって
N を* 守って:まもって
N の* 役は:やくは なに ？
N の* 話を:はなしを 聞きたい:ききたい
N は* 静かだね:しずかだね
どうして N が* あやしいの ？
どうして そう 思うの:おもうの ？
だれが あやしい ？
だれに 投票する:とうひょうする ？
わたしは 人狼じゃない:じんろうじゃない よ*
わたしは 村人だよ:むらびとだよ
わたしは 占い師だよ:うらないしだよ
わたしじゃない よ*
わたしも そう 思う:おもう
まだ 分からない:わからない
まだ 決められない:きめられない
そう 思う:おもう
ちがう と* 思う:おもう
こわい 音が:おとが したね
音は:おとは 聞こえなかった:きこえなかった
みんなは どう 思う:おもう ？
どう 思う:おもう ？`
  .trim()
  .split('\n')

const WORDS = `
あやしい 信じる:しんじる 思う:おもう 人狼:じんろう 占い師:うらないし 村人:むらびと 騎士:きし 霊媒師:れいばいし ハンター 猫又:ねこまた てるてる坊主:てるてるぼうず 狂人:きょうじん 妖狐:ようこ
わたし ぼく おれ みんな だれ なに どこ いつ どうして なんで どう 今日:きょう 昨日:きのう 昨夜:ゆうべ 夜:よる 朝:あさ 明日:あした さっき 最初:さいしょ 最後:さいご
おはよう ありがとう ごめんね まって なるほど たしかに いいよ やった こわい びっくりした よろしくね おもしろい すごい
本物:ほんもの にせもの 本当:ほんとう うそ 役:やく 名前:なまえ 投票:とうひょう 追放:ついほう 占い:うらない 結果:けっか 理由:りゆう 味方:みかた 話:はなし 音:おと 村:むら
思った:おもった 言った:いった 言ってた:いってた 聞いた:きいた 聞いて:きいて 見た:みた 見て:みて 教えて:おしえて 考える:かんがえる 考えて:かんがえて 決めた:きめた 決めよう:きめよう 選んだ:えらんだ 選ぼう:えらぼう 入れた:いれた 入れる:いれる 信じて:しんじて 信じない:しんじない 疑ってる:うたがってる 守った:まもった 占った:うらなった かばってる だまってる 変わった:かわった 静か:しずか
はい いいえ うん ううん ちがう そう だから でも じゃあ たぶん 絶対:ぜったい ちょっと とても もっと まだ もう やっぱり いちばん`
  .trim()
  .split(/\s+/)
const TAILS = `
が は を に の も と で か ね よ から けど より まで だけ って だ です ます ない する した してる かも かな だよ だね じゃない でしょ`
  .trim()
  .split(/\s+/)

const parse = (w: string) => {
  const free = w.endsWith('*')
  const [text, kana] = w.replace('*', '').split(':')
  return { text, kana: text === '？' ? '' : hira(kana ?? text), free }
}

export const attack = 'N を* おそう'
type Word = ReturnType<typeof parse>
const templates = [...sentences, attack].map((line) => ({
  parts: line.split(' ').map(parse),
  wolvesOnly: line === attack,
}))
const dictionary = WORDS.map(parse)
const tails = TAILS.map(parse)

// Match a prefix of each word. Cutting a word short costs less than skipping it.
function cut(remaining: number, more: boolean) {
  return more && remaining ? 0.2 : remaining * 0.05
}
function cost(tokens: Key[], words: Word[], i = 0, w = 0): number {
  if (w === words.length) return i === tokens.length ? 0 : Infinity
  const { kana, free } = words[w]
  if (i === tokens.length) return kana.length * 0.05 + cost(tokens, words, i, w + 1)
  let best = !kana || free ? (kana ? 0.35 : 0) + cost(tokens, words, i, w + 1) : Infinity
  for (let n = 0; n < kana.length && i + n < tokens.length && hits(tokens[i + n], kana[n]); n++) {
    const done = i + n + 1
    best = Math.min(best, cut(kana.length - n - 1, done < tokens.length) + cost(tokens, words, done, w + 1))
  }
  return best
}

export const typed = (keys: Key[]) => keys.map((k) => k.kana ?? k.row).join('')

type Context = { living: string[]; dead?: string[]; recent?: string[]; draft?: string; wolves?: boolean }

function idle(names: string[], draft: string) {
  const starters = [...new Set([...names, 'わたし', 'みんな'])]
  if (!draft) return starters
  return starters.some((name) => draft.endsWith(name))
    ? ['が', 'は', 'を', 'に', 'の', 'と', 'も']
    : ['。', '？', '！', 'よ', 'ね', 'から', 'けど']
}

export function candidates(
  keys: Key[],
  { living, dead = [], recent = [], draft = '', wolves = false }: Context,
) {
  const names = [...living, ...dead]
  const fits = (text: string) => draft.length + text.length <= CHAT_MAX
  if (!keys.length) return idle(names, draft).filter(fits)
  const found: { text: string; score: number }[] = []
  const add = (parts: Word[], prior: number) => {
    const score = cost(keys, parts) + prior
    if (score < Infinity) found.push({ text: parts.map((p) => p.text).join(''), score })
  }
  const near = (name: string) => (recent.some((line) => line.includes(name)) ? 0 : 0.12)
  const person = (text: string) => ({ text, kana: hira(text.normalize('NFC')), free: false })
  const afterName = names.some((n) => draft.endsWith(n))
  templates.forEach(({ parts, wolvesOnly }, i) => {
    if (!wolves && wolvesOnly) return
    const prior = i * 0.015
    if (afterName && parts[0].text === 'N') add(parts.slice(1), prior - 0.8)
    const weight = prior + (draft ? 0.6 : 0)
    if (!parts.some((p) => p.text === 'N')) return add(parts, weight)
    for (const name of living)
      add(
        parts.map((p) => (p.text === 'N' ? person(name) : p)),
        weight + near(name),
      )
  })
  for (const name of names) add([person(name)], (draft ? 0 : 0.1) + near(name))
  dictionary.forEach((w) => add([w], draft ? 0 : 0.2))
  tails.forEach((w) => add([w], draft ? 0 : 0.7))
  const raw = typed(keys)
  const words = found
    .sort((a, b) => a.score - b.score)
    .map((f) => f.text)
    .filter(fits)
  // A flick means exact typing. Plain taps are usually short for a word, with the characters next to it.
  const options = keys.some((k) => k.kana)
    ? [raw, ...words.slice(0, 10), kata(raw)]
    : [...words.slice(0, 1), raw, ...words.slice(1)]
  return [...new Set(options.filter(fits))].slice(0, 12)
}
