import type { Mind, Turn } from './mind'
import type { Game } from '../game'
import { today, opinion } from './conversation'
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

type PublicDay = Pick<Game, 'day' | 'log' | 'claims' | 'players'>
export function accusations(s: PublicDay, id: string, turns: Turn[] = []) {
  const player = s.players.find((p) => p.id === id)!
  const reports = s.claims
    .filter((c) => c.day === s.day && c.result?.playerId === id && c.result.isWolf)
    .map((c) => ({ from: c.from, line: c.line ?? 0, direct: true }))
  const human = s.log
    .filter(
      (e) =>
        e.day === s.day &&
        e.phase === 'day' &&
        e.channel === 'public' &&
        e.kind === 'chat' &&
        e.from !== id &&
        s.players.some((p) => p.id === e.from && !p.isNpc) &&
        opinion(e.text, player.name, s.players) > 0,
    )
    .map((e) => ({ from: e.from!, line: e.id, direct: true }))
  const npc = turns.filter((t) => t.target === id).map((t) => ({ from: t.from, line: t.line, direct: false }))
  return [...reports, ...human, ...npc].sort((a, b) => a.line - b.line)
}

// Compare raw log ids here, before projection renumbers them.
export function freshAccuser(s: PublicDay, id: string, turns?: Turn[]) {
  const last = s.log.findLast((e) => e.day === s.day && e.from === id && e.channel === 'public')
  const fresh = accusations(s, id, turns).filter((a) => !last || a.line > last.id)
  if (fresh.some((a) => a.direct) || new Set(fresh.map((a) => a.from)).size >= 2) return fresh.at(-1)?.from
}
