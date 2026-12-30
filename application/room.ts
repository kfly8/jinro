import type { ClientMessage } from '../shared/protocol'
import { player, requireValid, type PublicClaim } from '../domain/game'
import { log, recordClaim } from '../domain/log'
import { join } from './players'
import { message } from './message'
import { advance } from './timers'
import type { State, Clock } from './state'

export { Invalid } from '../domain/game'
export { deadline } from './timers'

type Command =
  | { type: 'message'; id: string; message: ClientMessage; claims?: Pick<PublicClaim, 'role' | 'result'>[] }
  | { type: 'tick' }
  | { type: 'connection'; id: string; connected: boolean }
  | { type: 'join'; id: string; name: string; avatar?: number }
  | {
      type: 'line'
      id: string
      text: string
      replyTo?: number
      claim?: Pick<PublicClaim, 'role' | 'result'>
    }
  | { type: 'rest' }

export function step(state: State, cmd: Command, c: Clock, reasons?: Record<string, string>) {
  const s = structuredClone(state)
  const last = s.log.at(-1)?.id ?? 0
  switch (cmd.type) {
    case 'join':
      join(s, cmd.id, cmd.name, c.now, cmd.avatar)
      break
    case 'connection': {
      const p = player(s, cmd.id)
      p.connected = cmd.connected
      p.offline = p.connected ? null : c.now
      break
    }
    case 'line': {
      const p = player(s, cmd.id)
      requireValid(s.phase === 'day' && p.alive && p.isNpc)
      if (cmd.claim) recordClaim(s, p, cmd.claim)
      log(s, cmd.text, cmd.claim ? 'claim' : 'chat', p.id)
      if (cmd.replyTo) s.log.at(-1)!.replyTo = cmd.replyTo
      break
    }
    case 'rest':
      if (s.ai === 'on') log(s, 'AIはお休み中')
      s.ai = 'resting'
      break
    case 'message':
      message(s, player(s, cmd.id), cmd.message, c, cmd.claims)
      break
  }
  advance(s, c, reasons)
  return { state: s, events: s.log.filter((e) => e.id > last) }
}
