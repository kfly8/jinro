import type { Game, GamePlayer, LogEntry, PublicClaim } from './game'
import { names } from './roles'

export function recordClaim(s: Game, p: GamePlayer, { role, result }: Pick<PublicClaim, 'role' | 'result'>) {
  p.claim = role
  // The caller logs the line right after this.
  const claim = { from: p.id, day: s.day, role, result, line: (s.log.at(-1)?.id ?? 0) + 1 }
  // Identical reports on the same day are a single piece of evidence.
  if (
    !s.claims.some(
      (c) =>
        c.from === p.id &&
        c.day === s.day &&
        c.role === role &&
        c.result?.playerId === result?.playerId &&
        c.result?.isWolf === result?.isWolf,
    )
  )
    s.claims.push(claim)
}
export function log(
  s: Game,
  text: string,
  kind: LogEntry['kind'] = 'system',
  from: string | null = null,
  channel: LogEntry['channel'] = 'public',
  recipient?: string,
) {
  s.log.push({
    id: (s.log.at(-1)?.id ?? 0) + 1,
    phase: s.phase,
    day: s.day,
    kind,
    from,
    text,
    channel,
    recipient,
  })
  // Bound each audience independently. Private traffic must not evict public lines.
  if (kind === 'chat' || kind === 'claim') {
    const same = s.log.filter((e) => e.channel === channel && (e.kind === 'chat' || e.kind === 'claim'))
    if (same.length > 120) s.log.splice(s.log.indexOf(same[0]), 1)
  }
}
export function learn(s: Game, p: GamePlayer, q: GamePlayer, timedOut = false) {
  const wolf = q.role === 'werewolf'
  p.results.push({ id: q.id, wolf, day: s.day, ...(timedOut && { random: true as const }) })
  const note = timedOut ? '（えらぶ前に夜が明けたので、おまかせで占ったよ）' : ''
  log(
    s,
    names[p.role!] + 'の結果：' + q.name + 'さんは' + (wolf ? '人狼です' : '人狼ではありません') + note,
    'result',
    null,
    'private',
    p.id,
  )
}
