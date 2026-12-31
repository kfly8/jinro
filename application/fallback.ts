import { personas, type Persona } from '../domain/npc/personas'
import { names } from '../domain/roles'
import { pick, type Random } from '../domain/random'
import type { Intent, Mind } from '../domain/npc/mind'
import { reasonOf } from '../domain/npc/reasons'
import { voiced } from '../domain/npc/voice'
import { previousLines, repeats } from './repetition'

type Speaker = { name: string; avatar: number }
function fieldsFor(i: Intent, self: Speaker) {
  return {
    r: i.kind === 'claim' || i.kind === 'declare' ? names[i.role] : '',
    me: self.name,
    n: 'name' in i ? (i.name ? i.name + 'さん' : 'みんな') : '',
    why: 'why' in i ? (i.why ?? '') : '',
    candidate: 'candidate' in i && i.candidate ? i.candidate + 'さん' : '',
    question: i.kind === 'ask' ? (i.spoken ?? i.question) : '',
    topic: i.kind === 'react' || i.kind === 'reply' ? i.topic : '',
  }
}
export function declaration(i: Extract<Intent, { kind: 'declare' }>) {
  if (i.fellow) return 'fellow'
  return i.name ? 'rival' : 'own'
}
// Plain words of doubt, which a line that turns one back must have.
export const suspecting =
  /怪しい|あやしい|気にな[るりっ]|気にし|引っかか|候補(?!から|にし?な|にはし?な)|しぼ|絞|赤信号|黄色信号/
function templates(i: Intent, built: Persona['built']) {
  if (i.kind === 'declare') return built[declaration(i)]
  if (i.kind === 'claim') return [i.wolf ? built.wolf : built.clear]
  if (i.kind === 'defend' && i.candidate) return built.comeback
  if (i.kind === 'defend' && i.why) return built.justify
  if (i.kind === 'answer' && i.candidate) return built.candidate
  if (i.kind === 'conclude' && i.confirm) return built.vote
  if (i.kind === 'conclude' && (i.reasonKind ?? reasonOf(i.why)?.kind) === 'gut') return built.hunch
  return built[i.kind]
}
export function builtLines(i: Intent, self: Speaker) {
  const fields: Record<string, string> = fieldsFor(i, self)
  if (i.kind === 'object' && i.why)
    fields.extra = (fields.candidate ? '候補は' + fields.candidate + '。' : '') + fields.why + '。'
  else fields.extra = ''
  const { built, voice } = personas[self.avatar]
  const slot = 'slot' in i ? i.slot : undefined
  const topic = fields.topic && voiced(fields.topic, voice, slot)
  const plain = fields.topic && voiced(fields.topic, {}, slot)
  return templates(i, built).map((line) => {
    // An ending used once per line may already be in the frame.
    const words: Record<string, string> = {
      ...fields,
      topic: voice.once && line.includes(voice.once) ? plain : topic,
    }
    // A question brings its own mark.
    const frame = words.topic?.endsWith('？') ? line.replace(/(\{topic\})[。！]/, '$1') : line
    const say = frame.replace(/\{(\w+)\}/g, (_, key) => words[key])
    if ([...say].length <= 60) return say
    if (i.kind === 'defend' && i.candidate)
      return 'ちがうよ。疑ってきた' + fields.candidate + 'のほうが気になる。'
    if (i.kind === 'ask') return fields.n + '、' + fields.question
    if (i.kind === 'react') return fields.n + '、' + topic + '。'
    if (i.kind === 'object') return fields.n + 'はまだ。' + fields.extra
    return say
  })
}
export function fallback(i: Intent, self: Speaker, random: Random, m?: Mind) {
  const options = builtLines(i, self)
  if (!m) return pick(options, random)
  const fresh = options.filter((say) => !repeats(m, say))
  if (fresh.length) return pick(fresh, random)
  const previous = previousLines(m)
  const unused = options.filter((say) => !previous.includes(say))
  return pick(unused.length ? unused : options, random)
}
