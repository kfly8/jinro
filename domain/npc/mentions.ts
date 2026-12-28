import type { Mind } from './mind'
import type { Game } from '../game'
import { today } from './conversation'
export function latestMention(m: Mind, lines = today(m)) {
  const v = m.view
  const self = v.players.find((p) => p.id === v.you.id)!
  return lines.findLast((e) => e.kind === 'chat' && e.from !== self.id && e.text.includes(self.name))
}

export function directQuestion(m: Mind, lines = today(m)) {
  const self = m.view.players.find((p) => p.id === m.view.you.id)!

  const last = lines.findLast((e) => e.from === self.id)?.id ?? 0
  return lines.findLast(
    (e) =>
      e.id > last &&
      e.kind === 'chat' &&
      e.text.includes(self.name) &&
      !m.view.players.some(
        (p) =>
          p.alive && p.isNpc && e.text.includes(p.name) && e.text.indexOf(p.name) < e.text.indexOf(self.name),
      ) &&
      /[?？]|どう思う|教えて|なぜ|どうして/.test(e.text) &&
      m.view.players.some((p) => p.id === e.from && p.alive && !p.isNpc),
  )
}

// Needs the full state: a projected log is renumbered per viewer, so its ids do not match `line`.
export function freshAccuser(s: Pick<Game, 'day' | 'log' | 'claims'>, id: string) {
  const latest = s.claims.findLast((c) => c.day === s.day && c.result?.playerId === id && c.result.isWolf)
  if (!latest) return
  const lastLine = s.log.findLast((e) => e.day === s.day && e.from === id && e.channel === 'public')
  if (!lastLine || (latest.line ?? 0) > lastLine.id) return latest.from
}
