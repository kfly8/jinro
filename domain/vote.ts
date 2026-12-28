import { enter, living, player, requireValid, type Game } from './game'
import { choice } from './choices'
import { companions, depart } from './companions'
import { log, learn } from './log'
import { pick, type Random } from './random'

export function plurality(ids: string[]) {
  const counts = new Map<string, number>()
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  const high = Math.max(...counts.values())
  return [...counts.keys()].filter((id) => counts.get(id) === high)
}
export function vote(s: Game, random: Random, reasons?: Record<string, string>) {
  const votes = living(s).map((p) => {
    const action = choice(s, p)
    requireValid(action?.type === 'vote')
    const timedOut = !p.isNpc && !p.choice
    const to = p.choice ?? pick(action.candidates, random)
    log(s, p.name + ' → ' + player(s, to).name + (timedOut ? '（時間切れでランダム）' : ''), 'vote')
    return { from: p.id, to, random: timedOut, reason: p.isNpc && p.choice ? reasons?.[p.id] : undefined }
  })
  const tied = plurality(votes.map((v) => v.to))
  const round = s.phase === 'vote' ? 1 : 2
  const exiled = tied.length === 1 ? tied[0] : null
  s.lastVote = { day: s.day, round, votes, exiled }
  if (!exiled && round === 1) {
    s.round = tied
    enter(s, 'runoff')
    log(s, '同じ票数なので決選投票です')
    return
  }
  if (!exiled) {
    enter(s, 'verdict')
    log(s, '同じ票数なので追放はありません')
    return
  }
  const q = player(s, exiled)
  depart(s, q, 'exiled')
  enter(s, 'verdict')
  log(s, q.name + 'さんが追放されました')
  for (const p of living(s)) if (p.role === 'medium') learn(s, p, q)
  companions(s, q, random)
}
