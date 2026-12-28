import { player } from '../domain/game'
import { advancePhase } from '../domain/phases'
import { humans, type State, type Clock } from './state'

export function startTimer(s: State, now: number) {
  const phase = s.phase
  const seconds = {
    lobby: 0,
    role: 60,
    night: 60,
    morning: 15,
    day: s.settings.daySeconds,
    vote: 45,
    runoff: 30,
    verdict: 25,
    hunter: 25,
    ended: 0,
  }[phase]
  s.started = now
  const quick: Partial<Record<State['phase'], number>> = { night: 8, day: 10, morning: 5, verdict: 8 }
  const duration = humans(s).some((p) => p.alive) ? seconds : (quick[phase] ?? 3)
  s.endsAt = seconds ? now + 1000 * duration : null
  for (const p of s.players) p.ready = false
}

function readyAt(s: State) {
  if (s.endsAt === null) return null
  const active = humans(s).filter((p) => p.connected && p.alive)
  if (s.phase === 'hunter') return player(s, s.hunter!).choice ? s.started : s.endsAt
  if (!active.length || !active.every((p) => p.ready)) return s.endsAt
  return s.started + (s.phase === 'night' ? 8000 : 0)
}
function hostAt(s: State) {
  const host = humans(s).find((p) => p.isHost)
  if (host?.connected || !humans(s).some((p) => p.connected)) return null
  return host ? (host.offline ?? 0) + 60000 : 0
}
export function deadline(s: State) {
  return Math.min(readyAt(s) ?? Infinity, hostAt(s) ?? Infinity)
}
export function advance(s: State, c: Clock, reasons?: Record<string, string>) {
  if ((hostAt(s) ?? Infinity) <= c.now) {
    const next = humans(s).find((p) => p.connected)
    for (const p of s.players) p.isHost = p === next
  }
  if ((readyAt(s) ?? Infinity) > c.now) return
  const serial = s.serial
  advancePhase(s, c.random, reasons)
  if (serial !== s.serial) startTimer(s, c.now)
}
