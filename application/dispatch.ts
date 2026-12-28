import type { ClientMessage } from '../shared/protocol'
import { canRead } from '../domain/visibility'
import { apply, type Session } from './director'
import { deadline, Invalid } from './room'
import type { Clock, State } from './state'

function audience(s: State, id: string, m: ClientMessage) {
  return (viewer: string) => {
    if (viewer === id) return true
    const p = s.players.find((q) => q.id === viewer)!
    if (m.type === 'chat') return canRead(p, m.channel)
    return !p.alive || !['target', 'sleep'].includes(m.type)
  }
}

export function dispatch(r: Session, id: string, m: ClientMessage, c: Clock) {
  const old = r.state.serial
  const due = deadline(r.state) <= c.now
  if (due) {
    apply(r, { type: 'tick' }, c)
    // A late action belongs to the phase that has just ended, but leaving always counts.
    if (old !== r.state.serial && m.type !== 'leave') return { kind: 'late' } as const
  }
  try {
    apply(r, { type: 'message', id, message: m }, c)
  } catch (e) {
    if (!(e instanceof Invalid)) throw e
    return { kind: 'forbidden', message: e.message, due } as const
  }
  return {
    kind: 'accepted',
    removed: m.type === 'leave' ? id : m.type === 'kick' ? m.playerId : undefined,
    audience: due || old !== r.state.serial ? undefined : audience(r.state, id, m),
  } as const
}
