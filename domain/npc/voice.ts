// The shared replies are written once in a plain voice. Each avatar speaks them with its own sentence endings,
// and keeps the plain ones it does not list.
export interface Voice {
  // After a plain verb or adjective: 「早いよ」 and 「気になるね」.
  tell?: string
  feel?: string
  // After a noun: 「前進だよ」 and 「注目だね」.
  noun?: string
  nounFeel?: string
  // 「〜するんだね」, without 「んだね」.
  see?: string
  // 「〜かな」 and the question 「〜の」, without them.
  wonder?: string
  ask?: string
  // After 「〜て」.
  request?: string
  // 「見よう」 as it is, as 「見る」, or as 「見」 before 「ましょう」.
  suggest?: [form: 'let' | 'plain' | 'polite', ending: string]
  // An ending that a line holds at most once, as its last word.
  once?: string
}
type Kind = Exclude<keyof Voice, 'once' | 'suggest'>

const rows = {
  let: 'おこそとのぼもろご',
  plain: 'うくすつぬぶむるぐ',
  polite: 'いきしちにびみりぎ',
}
function suggestion(stem: string, form: 'let' | 'plain' | 'polite') {
  if (form === 'let') return stem + 'う'
  if (stem.endsWith('しよ')) return stem.slice(0, -2) + (form === 'plain' ? 'する' : 'し')
  if (stem.endsWith('よ')) return stem.slice(0, -1) + (form === 'plain' ? 'る' : '')
  return stem.slice(0, -1) + rows[form][rows.let.indexOf(stem.at(-1)!)]
}
const question = /(?:[たる]の|のはどう)$/
// The first match decides. The first group stays.
const endings: [Kind | 'suggest', RegExp, string?][] = [
  // What the speaker does is told, not felt.
  ['tell', /^(.*(?:考えてみる|整理する|しまっておく|にしてる|待ってる))ね$/],
  // 「たのんだよ」 is a past tense.
  ['tell', /^(.*たのんだ)よ$/],
  ['see', /^(.+)んだ[ねよな]?$/],
  // 「集まりそう」 is a guess and 「話そう」 a suggestion.
  ['nounFeel', /^(.*[きしちにりけせてねれ]そう)(?:だね)?$/],
  ['wonder', /^(.+?)(?:かなあ?|だろう)$/],
  ['wonder', /^(.*のはどう)$/],
  ['suggest', /^(.*[^どとも][おこそとのぼもろごよ])う(?:か|かな|よ|ね|な)?$/],
  ['nounFeel', /^(.+)だ(?:よね|ね|なあ?)$/],
  ['noun', /^(.+)だよ?$/],
  ['request', /^(.+[^っ]て|.+って)(?:よ|ね|ほしいな?)?$/],
  ['ask', /^(.+[たる])の$/],
  ['feel', /^(.*かも)$/, 'しれない'],
  ['feel', /^(.+[うくすつぬぶむるぐたい])(?:よね|ね|なあ?)$/],
  ['tell', /^(.+[うくすつぬぶむるぐたい])[よぞ]?$/],
]
// Set phrases, and questions to oneself.
const fixed = /(?:ありがとう|それは残念|うん|しようかな|から話そうか)$/
function sentence(text: string, voice: Voice) {
  if (fixed.test(text)) return text
  for (const [kind, pattern, link = ''] of endings) {
    const stem = text.match(pattern)?.[1]
    if (stem === undefined) continue
    if (kind === 'suggest')
      return voice.suggest ? suggestion(stem, voice.suggest[0]) + voice.suggest[1] : text
    return voice[kind] === undefined ? text : stem + link + voice[kind]
  }
  return text
}
const SLOT = '\u0000'
// The slot holds a name, which may contain anything, even 「だよ！」.
export function voiced(text: string, voice: Voice, slot = ''): string {
  if (slot) return voiced(text.replace(slot, SLOT), voice).replace(SLOT, () => slot)
  const parts = text.split(/([。！？]+)/)
  const last = parts.findLastIndex((part, j) => j % 2 === 0 && part)
  return parts
    .map((part, j) => {
      if (j % 2 || !part || (voice.once && j !== last)) return part
      // 「人狼って言うの！」 is a surprise.
      if (part.endsWith('の') && parts[j + 1]?.startsWith('！')) return part
      const say = sentence(part, voice)
      return question.test(part) && !parts[j + 1] ? say + '？' : say
    })
    .join('')
}
