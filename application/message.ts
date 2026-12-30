import type { ClientMessage } from '../shared/protocol'
import { type PublicClaim, player, requireValid, enter } from '../domain/game'
import { log, recordClaim } from '../domain/log'
import { deal, names } from '../domain/roles'
import { settingsErrors, type Player, type Clock, type State } from './state'
import { fillSeats, rematch, leave } from './players'
import { channels, prompts } from './view'
import { startTimer } from './timers'

function claim(s: State, p: Player, m: Extract<ClientMessage, { type: 'claim' }>) {
  requireValid(prompts(s, p).some((a) => a.type === 'claim'))
  let text = names[m.role] + 'です'
  if (m.result) {
    requireValid(m.role === 'seer' || m.role === 'medium')
    const q = player(s, m.result.playerId)
    requireValid(q !== p)
    text += '。' + q.name + 'さんは' + (m.result.isWolf ? '人狼です' : '人狼ではありません')
  }
  recordClaim(s, p, m)
  log(s, text, 'claim', p.id)
}

function respond(s: State, p: Player, m: ClientMessage, now: number) {
  const a = prompts(s, p).find((a) => a.type === m.type)
  requireValid(a)
  if (m.type === 'confirmRole') {
    p.unseen = false
    if (s.phase !== 'role') {
      // The card came late: leave time for the choice that was waiting behind it.
      if (s.endsAt !== null && ['night', 'vote', 'runoff', 'hunter'].includes(s.phase))
        s.endsAt = Math.max(s.endsAt, now + 30000)
      return
    }
  }
  if (m.type === 'target' || m.type === 'vote') {
    requireValid((a.type === 'target' || a.type === 'vote') && a.candidates.includes(m.playerId))
    p.choice = m.playerId
  }
  p.ready = m.type === 'readyToVote' ? m.ready : true
}

export function message(
  s: State,
  p: Player,
  m: ClientMessage,
  c: Clock,
  claims: Pick<PublicClaim, 'role' | 'result'>[] = [],
) {
  switch (m.type) {
    case 'hurry':
      requireValid(p.isHost && m.phase === s.phase && s.endsAt !== null && s.endsAt > c.now + 10000)
      s.endsAt = c.now + 10000
      log(s, '部屋主が時間をあと10秒にしました')
      return
    case 'settings':
      requireValid(p.isHost && s.phase === 'lobby')
      s.settings = m.settings
      return
    case 'start': {
      requireValid(p.isHost && s.phase === 'lobby' && !settingsErrors(s).length)
      fillSeats(s, c.random)
      deal(s, c.random)
      for (const q of s.players) q.unseen = !q.isNpc
      enter(s, 'role')
      startTimer(s, c.now)
      return
    }
    case 'rematch':
      requireValid(p.isHost && s.phase === 'ended')
      return rematch(s)
    case 'leave':
      return leave(s, p, c.now)
    case 'kick': {
      const q = player(s, m.playerId)
      requireValid(s.phase === 'lobby' && p.isHost && q !== p)
      return leave(s, q, c.now)
    }
    case 'chat':
      requireValid(channels(s, p).includes(m.channel))
      for (const claim of claims) recordClaim(s, p, claim)
      log(s, m.text, 'chat', p.id, m.channel)
      return
    case 'claim':
      return claim(s, p, m)
    default:
      return respond(s, p, m, c.now)
  }
}
