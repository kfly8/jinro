import type { Mind } from '../domain/npc/mind'

export function previousLines({ view }: Mind) {
  return view.log
    .filter(
      (e) =>
        (e.kind === 'chat' || e.kind === 'claim') &&
        e.channel === 'public' &&
        e.from === view.you.id &&
        e.day >= view.day - 1,
    )
    .map((e) => e.text)
}
function clean(text: string) {
  return text.normalize('NFKC').replace(/[\p{P}\s♪]/gu, '')
}
export function repeats(m: Mind, say: string) {
  const names = m.view.players
    .map((p) => clean(p.name))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
  function anonymous(text: string) {
    for (const name of names) text = text.replaceAll(name, '')
    return text
  }
  const line = clean(say)
  const prefix = [...line].slice(0, 6)
  const chars = [...anonymous(line)]
  const runs = new Set<string>()
  for (let j = 0; j + 12 <= chars.length; j++) runs.add(chars.slice(j, j + 12).join(''))
  return previousLines(m).some((previous) => {
    const old = clean(previous)
    if (line === old || (prefix.length === 6 && old.startsWith(prefix.join('')))) return true
    const rest = anonymous(old)
    return [...runs].some((run) => rest.includes(run))
  })
}
