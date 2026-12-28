import { enter, type Game } from './game'
import { finish } from './winner'
import { night } from './night'
import { vote } from './vote'
import { shoot } from './companions'
import type { Random } from './random'

export function advancePhase(s: Game, random: Random, reasons?: Record<string, string>) {
  // Resolve only after the announcement, including after the last hunter.
  if (s.phase === 'morning' || s.phase === 'verdict') finish(s)
  switch (s.phase) {
    case 'role':
    case 'verdict':
      enter(s, 'night')
      break
    case 'night':
      night(s, random)
      break
    case 'morning':
      enter(s, 'day')
      break
    case 'day':
      enter(s, 'vote')
      break
    case 'vote':
    case 'runoff':
      vote(s, random, reasons)
      break
    case 'hunter':
      shoot(s, random)
      break
  }
}
