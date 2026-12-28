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
export function fallback(i: Intent, self: { name: string; avatar: number }, random: Random) {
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
  if ([...say].length > 60 && i.kind === 'ask') return fields.n + '、' + i.question
  if ([...say].length > 60 && i.kind === 'react') return fields.n + '、' + i.topic + '。'
  return say
}
