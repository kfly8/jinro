import { personas, type Persona } from '../domain/npc/personas'
import { names } from '../domain/roles'
import { pick, type Random } from '../domain/random'
import type { Intent, Mind } from '../domain/npc/mind'
import { reasonOf } from '../domain/npc/reasons'
import { previousLines, repeats } from './repetition'

type Speaker = { name: string; avatar: number }
function fieldsFor(i: Intent, self: Speaker) {
  return {
    r: i.kind === 'claim' || i.kind === 'declare' ? names[i.role] : '',
    me: self.name,
    n: 'name' in i ? (i.name ? i.name + 'さん' : 'みんな') : '',
    why: 'why' in i ? (i.why ?? '') : '',
    candidate: 'candidate' in i && i.candidate ? i.candidate + 'さん' : '',
    question: i.kind === 'ask' ? i.question : '',
    topic: i.kind === 'react' || i.kind === 'reply' ? i.topic : '',
  }
}
export function declaration(i: Extract<Intent, { kind: 'declare' }>) {
  if (i.fellow) return 'fellow'
  return i.name ? 'rival' : 'own'
}
// A denial and a doubt in the same voice. One sentence of the denial keeps the line within one bubble.
const denying = /ちが|違|じゃな|ではあり|うそ|早|足りな|どうかな|考えておくれ/
// Plain words of doubt, which a line that turns one back must have.
export const suspecting =
  /怪しい|あやしい|気にな[るりっ]|気にし|引っかか|候補(?!から|にし?な|にはし?な)|しぼ|絞|赤信号|黄色信号/
export function denials({ defend }: Persona['built']) {
  const sentences = defend.flatMap((line) => line.match(/[^。！!？?]+[。！!？?♪]*/g) ?? [])
  return sentences.map((s) => s.trim()).filter((s) => denying.test(s) && !/[？?]/.test(s))
}
function comebacks(built: Persona['built']) {
  const no = denials(built)
  const back = built.doubt.filter((line) => suspecting.test(line))
  return back.map((line, j) => no[j % no.length] + line.replaceAll('{n}', '{candidate}'))
}
function templates(i: Intent, built: Persona['built']) {
  if (i.kind === 'declare') return built[declaration(i)]
  if (i.kind === 'claim') return [i.wolf ? built.wolf : built.clear]
  if (i.kind === 'defend' && i.candidate) return comebacks(built)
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
  return templates(i, personas[self.avatar].built).map((line) => {
    const say = line.replace(/\{(\w+)\}/g, (_, key) => fields[key])
    if ([...say].length <= 60) return say
    if (i.kind === 'defend' && i.candidate)
      return 'ちがうよ。' + fields.candidate + 'が気になる。' + fields.why + '。'
    if (i.kind === 'ask') return fields.n + '、' + i.question
    if (i.kind === 'react') return fields.n + '、' + i.topic + '。'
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
