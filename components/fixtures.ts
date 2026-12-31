import type { Phase, RoomView, RoleId, PlayerView, ActionPrompt } from '../shared/protocol'
import { preset } from '../client/settings'
export const phases: Record<Phase, string> = {
  lobby: '村の広場',
  role: '役を確認',
  night: '夜',
  morning: '朝のお知らせ',
  day: '話し合い',
  vote: '投票',
  runoff: '決選投票',
  verdict: '投票の結果',
  hunter: 'ハンターの番',
  ended: 'ゲーム終了',
}
const scene: Record<Phase, { seconds: number; day: number; waiting: boolean; voteDay?: number }> = {
  lobby: { seconds: 0, day: 0, waiting: false },
  role: { seconds: 30, day: 0, waiting: true },
  night: { seconds: 60, day: 1, waiting: false },
  morning: { seconds: 15, day: 2, waiting: true },
  day: { seconds: 180, day: 2, waiting: true, voteDay: 1 },
  vote: { seconds: 45, day: 2, waiting: true },
  runoff: { seconds: 30, day: 2, waiting: true, voteDay: 2 },
  verdict: { seconds: 25, day: 2, waiting: true, voteDay: 2 },
  hunter: { seconds: 25, day: 2, waiting: false },
  ended: { seconds: 0, day: 2, waiting: false, voteDay: 2 },
}

const cast: [string, RoleId | null][] = [
  ['こむぎ', null],
  ['ミナ', 'villager'],
  ['ソラ', 'werewolf'],
  ['ルゥ', 'knight'],
  ['まつぼっくり', 'medium'],
  ['ナギ', 'madman'],
  ['ハル', 'villager'],
  ['ツキ', 'seer'],
]

function viewerLeft(phase: Phase, role: RoleId, ghost: boolean) {
  if (phase === 'lobby') return false
  return ghost || (phase === 'hunter' && role === 'hunter') || (phase === 'ended' && role === 'werewolf')
}

function departure(phase: Phase, seat: number, viewerOut: boolean): PlayerView['left'] {
  const { day, voteDay } = scene[phase]
  if (seat === 2 && voteDay && phase !== 'runoff') return { day: 1, cause: 'exiled' }
  if ((seat === 0 && viewerOut) || (seat === 4 && day === 2)) return { day: 1, cause: 'attacked' }
  return null
}

const manners = [
  { name: 'あまのじゃく', kana: 'あまのじゃく', habit: 'みんなが疑う人を、かばいたくなる' },
  { name: '名探偵', kana: 'めいたんてい', habit: '票と発言の食いちがいを見のがさない' },
  { name: 'ほら吹き', kana: 'ほらふき', habit: '村人でも、役のふりをすることがある' },
  { name: '負けずぎらい', kana: 'まけずぎらい', habit: '疑われたら、疑い返す' },
  { name: '聞き上手', kana: 'ききじょうず', habit: '質問して、話を引き出す' },
]
function roster(phase: Phase, role: RoleId, left: boolean, done: boolean): PlayerView[] {
  const lobby = phase === 'lobby'
  const reveal = left || phase === 'ended'
  return cast.slice(0, lobby ? 3 : cast.length).map(([name, part], i) => {
    const out = departure(phase, i, left)
    const visible = reveal || i === 0 || (role === 'werewolf' && part === 'werewolf')
    return {
      id: String(i),
      name,
      avatar: i,
      isHost: i === 0,
      isNpc: i > 2,
      connected: true,
      alive: !out,
      left: reveal || out?.cause === 'exiled' ? out : null,
      role: !lobby && visible ? (part ?? role) : null,
      ready: i === 0 && done,
      claim: i === 7 && phase === 'day' ? 'seer' : null,
      ...(phase === 'ended' && i > 2 && { character: manners[i % manners.length] }),
    }
  })
}

const abilities: Partial<Record<RoleId, 'divine' | 'guard' | 'attack'>> = {
  seer: 'divine',
  knight: 'guard',
  werewolf: 'attack',
}

function prompts(phase: Phase, role: RoleId, players: PlayerView[], first: boolean): ActionPrompt[] {
  const { alive, ready } = players[0]
  const chosen = ready ? '1' : null
  const candidates = players.filter((p) => p.alive && p.id !== '0').map((p) => p.id)
  if (phase === 'hunter' && role === 'hunter')
    return [{ type: 'target', ability: 'shoot', candidates, chosen }]
  if (!alive) return []
  switch (phase) {
    case 'morning':
    case 'verdict':
      return ready ? [] : [{ type: 'next' }]
    case 'role':
      return ready ? [] : [{ type: 'confirmRole' }]
    case 'day':
      return [{ type: 'readyToVote', ready }, { type: 'claim' }]
    case 'vote':
      return [{ type: 'vote', candidates, chosen }]
    case 'runoff':
      return [{ type: 'vote', candidates: ['1', '2'], chosen }]
    case 'night':
      return nightPrompts(role, first, candidates, chosen)
    default:
      return []
  }
}

function nightPrompts(
  role: RoleId,
  first: boolean,
  candidates: string[],
  chosen: string | null,
): ActionPrompt[] {
  const ability = first && role !== 'seer' ? null : abilities[role]
  if (!ability) return chosen ? [] : [{ type: 'sleep' }]
  const targets = ability === 'attack' ? candidates.filter((id) => id !== '2') : candidates
  return [{ type: 'target', ability, candidates: targets, chosen }]
}

function readings(phase: Phase, role: RoleId): RoomView['results'] {
  const { day, voteDay } = scene[phase]
  if (role === 'seer' && day === 2)
    return [
      { day: 0, id: '1', wolf: false },
      { day: 1, id: '2', wolf: true },
    ]
  if (role === 'medium' && voteDay && phase !== 'runoff') return [{ day: voteDay, id: '2', wolf: true }]
  return []
}

function channels(phase: Phase, role: RoleId, left: boolean, first: boolean): RoomView['chat'] {
  if (phase === 'lobby' || phase === 'ended') return []
  if (left) return ['ghosts']
  if (phase === 'day') return ['public']
  if (phase === 'night' && role === 'werewolf' && !first) return ['wolves']
  return []
}

function lastVote(phase: Phase, players: PlayerView[]): RoomView['lastVote'] {
  const day = scene[phase].voteDay
  if (!day) return null
  const voters = players.filter((p) => p.alive || p.left?.cause === 'exiled')
  const votes = voters.map((p) => ({
    from: p.id,
    to: p.id === '2' || p.id === '3' ? '1' : '2',
    random: p.id === '1',
    reason: p.isNpc ? (p.id === '3' ? '話が変わったから' : '質問に答えなかったから') : undefined,
  }))
  if (phase === 'runoff') {
    const others = votes.filter((vote) => !['1', '2'].includes(vote.from))
    others.forEach((vote, i) => {
      vote.to = i % 2 ? '1' : '2'
    })
    if (others.length % 2) others[others.length - 1].to = '3'
  }
  return { day, round: 1, exiled: phase === 'runoff' ? null : '2', votes }
}

function history(phase: Phase): RoomView['log'] {
  const log: RoomView['log'] = []
  const afterAttack = scene[phase].day === 2
  if (phase === 'ended')
    log.push({
      id: 0,
      day: 1,
      phase: 'morning',
      channel: 'public',
      kind: 'result',
      from: null,
      text: '村のみんなが朝を迎えました。',
    })
  if (phase === 'day')
    for (const [from, text] of [
      ['1', 'おはよう！よろしくね。'],
      ['3', 'ホッホウ、ルゥなのだ。'],
      ['7', 'ツキだよ。お茶でも飲もうかね。'],
      ['1', 'だれがあやしいと思う？'],
      ['3', 'まだ分からないのだ。'],
      ['7', 'シロさんは静かだねえ。'],
    ])
      log.push({ id: log.length + 1, day: 1, phase, channel: 'public', kind: 'chat', from, text })
  if (afterAttack)
    log.push({
      id: log.length + 1,
      day: 2,
      phase: 'morning',
      channel: 'public',
      kind: 'result',
      from: null,
      text: 'まつぼっくりが村を去りました。',
    })
  if (phase === 'day')
    for (const [from, text, replyTo] of [
      ['1', 'おはよう。昨夜はどうだった？'],
      ['7', 'わたしは占い師。ミナは人狼じゃなかったよ。'],
      ['3', 'ソラはどう思う？'],
      ['7', 'こわい音がしたよ。みんなは聞いた？', 8],
    ] as const)
      log.push({ id: log.length + 1, day: 2, phase, channel: 'public', kind: 'chat', from, text, replyTo })
  return log
}

function outcome(role: RoleId, players: PlayerView[]): RoomView['result'] {
  if (role === 'jester') return { winner: 'jester', winners: ['0'], text: 'てるてる坊主の勝ち！' }
  if (role === 'fox' && players[0].alive) return { winner: 'fox', winners: ['0'], text: '妖狐の勝ち！' }
  if (role === 'werewolf' || role === 'madman')
    return {
      winner: 'wolves',
      winners: players.filter((p) => p.role === 'werewolf' || p.role === 'madman').map((p) => p.id),
      text: '人狼チームの勝ち！',
    }
  return {
    winner: 'village',
    winners: players
      .filter((p) => p.role && !['werewolf', 'madman', 'jester', 'fox'].includes(p.role))
      .map((p) => p.id),
    text: '村人チームの勝ち！',
  }
}

export function fixture(
  phase: Phase,
  role: RoleId = 'seer',
  ghost = false,
  now = Date.now(),
  first = false,
  done = false,
): RoomView {
  const { seconds, day, waiting } = scene[phase]
  const left = viewerLeft(phase, role, ghost)
  const players = roster(phase, role, left, done)
  return {
    waiting: waiting ? players.filter((p) => p.alive && !p.isNpc && !p.ready).length : null,
    results: readings(phase, role),
    phase,
    day: phase === 'night' && first ? 0 : day,
    passphrase: 'あおい・きつね・いど',
    now,
    endsAt: seconds ? now + seconds * 1000 : null,
    you: { id: '0', alive: !left, role: phase === 'lobby' ? null : role, isHost: true },
    players,
    settings: { seats: 8, roles: preset(8), daySeconds: 180, firstNightSeer: true },
    settingsErrors: [],
    prompts: prompts(phase, role, players, first),
    chat: channels(phase, role, left, first),
    log: history(phase),
    ai: 'on',
    lastVote: lastVote(phase, players),
    result: phase === 'ended' ? outcome(role, players) : null,
  }
}
