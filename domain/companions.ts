import { enter, living, player, type Game, type GamePlayer } from './game'
import { log } from './log'
import { pick, type Random } from './random'

export function depart(s: Game, p: GamePlayer, cause: NonNullable<GamePlayer['left']>['cause']) {
  p.alive = false
  p.left = { day: s.day, cause }
}
export function companions(s: Game, p: GamePlayer | undefined, random: Random) {
  const cause = p?.left?.cause
  if (p?.role === 'nekomata' && (cause === 'exiled' || cause === 'attacked')) {
    const candidates = living(s).filter((q) => cause === 'exiled' || q.role === 'werewolf')
    if (candidates.length) {
      const taken = pick(candidates, random)
      depart(s, taken, 'taken')
      log(s, taken.name + 'さんが猫又に連れていかれました')
      p = taken
    }
  }
  if (p?.role === 'hunter' && living(s).length) {
    s.hunter = p.id
    s.afterHunter = s.phase === 'morning' ? 'morning' : 'verdict'
    enter(s, 'hunter')
    log(s, p.name + 'さんが一緒に連れていく人を選びます')
  }
}
export function shoot(s: Game, random: Random) {
  const hunter = player(s, s.hunter!)
  const shot = hunter.choice ? player(s, hunter.choice) : pick(living(s), random)
  depart(s, shot, 'shot')
  log(s, shot.name + 'さんがハンターに連れていかれました')
  s.hunter = null
  enter(s, s.afterHunter)
  companions(s, shot, random)
}
