import { enter, living, player, type GamePlayer, type Game } from './game'
import { choice } from './choices'
import { companions, depart } from './companions'
import { log, learn } from './log'
import { pick, shuffle, type Random } from './random'

import { plurality } from './vote'

function fillChoices(s: Game, alive: GamePlayer[], random: Random) {
  for (const p of alive) {
    if (p.choice) continue
    const prompt = choice(s, p)
    if (prompt?.type === 'target') p.choice = pick(prompt.candidates, random)
  }
}

function divine(s: Game, alive: GamePlayer[], summary: string[], timedOut: GamePlayer[]) {
  const gone: GamePlayer[] = []
  for (const p of alive.filter((p) => p.role === 'seer')) {
    if (!p.choice) continue
    const q = player(s, p.choice)
    learn(s, p, q, timedOut.includes(p))
    summary.push(p.name + 'さんが' + q.name + 'さんを占いました')
    if (s.day && q.role === 'fox' && q.alive) {
      depart(s, q, 'cursed')
      gone.push(q)
    }
  }
  return gone
}

function protect(s: Game, alive: GamePlayer[], summary: string[]) {
  const guards = alive.filter((p) => p.role === 'knight')
  for (const p of guards) {
    p.guard = p.choice
    if (p.guard) summary.push(p.name + 'さんが' + player(s, p.guard).name + 'さんを守りました')
  }
  return guards
}

function attack(s: Game, wolves: GamePlayer[], guards: GamePlayer[], random: Random, summary: string[]) {
  if (!wolves.length) return
  const q = player(s, pick(plurality(wolves.map((p) => p.choice!)), random))
  summary.push('人狼が' + q.name + 'さんをおそいました')
  if (q.alive && q.role !== 'fox' && !guards.some((p) => p.guard === q.id)) {
    depart(s, q, 'attacked')
    return q
  }
}

export function night(s: Game, random: Random) {
  const alive = living(s)
  const summary: string[] = []
  const submitted = alive.filter((p) => p.role === 'werewolf' && !p.isNpc && p.choice)
  const timedOut = alive.filter((p) => p.role === 'seer' && !p.isNpc && !p.choice)
  fillChoices(s, alive, random)
  const gone = divine(s, alive, summary, timedOut)
  const guards = protect(s, alive, summary)
  const wolves = alive.filter((p) => p.role === 'werewolf' && p.choice)
  const people = submitted.length ? submitted : wolves.filter((p) => p.isNpc)
  const victim = attack(s, people.length ? people : wolves, guards, random, summary)
  if (victim) gone.push(victim)
  s.summary.push(s.day + '日目の夜：' + (summary.join('。') || '静かな夜でした'))
  s.day++
  enter(s, 'morning')
  log(
    s,
    gone.length
      ? shuffle(gone, random)
          .map((p) => p.name + 'さん')
          .join('、') + 'が村を去りました'
      : 'みんな無事に朝をむかえました',
  )
  companions(s, victim, random)
}
