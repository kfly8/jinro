import type { Game, GamePlayer, LogChannel } from './game'

// There is nothing to plan on the first night, and AI wolves do not read the chat.
function packListens(s: Game, p: GamePlayer) {
  return (
    s.day > 0 &&
    p.role === 'werewolf' &&
    s.players.some((q) => q !== p && q.alive && !q.isNpc && q.role === 'werewolf')
  )
}

export function chatChannels(s: Game, p: GamePlayer): Exclude<LogChannel, 'private'>[] {
  if (s.phase === 'lobby' || s.phase === 'ended') return []
  if (!p.alive) return ['ghosts']
  if (s.phase === 'night' && packListens(s, p)) return ['wolves']
  return s.phase === 'day' ? ['public'] : []
}

export function canRead(me: GamePlayer, channel: LogChannel, recipient?: string) {
  if (channel === 'public' || !me.alive) return true
  if (channel === 'wolves') return me.role === 'werewolf'
  return channel === 'private' && recipient === me.id
}

export function visiblePlayer(s: Game, me: GamePlayer, p: GamePlayer) {
  const all = !me.alive || s.phase === 'ended'
  const pack = me.role === 'werewolf' && p.role === 'werewolf'
  return {
    left: all || (p.left && ['exiled', 'shot', 'taken'].includes(p.left.cause)) ? p.left : null,
    role: all || p === me || pack ? p.role : null,
  }
}

export function visibleResults(s: Game, me: GamePlayer) {
  return {
    lastVote: s.lastVote,
    result: s.phase === 'ended' ? s.result : null,
    results: me.results,
  }
}

export function publicDepartures(s: Game) {
  // Only the time of a night departure is public, never its cause.
  return s.players.flatMap((p) =>
    p.left
      ? [{ id: p.id, day: p.left.day, night: p.left.cause === 'attacked' || p.left.cause === 'cursed' }]
      : [],
  )
}

export function visibleLog(s: Game, me: GamePlayer) {
  // Number only visible entries so hidden chat cannot be counted.
  const visible = s.log.filter((e) => canRead(me, e.channel, e.recipient))
  const ids = new Map(visible.map((e, i) => [e.id, i + 1]))
  return visible.map(({ recipient, id, replyTo, ...entry }) => {
    const source = replyTo && ids.get(replyTo)
    return { ...entry, id: ids.get(id)!, ...(source && { replyTo: source }) }
  })
}
