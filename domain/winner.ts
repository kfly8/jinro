import { enter, living, type Game, type RoleId, type Team } from './game'
import { log } from './log'

function team(role: RoleId | null): Team {
  if (role === 'werewolf' || role === 'madman') return 'wolves'
  return role === 'fox' || role === 'jester' ? role : 'village'
}
export function winner(s: Game): Team | null {
  const alive = living(s)
  const wolves = alive.filter((p) => p.role === 'werewolf').length
  const foxes = alive.filter((p) => p.role === 'fox').length
  if (wolves && wolves * 2 < alive.length - foxes) return null
  return foxes ? 'fox' : wolves ? 'wolves' : 'village'
}
export function finish(s: Game) {
  const jester =
    s.phase === 'verdict'
      ? s.players.find((p) => p.id === s.lastVote?.exiled && p.role === 'jester')
      : undefined
  const win = jester ? 'jester' : winner(s)
  if (!win) return
  enter(s, 'ended')
  const winners = jester ? [jester.id] : s.players.filter((p) => team(p.role) === win).map((p) => p.id)
  const text =
    { village: '村人チーム', wolves: '人狼チーム', fox: '妖狐', jester: 'てるてる坊主' }[win] + 'の勝ち！'
  s.result = { winner: win, winners, text }
  for (const line of s.summary) log(s, line, 'result')
  log(s, text, 'result')
}
