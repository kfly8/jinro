import {
  isAvatar,
  ROLE_IDS,
  type ClientMessage,
  type RoleId,
  type Team,
  type LogEntry,
} from '../shared/protocol'
import {
  humans,
  living,
  lobby,
  names,
  pick,
  preset,
  seat,
  settingsErrors,
  shuffle,
  type Clock,
  type Player,
  type PublicClaim,
  type State,
} from './state'
import { actions, prompts, channels } from './project'

type Command =
  | { type: 'message'; id: string; message: ClientMessage }
  | { type: 'tick' }
  | { type: 'connection'; id: string; connected: boolean }
  | { type: 'join'; id: string; name: string; avatar?: number }
  | { type: 'line'; id: string; text: string; claim?: Pick<PublicClaim, 'role' | 'result'> }
  | { type: 'rest' }
export class Invalid extends Error {}
function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Invalid('今はその操作ができません')
}
function player(s: State, id: string) {
  const p = s.players.find((p) => p.id === id)
  requireValid(p)
  return p
}
function recordClaim(s: State, p: Player, { role, result }: Pick<PublicClaim, 'role' | 'result'>) {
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
function log(
  s: State,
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
function enter(s: State, phase: State['phase'], now: number) {
  const seconds = {
    lobby: 0,
    role: 60,
    night: 60,
    morning: 15,
    day: s.settings.daySeconds,
    vote: 45,
    runoff: 30,
    verdict: 25,
    hunter: 25,
    ended: 0,
  }[phase]
  s.phase = phase
  s.started = now
  s.serial++
  const quick: Partial<Record<State['phase'], number>> = { night: 8, day: 10, morning: 5, verdict: 8 }
  const duration = humans(s).some((p) => p.alive) ? seconds : (quick[phase] ?? 3)
  s.endsAt = seconds ? now + 1000 * duration : null
  for (const p of s.players) {
    p.choice = null
    p.ready = false
  }
}
function team(role: RoleId | null): Team {
  if (role === 'werewolf' || role === 'madman') return 'wolves'
  return role === 'fox' || role === 'jester' ? role : 'village'
}
export function winner(s: State): Team | null {
  const alive = living(s)
  const wolves = alive.filter((p) => p.role === 'werewolf').length
  const foxes = alive.filter((p) => p.role === 'fox').length
  if (wolves && wolves * 2 < alive.length - foxes) return null
  return foxes ? 'fox' : wolves ? 'wolves' : 'village'
}
function finish(s: State, now: number) {
  const jester =
    s.phase === 'verdict'
      ? s.players.find((p) => p.id === s.lastVote?.exiled && p.role === 'jester')
      : undefined
  const win = jester ? 'jester' : winner(s)
  if (!win) return
  enter(s, 'ended', now)
  const winners = jester ? [jester.id] : s.players.filter((p) => team(p.role) === win).map((p) => p.id)
  const text =
    { village: '村人チーム', wolves: '人狼チーム', fox: '妖狐', jester: 'てるてる坊主' }[win] + 'の勝ち！'
  s.result = { winner: win, winners, text }
  for (const line of s.summary) log(s, line, 'result')
  log(s, text, 'result')
}
function depart(s: State, p: Player, cause: NonNullable<Player['left']>['cause']) {
  p.alive = false
  p.left = { day: s.day, cause }
}
function companions(s: State, p: Player | undefined, c: Clock) {
  const cause = p?.left?.cause
  if (p?.role === 'nekomata' && (cause === 'exiled' || cause === 'attacked')) {
    const candidates = living(s).filter((q) => cause === 'exiled' || q.role === 'werewolf')
    if (candidates.length) {
      const taken = pick(candidates, c.random)
      depart(s, taken, 'taken')
      log(s, taken.name + 'さんが猫又に連れていかれました')
      p = taken
    }
  }
  if (p?.role === 'hunter' && living(s).length) {
    s.hunter = p.id
    s.afterHunter = s.phase === 'morning' ? 'morning' : 'verdict'
    enter(s, 'hunter', c.now)
    log(s, p.name + 'さんが一緒に連れていく人を選びます')
  }
}
function shoot(s: State, c: Clock) {
  const hunter = player(s, s.hunter!)
  const shot = hunter.choice ? player(s, hunter.choice) : pick(living(s), c.random)
  depart(s, shot, 'shot')
  log(s, shot.name + 'さんがハンターに連れていかれました')
  s.hunter = null
  enter(s, s.afterHunter, c.now)
  companions(s, shot, c)
}
function learn(s: State, p: Player, q: Player) {
  const wolf = q.role === 'werewolf'
  p.results.push({ id: q.id, wolf, day: s.day })
  log(
    s,
    names[p.role!] + 'の結果：' + q.name + 'さんは' + (wolf ? '人狼です' : '人狼ではありません'),
    'result',
    null,
    'private',
    p.id,
  )
}
function plurality(ids: string[]) {
  const counts = new Map<string, number>()
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  const high = Math.max(...counts.values())
  return [...counts.keys()].filter((id) => counts.get(id) === high)
}
function night(s: State, c: Clock) {
  const alive = living(s)
  const summary: string[] = []
  const gone: Player[] = []
  const submitted = alive.filter((p) => p.role === 'werewolf' && !p.isNpc && p.choice)
  for (const p of alive) {
    if (p.choice) continue
    const prompt = actions(s, p)[0]
    if (prompt?.type === 'target') p.choice = pick(prompt.candidates, c.random)
  }
  for (const p of alive.filter((p) => p.role === 'seer')) {
    if (!p.choice) continue
    const q = player(s, p.choice)
    learn(s, p, q)
    summary.push(p.name + 'さんが' + q.name + 'さんを占いました')
    if (s.day && q.role === 'fox' && q.alive) {
      depart(s, q, 'cursed')
      gone.push(q)
    }
  }
  const guards = alive.filter((p) => p.role === 'knight')
  for (const p of guards) {
    p.guard = p.choice
    if (p.guard) summary.push(p.name + 'さんが' + player(s, p.guard).name + 'さんを守りました')
  }
  const wolves = alive.filter((p) => p.role === 'werewolf' && p.choice)
  let victim: Player | undefined
  if (wolves.length) {
    const people = submitted.length ? submitted : wolves.filter((p) => p.isNpc)
    const q = player(s, pick(plurality((people.length ? people : wolves).map((p) => p.choice!)), c.random))
    summary.push('人狼が' + q.name + 'さんをおそいました')
    if (q.alive && q.role !== 'fox' && !guards.some((p) => p.guard === q.id)) {
      depart(s, q, 'attacked')
      gone.push(q)
      victim = q
    }
  }
  s.summary.push(s.day + '日目の夜：' + (summary.join('。') || '静かな夜でした'))
  s.day++
  enter(s, 'morning', c.now)
  log(
    s,
    gone.length
      ? shuffle(gone, c.random)
          .map((p) => p.name + 'さん')
          .join('、') + 'が村を去りました'
      : 'みんな無事に朝をむかえました',
  )
  companions(s, victim, c)
}
function vote(s: State, c: Clock, reasons?: Record<string, string>) {
  const votes = living(s).map((p) => {
    const action = actions(s, p)[0]
    requireValid(action.type === 'vote')
    const random = !p.isNpc && !p.choice
    const to = p.choice ?? pick(action.candidates, c.random)
    log(s, p.name + ' → ' + player(s, to).name + (random ? '（時間切れでランダム）' : ''), 'vote')
    return { from: p.id, to, random, reason: p.isNpc && p.choice ? reasons?.[p.id] : undefined }
  })
  const tied = plurality(votes.map((v) => v.to))
  const round = s.phase === 'vote' ? 1 : 2
  const exiled = tied.length === 1 ? tied[0] : null
  s.lastVote = { day: s.day, round, votes, exiled }
  if (!exiled && round === 1) {
    s.round = tied
    enter(s, 'runoff', c.now)
    log(s, '同じ票数なので決選投票です')
    return
  }
  if (!exiled) {
    enter(s, 'verdict', c.now)
    log(s, '同じ票数なので追放はありません')
    return
  }
  const q = player(s, exiled)
  depart(s, q, 'exiled')
  enter(s, 'verdict', c.now)
  log(s, q.name + 'さんが追放されました')
  for (const p of living(s)) if (p.role === 'medium') learn(s, p, q)
  companions(s, q, c)
}
function readyAt(s: State) {
  if (s.endsAt === null) return null
  const active = humans(s).filter((p) => p.connected && p.alive)
  if (s.phase === 'hunter') return player(s, s.hunter!).choice ? s.started : s.endsAt
  if (!active.length || !active.every((p) => p.ready)) return s.endsAt
  return s.started + (s.phase === 'night' ? 8000 : 0)
}
function hostAt(s: State) {
  const host = humans(s).find((p) => p.isHost)
  if (host?.connected || !humans(s).some((p) => p.connected)) return null
  return host ? (host.offline ?? 0) + 60000 : 0
}
export function deadline(s: State) {
  return Math.min(readyAt(s) ?? Infinity, hostAt(s) ?? Infinity)
}
function advance(s: State, c: Clock, reasons?: Record<string, string>) {
  if ((hostAt(s) ?? Infinity) <= c.now) {
    const next = humans(s).find((p) => p.connected)
    for (const p of s.players) p.isHost = p === next
  }
  if ((readyAt(s) ?? Infinity) > c.now) return
  // Resolve only after the announcement, including after the last hunter.
  if (s.phase === 'morning' || s.phase === 'verdict') finish(s, c.now)
  switch (s.phase) {
    case 'role':
    case 'verdict':
      enter(s, 'night', c.now)
      break
    case 'night':
      night(s, c)
      break
    case 'morning':
      enter(s, 'day', c.now)
      break
    case 'day':
      enter(s, 'vote', c.now)
      break
    case 'vote':
    case 'runoff':
      vote(s, c, reasons)
      break
    case 'hunter':
      shoot(s, c)
      break
  }
}
export const npcNames = [
  'ソラ',
  'モモ',
  'ゲン',
  'ココ',
  'リク',
  'ユズ',
  'リン',
  'フク',
  'アオ',
  'ナナ',
  'ムギ',
  'ハナ',
]
function freeAvatar(s: State, wanted?: number) {
  const free = (i: number) => !s.players.some((p) => p.avatar === i)
  return isAvatar(wanted) && free(wanted) ? wanted : npcNames.findIndex((_, i) => free(i))
}
function add(s: State, id: string, name: string, avatar: number, npc = false) {
  requireValid(avatar >= 0 && !s.players.some((p) => p.name === name || p.id === id))
  const p = seat(id, name, avatar, npc)
  p.isHost = !s.players.length
  s.players.push(p)
  return p
}
function message(s: State, p: Player, m: ClientMessage, c: Clock) {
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
      while (s.players.length < s.settings.seats) {
        const i = freeAvatar(s)
        let name = npcNames[i]
        while (s.players.some((q) => q.name === name)) name += 'ん'
        add(s, 'npc' + i, name, i, true)
      }
      const roles = shuffle(
        ROLE_IDS.flatMap((r) => Array<RoleId>(s.settings.roles[r]).fill(r)),
        c.random,
      )
      s.players.forEach((q, i) => {
        q.role = roles[i]
        q.unseen = !q.isNpc
      })
      enter(s, 'role', c.now)
      return
    }
    case 'rematch': {
      requireValid(p.isHost && s.phase === 'ended')
      const players = humans(s)
        .filter((q) => !q.gone)
        .map((q) => ({
          ...seat(q.id, q.name, q.avatar),
          connected: q.connected,
          isHost: q.isHost,
          offline: q.offline,
        }))
      Object.assign(s, lobby(s.passphrase), { players, settings: s.settings, serial: s.serial + 1 })
      return
    }
    case 'leave':
    case 'kick': {
      const q = m.type === 'leave' ? p : player(s, m.playerId)
      if (m.type === 'kick') requireValid(s.phase === 'lobby' && p.isHost && q !== p)
      if (s.phase === 'lobby') {
        s.players = s.players.filter((r) => r !== q)
        if (q.isHost && humans(s).length) (humans(s).find((r) => r.connected) ?? humans(s)[0]).isHost = true
      } else {
        q.gone = true
        q.isHost = false
        q.connected = false
        q.offline = c.now
      }
      return
    }
    case 'chat':
      requireValid(channels(s, p).includes(m.channel))
      log(s, m.text, 'chat', p.id, m.channel)
      return
    case 'claim': {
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
      return
    }
    default: {
      const a = prompts(s, p).find((a) => a.type === m.type)
      requireValid(a)
      if (m.type === 'confirmRole') {
        p.unseen = false
        if (s.phase !== 'role') {
          // The card came late: leave time for the choice that was waiting behind it.
          if (s.endsAt !== null && ['night', 'vote', 'runoff', 'hunter'].includes(s.phase))
            s.endsAt = Math.max(s.endsAt, c.now + 30000)
          return
        }
      }
      if (m.type === 'target' || m.type === 'vote') {
        requireValid((a.type === 'target' || a.type === 'vote') && a.candidates.includes(m.playerId))
        p.choice = m.playerId
      }
      p.ready = m.type === 'readyToVote' ? m.ready : true
    }
  }
}
export function step(state: State, cmd: Command, c: Clock, reasons?: Record<string, string>) {
  const s = structuredClone(state)
  const last = s.log.at(-1)?.id ?? 0
  switch (cmd.type) {
    case 'join': {
      requireValid(s.phase === 'lobby')
      add(s, cmd.id, cmd.name, freeAvatar(s, cmd.avatar)).offline = c.now
      if (s.settings.seats < s.players.length) {
        const standard = preset(s.settings.seats).roles
        const wasPreset = ROLE_IDS.every((role) => s.settings.roles[role] === standard[role])
        s.settings.seats++
        if (wasPreset) s.settings.roles = preset(s.settings.seats).roles
        else s.settings.roles.villager++
      }
      break
    }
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
      break
    }
    case 'rest':
      if (s.ai === 'on') log(s, 'AIはお休み中')
      s.ai = 'resting'
      break
    case 'message':
      message(s, player(s, cmd.id), cmd.message, c)
      break
  }
  advance(s, c, reasons)
  return { state: s, events: s.log.filter((e) => e.id > last) }
}
