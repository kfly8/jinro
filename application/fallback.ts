import { personas } from '../domain/npc/personas'
import { names } from '../domain/roles'
import { pick, type Random } from '../domain/random'
import type { Intent } from '../domain/npc/mind'
import { gut } from '../domain/npc/strategy'

function fieldsFor(i: Intent, self: { name: string }) {
  return {
    r: i.kind === 'claim' ? names[i.role] : '',
    me: self.name,
    n: 'name' in i ? (i.name ? i.name + 'さん' : 'みんな') : '',
    why: 'why' in i ? (i.why ?? '') : '',
    question: i.kind === 'ask' ? i.question : '',
    topic: i.kind === 'react' ? i.topic : '',
  }
}
function rebuttal(i: Extract<Intent, { kind: 'object' | 'defend' }>, avatar: number) {
  const [start, end] = [
    ['', 'んだぞ！'],
    ['ねえねえ、', 'んだよ！'],
    ['ふむ、', 'のじゃ。'],
    ['ホッホウ、', 'のだ。'],
    ['……', '。'],
    ['', 'んだよ♪'],
    ['クスクス、', 'よ。'],
    ['あらあら、', 'よ。'],
    ['', 'のであります！'],
    ['あわわ、', 'んですぅ。'],
    ['', 'んだなあ。'],
    ['…', 'んですわ。'],
    ['', 'んだワン。'],
    ['月の夜、', '。'],
    ['おら、', 'んだべ。'],
    ['うち、', 'っす！'],
    ['アタイ、', 'にゃ。'],
  ][avatar]
  if (i.kind === 'defend') return start + '人狼じゃない。' + i.why + end
  const extra = i.why ? (i.candidate ? i.candidate + 'さんは' : '') + i.why + '。' : ''
  const line = start + i.name + 'さんに決めるのはまだ早い' + end + extra
  return [...line].length <= 60 ? line : i.name + 'さんはまだ早い。' + extra
}

function shorten(i: Intent, say: string, name: string) {
  if ([...say].length <= 60) return say
  if (i.kind === 'ask') return name + '、' + i.question
  if (i.kind === 'react') return name + '、' + i.topic + '。'
  return say
}

export function fallback(i: Intent, self: { name: string; avatar: number }, random: Random) {
  if (i.kind === 'object' || (i.kind === 'defend' && i.why)) return rebuttal(i, self.avatar)
  const built = personas[self.avatar].built
  if (i.kind === 'answer' && i.candidate && i.why)
    return fallback({ kind: 'conclude', name: i.candidate, why: i.why }, self, random)
  if (i.kind === 'conclude' && i.confirm)
    return personas[self.avatar].vote.replace('{why}', i.why).replace('{n}', () => i.name + 'さん')
  if (i.kind === 'conclude' && i.why === gut)
    return personas[self.avatar].hunch.replace('{n}', () => i.name + 'さん')
  const line = i.kind === 'claim' ? (i.wolf ? built.wolf : built.clear) : pick(built[i.kind], random)
  const fields: Record<string, string> = fieldsFor(i, self)
  const say = line.replace(/\{(\w+)\}/g, (_, key) => fields[key])
  return shorten(i, say, fields.n)
}
