import type { ActionPrompt, RoomView } from '../shared/protocol'
import { living, settingsErrors, type State, type Player } from './state'

/** What the phase wants from a player. */
export function actions(s: State, p: Player): ActionPrompt[] {
  const others = living(s).filter((q) => q !== p)
  const chosen = p.choice
  if (s.phase === 'hunter' && s.hunter === p.id && others.length)
    return [{ type: 'target', ability: 'shoot', candidates: others.map((q) => q.id), chosen }]
  if (!p.alive) return []
  switch (s.phase) {
    case 'morning':
    case 'verdict':
      return p.ready ? [] : [{ type: 'next' }]
    case 'role':
      return p.ready ? [] : [{ type: 'confirmRole' }]
    case 'night': {
      const ability =
        !s.day && !(p.role === 'seer' && s.settings.firstNightSeer)
          ? null
          : p.role === 'werewolf'
            ? 'attack'
            : p.role === 'seer'
              ? 'divine'
              : p.role === 'knight'
                ? 'guard'
                : null
      const candidates = others
        .filter(
          (q) =>
            !(ability === 'attack' && q.role === 'werewolf') && !(ability === 'guard' && q.id === p.guard),
        )
        .map((q) => q.id)
      if (ability && candidates.length) return [{ type: 'target', ability, candidates, chosen }]
      return p.ready ? [] : [{ type: 'sleep' }]
    }
    case 'day':
      return [{ type: 'readyToVote', ready: p.ready }, { type: 'claim' }]
    case 'vote':
    case 'runoff':
      return [
        {
          type: 'vote',
          chosen,
          candidates: others.filter((q) => s.phase === 'vote' || s.round.includes(q.id)).map((q) => q.id),
        },
      ]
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
  if (s.phase === 'lobby') return []
  if (s.phase === 'ended') return ['public']
  if (!p.alive) return ['ghosts']
  if (p.unseen) return []
  if (s.phase === 'night' && p.role === 'werewolf') return ['wolves']
  return s.phase === 'day' ? ['public'] : []
}
export function project(s: State, id: string, now: number): RoomView {
  const me = s.players.find((p) => p.id === id)
  if (!me) throw new Error('Unknown seat')
  const all = !me.alive || s.phase === 'ended'
  const wolf = me.role === 'werewolf'
  const { phase, passphrase, day, endsAt, settings, lastVote, result, ai } = s
  return {
    phase,
    passphrase,
    day,
    now,
    endsAt,
    settings,
    lastVote,
    result: phase === 'ended' ? result : null,
    results: me.results,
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
      left: all || (p.left && ['exiled', 'shot', 'taken'].includes(p.left.cause)) ? p.left : null,
      role: all || p === me || (wolf && p.role === 'werewolf') ? p.role : null,
      ready: p.ready && p === me,
      claim: p.claim,
    })),
    // Number only visible entries so hidden chat cannot be counted.
    log: s.log
      .filter(
        (e) =>
          e.channel === 'public' ||
          (e.channel === 'ghosts' && !me.alive) ||
          (e.channel === 'wolves' && (wolf || !me.alive)) ||
          (e.channel === 'private' && (!me.alive || e.recipient === id)),
      )
      .map(({ recipient, id: _, ...entry }, i) => ({ ...entry, id: i + 1 })),
  }
}
