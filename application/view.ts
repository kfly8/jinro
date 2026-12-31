import type { Character } from '../domain/npc/characters'
import type { ActionPrompt, RoomView } from '../shared/protocol'
import { living } from '../domain/game'
import { choice } from '../domain/choices'
import { chatChannels, visiblePlayer, visibleResults, visibleLog } from '../domain/visibility'
import { settingsErrors, type State, type Player } from './state'

function actions(s: State, p: Player): ActionPrompt[] {
  const action = choice(s, p)
  if (action) return [action]
  if (!p.alive) return []
  switch (s.phase) {
    case 'morning':
    case 'verdict':
      return p.ready ? [] : [{ type: 'next' }]
    case 'role':
      return p.ready ? [] : [{ type: 'confirmRole' }]
    case 'night':
      return p.ready ? [] : [{ type: 'sleep' }]
    case 'day':
      return [{ type: 'readyToVote', ready: p.ready }, { type: 'claim' }]
    default:
      return []
  }
}
/** What a player is asked now. Nobody has to act on a role they have not seen. */
export function prompts(s: State, p: Player): ActionPrompt[] {
  const wanted = actions(s, p)
  return p.unseen && wanted.length ? [{ type: 'confirmRole' }] : wanted
}
export function channels(s: State, p: Player): RoomView['chat'] {
  if (p.unseen && p.alive) return []
  return chatChannels(s, p)
}
const described = ({ name, kana, habit }: Character) => ({ name, kana, habit })
export function project(s: State, id: string, now: number, characters?: Record<string, Character>): RoomView {
  const me = s.players.find((p) => p.id === id)
  if (!me) throw new Error('Unknown seat')
  const { phase, passphrase, day, endsAt, settings, ai } = s
  return {
    phase,
    passphrase,
    day,
    now,
    endsAt,
    settings,
    ...visibleResults(s, me),
    waiting: ['role', 'morning', 'day', 'vote', 'runoff', 'verdict'].includes(phase)
      ? living(s).filter((p) => !p.isNpc && p.connected && !p.ready).length
      : null,
    ai,
    settingsErrors: settingsErrors(s),
    prompts: prompts(s, me),
    chat: channels(s, me),
    you: { id, isHost: me.isHost, alive: me.alive, role: me.role },
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      isNpc: p.isNpc,
      isHost: p.isHost,
      connected: p.connected,
      alive: p.alive,
      ...(phase === 'ended' && p.isNpc && characters?.[p.id] && { character: described(characters[p.id]) }),
      ...visiblePlayer(s, me, p),
      ready: p.ready && p === me,
      claim: p.claim,
    })),
    log: visibleLog(s, me),
  }
}
