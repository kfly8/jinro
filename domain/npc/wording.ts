import { pick, type Random } from '../random'
import type { Mind } from './mind'

export function chooseWords(
  m: Mind,
  group: string,
  lines: readonly string[],
  random: Random,
  extra: string[] = [],
) {
  const used = new Set([...(m.turns ?? []).map((t) => t.wording), ...extra])
  const choices = lines.map((text, index) => ({ text, wording: group + '/' + index }))
  const fresh = choices.filter((c) => !used.has(c.wording))
  return pick(fresh.length ? fresh : choices, random)
}

export type Phrase = { lines: readonly string[]; requires: RegExp[]; excludes?: RegExp; slotPattern?: RegExp }
export function phrase(
  requires: RegExp[],
  first: string,
  second: string,
  excludes?: RegExp,
  slotPattern?: RegExp,
): Phrase {
  return { requires, lines: [first, second], excludes, slotPattern }
}
// Match the predicate, not a general negative ending (e.g. unanswered questions).
const denied = [
  /(?:言われ|出し|出さ|出|疑っ|うたがっ|怪しん|あやしん|投票し|入れ|信じ|名乗っ|伝え|知らせ)(?:[てで]い?)?(?:な[いかく]|ません)/,
  /(?:同じ|逆|一緒|通り|どおり|勘|直感)(?:じゃ|では)(?:な[いかく]|ありません)/,
  /(?:うそ|嘘)だ|だから安心/,
]
export function negated(say: string) {
  return denied.some((pattern) => pattern.test(say))
}
export function conveys(rule: Phrase, say: string) {
  return rule.requires.every((r) => r.test(say)) && !rule.excludes?.test(say) && !negated(say)
}

// The slot holds a public name, role or day. Never interpret a player's name as a pattern.
export function fill(line: string, slot: string) {
  return line.replace('{}', () => slot)
}
export function identify<K extends string>(table: Record<K, Phrase>, text: string) {
  for (const kind of Object.keys(table) as K[]) {
    for (const line of table[kind].lines) {
      if (line === text) return { kind, slot: '' }
      const [before, after] = line.split('{}')
      if (
        after !== undefined &&
        text.startsWith(before) &&
        text.endsWith(after) &&
        text.length > before.length + after.length
      )
        return { kind, slot: text.slice(before.length, text.length - after.length) }
    }
  }
}
