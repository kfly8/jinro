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
const seconds: Record<Phase, number> = {
  lobby: 0,
  role: 30,
  night: 60,
  morning: 8,
  day: 180,
  vote: 45,
  runoff: 30,
  verdict: 8,
  hunter: 25,
  ended: 0,
}

export function fixture(phase: Phase, role: RoleId = 'seer', ghost = false, now = Date.now()): RoomView {
  const before = phase === 'lobby',
    ended = phase === 'ended',
    playing = !(before || ended)
  const left =
    !before && (ghost || (phase === 'hunter' && role === 'hunter') || (ended && role === 'werewolf'))
  const cast: RoleId[] = [role, 'villager', 'werewolf', 'knight', 'medium', 'madman', 'villager', 'seer']
  const players: PlayerView[] = ['こむぎ', 'ミナ', 'ソラ', 'ルゥ', 'まつぼっくり', 'ナギ', 'ハル', 'ツキ']
    .slice(0, before ? 3 : 8)
    .map((name, i) => {
      const exiled = i === 2 && ['ended', 'verdict'].includes(phase)
      const out = i === 0 ? left : exiled || (i === 4 && !['role', 'night', 'lobby'].includes(phase))
      return {
        id: String(i),
        name,
        avatar: i,
        isHost: i === 0,
        isNpc: i > 2,
        connected: true,
        alive: !out,
        left: out && (left || ended || exiled) ? { day: 1, cause: exiled ? 'exiled' : 'attacked' } : null,
        role:
          !before && (left || ended || !i || (role === 'werewolf' && cast[i] === 'werewolf'))
            ? cast[i]
            : null,
        ready: false,
        claim: i === 7 && phase === 'day' ? 'seer' : null,
      }
    })
  const candidates = players.filter((p) => p.alive && p.id !== '0').map((p) => p.id)
  const prompts: ActionPrompt[] = []
  if (!left) {
    if (phase === 'role') prompts.push({ type: 'confirmRole' })
    if (phase === 'day') prompts.push({ type: 'readyToVote', ready: false }, { type: 'claim' })
    if (phase === 'vote' || phase === 'runoff')
      prompts.push({ type: 'vote', candidates: phase === 'vote' ? candidates : ['1', '2'], chosen: null })
    if (phase === 'night') {
      const ability =
        role === 'seer' ? 'divine' : role === 'knight' ? 'guard' : role === 'werewolf' ? 'attack' : null
      prompts.push(
        ability
          ? {
              type: 'target',
              ability,
              candidates: candidates.filter((id) => ability !== 'attack' || id !== '2'),
              chosen: null,
            }
          : { type: 'sleep' },
      )
    }
  } else if (phase === 'hunter' && role === 'hunter')
    prompts.push({ type: 'target', ability: 'shoot', candidates, chosen: null })
  const v: RoomView = {
    phase,
    day: before || phase === 'role' ? 0 : phase === 'night' ? 1 : 2,
    passphrase: 'あおい・きつね・いど',
    now,
    endsAt: seconds[phase] ? now + seconds[phase] * 1000 : null,
    you: { id: '0', alive: !left, role: before ? null : role, isHost: true },
    players,
    settings: { seats: 8, roles: preset(8), daySeconds: 180, firstNightSeer: true },
    settingsErrors: [],
    prompts,
    chat:
      left && playing
        ? ['ghosts']
        : phase === 'day' || before || ended
          ? ['public']
          : phase === 'night' && role === 'werewolf'
            ? ['wolves']
            : [],
    log: [],
    ai: 'on',
    lastVote: null,
    result: null,
  }
  if (['verdict', 'runoff', 'ended'].includes(phase)) {
    const voters = players.filter((p) => p.alive || p.left?.cause === 'exiled')
    const votes = voters.map((p) => ({ from: p.id, to: p.id === '2' || p.id === '3' ? '1' : '2' }))
    if (phase === 'runoff') {
      const others = votes.filter((vote) => !['1', '2'].includes(vote.from))
      others.forEach((vote, i) => {
        vote.to = i % 2 ? '1' : '2'
      })
      if (others.length % 2) others[others.length - 1].to = '3'
    }
    v.lastVote = { day: 2, round: 1, exiled: phase === 'runoff' ? null : '2', votes }
  }
  if (ended)
    v.log.push({
      id: 0,
      day: 1,
      phase: 'morning',
      channel: 'public',
      kind: 'result',
      from: null,
      text: '村のみんなが朝を迎えました。',
    })
  if (!['lobby', 'role', 'night'].includes(phase))
    v.log.push({
      id: 1,
      day: 2,
      phase: 'morning',
      channel: 'public',
      kind: 'result',
      from: null,
      text: 'まつぼっくりが村を去りました。',
    })
  if (phase === 'day')
    for (const [from, text] of [
      ['1', 'おはよう。昨夜はどうだった？'],
      ['7', 'わたしは占い師。ミナは人狼じゃなかったよ。'],
      ['3', 'ソラはどう思う？'],
    ])
      v.log.push({ id: v.log.length + 1, day: 2, phase, channel: 'public', kind: 'chat', from, text })
  if (ended && (role === 'werewolf' || role === 'madman' || role === 'jester')) {
    const jester = role === 'jester'
    v.result = {
      winner: jester ? 'jester' : 'wolves',
      winners: jester
        ? ['0']
        : players.filter((p) => p.role === 'werewolf' || p.role === 'madman').map((p) => p.id),
      text: jester ? 'てるてる坊主の勝ち！' : '人狼チームの勝ち！',
    }
  } else if (ended && role === 'fox' && !left)
    v.result = { winner: 'fox', winners: ['0'], text: '妖狐の勝ち！' }
  else if (ended)
    v.result = {
      winner: 'village',
      winners: players
        .filter((p) => p.role && !['werewolf', 'madman', 'jester', 'fox'].includes(p.role))
        .map((p) => p.id),
      text: '村人チームの勝ち！',
    }
  return v
}
