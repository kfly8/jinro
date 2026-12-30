import { winner } from '../domain/winner'
import { npcNames } from '../application/players'
import { describe, it, expect } from 'vitest'
import { deadline, step, Invalid } from '../application/room'
import { lobby, seat, type State } from '../application/state'
import { project } from '../application/view'
import { ROLE_IDS, type RoleId, type ClientMessage } from '../shared/protocol'
import { apply, type Session } from '../application/director'

function game(...roles: RoleId[]): State {
  const s = lobby('テスト部屋')
  s.players = roles.map((role, i) => ({
    ...seat(String(i), '名前' + i, i),
    role,
    connected: true,
    isHost: i === 0,
  }))
  s.phase = 'night'
  s.day = 1
  s.endsAt = 60000
  return s
}
const tick = (s: State, now = s.endsAt!, random = () => 0) => step(s, { type: 'tick' }, { now, random }).state
function act(s: State, id: number, message: ClientMessage, now = 1) {
  return step(s, { type: 'message', id: String(id), message }, { now, random: () => 0 }).state
}
function choices(s: State, ...ids: number[]) {
  ids.forEach((id, i) => (s.players[i].choice = id < 0 ? null : String(id)))
  return s
}
describe('night', () => {
  it('lets the seer choose a fox safely, no attack or guard, and waits eight seconds', () => {
    let s = game('werewolf', 'seer', 'fox', 'knight', 'villager')
    s.day = 0
    for (let i = 0; i < 5; i++) s = act(s, i, i === 1 ? { type: 'target', playerId: '2' } : { type: 'sleep' })
    expect(deadline(s)).toBe(8000)
    expect(tick(s, 7999)).toEqual(s)
    s = tick(s, 8000)
    expect(s.players[1].results).toEqual([{ id: '2', wolf: false, day: 0 }])
    expect(s.players.every((p) => p.alive)).toBe(true)
    expect(s.players[3].guard).toBeNull()
  })
  it('curses an attacked fox once and keeps the morning cause secret', () => {
    const s = tick(choices(game('werewolf', 'seer', 'fox', 'villager', 'knight'), 2, 2, -1, -1, 3))
    expect(s.players[2].left?.cause).toBe('cursed')
    expect(s.log.at(-1)?.text).toBe('名前2さんが村を去りました')
    expect(project(s, '0', 1).players[2].left).toBeNull()
    expect(s.players[1].results[0].wolf).toBe(false)
  })
  it('keeps the cat and attacker safe on a guard and rejects repeat guards', () => {
    const s = tick(choices(game('werewolf', 'nekomata', 'knight', 'villager'), 1, -1, 1))
    expect(s.players.every((p) => p.alive)).toBe(true)
    s.phase = 'night'
    expect(() => act(s, 2, { type: 'target', playerId: '1' })).toThrow(Invalid)
  })
  it('resolves the last wolf before checking the fox win', () => {
    const s = tick(choices(game('werewolf', 'nekomata', 'fox', 'villager'), 1))
    expect(s.players[0].left?.cause).toBe('taken')
    expect(s.phase).toBe('morning')
    expect(s.result).toBeNull()
    expect(tick(s).result?.winner).toBe('fox')
  })
  it('resolves a simultaneous fox curse and last wolf departure', () => {
    const s = tick(choices(game('werewolf', 'nekomata', 'seer', 'fox', 'villager'), 1, -1, 3))
    expect(s.phase).toBe('morning')
    expect(s.result).toBeNull()
    expect(tick(s).result?.winner).toBe('village')
  })
  it('uses human choices first, with plurality and random ties', () => {
    const s = choices(
      game('werewolf', 'werewolf', 'werewolf', 'villager', 'villager', 'villager', 'villager', 'villager'),
      3,
      4,
      4,
    )
    expect(tick(s).players[4].alive).toBe(false)
    s.players[2].isNpc = true
    expect(tick(s).players[3].alive).toBe(false)
    expect(tick(s, 60000, () => 0.9).players[4].alive).toBe(false)
    s.players[1].isNpc = true
    expect(tick(s).players[3].alive).toBe(false)
  })
})
describe('votes and resolution', () => {
  it('lets a cat take a hunter, who takes another hunter before victory', () => {
    const s = choices(game('hunter', 'hunter', 'nekomata', 'werewolf', 'medium'), 2, 2, 0, 2, 2)
    s.phase = 'vote'
    let r = tick(s)
    expect(r.players[4].results[0].wolf).toBe(false)
    expect(r.hunter).toBe('0')
    r = act(r, 0, { type: 'target', playerId: '1' }, 60001)
    expect(r.hunter).toBe('1')
    expect(project(r, '2', 1).waiting).toBeNull()
    r = act(r, 1, { type: 'target', playerId: '3' }, 60002)
    expect(r.result).toBeNull()
    expect(tick(r).result?.winners).toEqual(['0', '1', '2', '4'])
  })
  it('restricts runoff, permits a second tie and ends on a jester plurality', () => {
    const s = choices(game('jester', 'werewolf', 'villager', 'villager'), 1, 0, 1, 0)
    s.phase = 'vote'
    const r = tick(s)
    expect(r.phase).toBe('runoff')
    expect(project(r, '0', 1).prompts[0]).toMatchObject({ candidates: ['1'] })
    expect(() => act(r, 1, { type: 'vote', playerId: '2' })).toThrow()
    expect(tick(choices(r, 1, 0, 1, 0)).lastVote?.exiled).toBeNull()
    const verdict = tick(choices(r, 1, 0, 0, 0))
    expect(verdict.phase).toBe('verdict')
    expect(project(verdict, '1', 1).result).toBeNull()
    expect(tick(verdict).result?.winners).toEqual(['0'])
  })
  it('gives the village an empty board, counts a departed madman as a winner', () => {
    const s = game('werewolf', 'madman', 'villager')
    s.players[1].alive = false
    expect(winner(s)).toBe('wolves')
    s.players.forEach((p) => (p.alive = false))
    expect(winner(s)).toBe('village')
    const r = tick(choices(game('werewolf', 'madman', 'villager'), 1))
    expect(r.result).toBeNull()
    expect(tick(r).result?.winners).toEqual(['0', '1'])
  })
  it('waits for connected voters only, logs automatic votes and transfers host', () => {
    let s = game('werewolf', 'villager', 'seer', 'knight')
    s.phase = 'vote'
    s = step(s, { type: 'connection', id: '0', connected: false }, { now: 0, random: () => 0 }).state
    for (const id of [1, 2, 3]) s = act(s, id, { type: 'vote', playerId: '1' === String(id) ? '2' : '1' })
    expect(s.lastVote?.votes.filter((v) => v.random).map((v) => v.from)).toEqual(['0'])
    expect(s.log.some((e) => e.text.includes('時間切れ'))).toBe(true)
    expect(tick(s, 60000).players[1].isHost).toBe(true)
  })
})
it('allows public chat during the day, but not in the lobby or after the game', () => {
  const s = game('villager', 'werewolf', 'villager')
  const chat = { type: 'chat', channel: 'public', text: 'やあ' } as const
  for (const phase of ['lobby', 'ended'] as const) {
    s.phase = phase
    s.players[2].alive = phase !== 'ended'
    for (const id of [0, 2]) {
      expect(project(s, String(id), 0).chat).toEqual([])
      for (const channel of ['public', 'ghosts'] as const)
        expect(() => act(s, id, { ...chat, channel })).toThrow(Invalid)
    }
  }
  s.phase = 'day'
  expect(project(s, '0', 0).chat).toEqual(['public'])
  expect(act(s, 0, chat).log.at(-1)?.text).toBe(chat.text)
})

it('opens the wolf chat only when another person can read it, and never on the first night', () => {
  const s = game('werewolf', 'werewolf', 'villager', 'villager', 'villager')
  const open = () => project(s, '0', 0).chat
  const chat = { type: 'chat', channel: 'wolves', text: '相談' } as const
  expect(open()).toEqual(['wolves'])
  s.day = 0
  expect(open()).toEqual([])
  expect(() => act(s, 0, chat)).toThrow(Invalid)
  s.day = 1
  s.players[1].isNpc = true
  expect(open()).toEqual([])
  s.players[1].isNpc = false
  s.players[1].alive = false
  expect(open()).toEqual([])
  expect(() => act(s, 0, chat)).toThrow(Invalid)
  expect(project(s, '1', 0).chat).toEqual(['ghosts'])
})

it('makes a secret action or chat invisible, even in log ids and readiness', () => {
  const s = game('werewolf', 'werewolf', 'madman', 'seer', 'villager', 'villager', 'villager')
  s.players[6].alive = false
  const r = act(
    act(act(s, 0, { type: 'chat', channel: 'wolves', text: '相談' }), 6, {
      type: 'chat',
      channel: 'ghosts',
      text: '秘密',
    }),
    3,
    { type: 'target', playerId: '0' },
  )
  expect(project(r, '2', 1)).toEqual(project(s, '2', 1))
  expect(project(r, '1', 1).log.map((e) => e.text)).toEqual(['相談'])
  expect(project(r, '6', 1).log.length).toBe(2)
  expect(project(tick(r), '4', 1).log.some((e) => e.channel === 'private')).toBe(false)
})
function seeded(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
it('finishes 150 seeded games and checks every role in every projected phase', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const random = seeded(seed)
    const r: Session = { state: lobby('あいことば'), counts: {}, hints: {}, game: '' }
    const c = { now: 1, random }
    apply(r, { type: 'join', id: '0', name: 'おもち' }, c)
    const seats = 4 + (seed % 9)
    const roles = r.state.settings.roles
    for (const role of ROLE_IDS) roles[role] = 0
    roles.werewolf = 1 + Math.floor(random() * Math.floor((seats - 1) / 2))
    for (let i = roles.werewolf; i < seats; i++) {
      let role = ROLE_IDS[Math.floor(random() * ROLE_IDS.length)]
      if (role === 'werewolf' || (role === 'fox' && roles.fox + 1 + 2 * roles.werewolf >= seats))
        role = 'villager'
      roles[role]++
    }
    r.state.settings.seats = seats
    apply(r, { type: 'message', id: '0', message: { type: 'start' } }, c)
    for (let i = 0; i < 200; i++) {
      const s = r.state
      for (const viewer of s.players) {
        const v = project(s, viewer.id, c.now)
        for (const [index, p] of v.players.entries()) {
          const q = s.players[index]
          const visible =
            viewer === q ||
            !viewer.alive ||
            s.phase === 'ended' ||
            (viewer.role === 'werewolf' && q.role === 'werewolf')
          if (p.role !== (visible ? q.role : null)) throw Error('role leak: ' + seed)
        }
      }
      if (s.result) break
      c.now = deadline(s)
      apply(r, { type: 'tick' }, c)
    }
    expect(r.state.phase, 'seed ' + seed).toBe('ended')
  }
})

it('does not replace an NPC vote with a random choice for a disconnected wolf', () => {
  const s = game('werewolf', 'werewolf', 'villager', 'villager', 'villager', 'villager')
  s.players[0].connected = false
  s.players[1].isNpc = true
  s.players[1].choice = '4'
  expect(tick(s).players[4].alive).toBe(false)
})
it('can draw the last three NPCs and keeps a human name free of clashes', () => {
  const c = { now: 1, random: () => 0.99 }
  const s = step(lobby('テスト部屋'), { type: 'join', id: '0', name: 'マル', avatar: 0 }, c).state
  const { players } = step(s, { type: 'message', id: '0', message: { type: 'start' } }, c).state
  expect(players.slice(1, 4)).toMatchObject([
    { avatar: 16, name: 'ミケ', isNpc: true },
    { avatar: 15, name: 'チコ', isNpc: true },
    { avatar: 14, name: 'マルん', isNpc: true },
  ])
})
it('assigns free faces, fills gaps with matching NPCs and keeps human faces on rematch', () => {
  let s = lobby('テスト部屋')
  for (const [i, avatar] of [4, 4, undefined].entries()) {
    s = step(s, { type: 'join', id: String(i), name: '名前' + i, avatar }, { now: 1, random: () => 0 }).state
  }
  expect(s.players.map((p) => p.avatar)).toEqual([4, 0, 1])
  s = act(s, 0, { type: 'start' })
  expect(new Set(s.players.map((p) => p.avatar)).size).toBe(s.settings.seats)
  expect(s.players.length).toBeGreaterThan(3)
  for (const npc of s.players.slice(3)) expect(npc.name).toBe(npcNames[npc.avatar])
  s.phase = 'ended'
  expect(act(s, 0, { type: 'rematch' }).players.map((p) => p.avatar)).toEqual([4, 0, 1])
})
it('resets secrets and NPCs on a host rematch while preserving seats and settings', () => {
  const s = game('werewolf', 'madman', 'villager', 'seer')
  s.players[3].isNpc = true
  s.phase = 'ended'
  s.players[0].claim = 'knight'
  s.players[1].alive = false
  s.summary.push('夜の記録')
  expect(() => act(s, 1, { type: 'rematch' })).toThrow()
  const r = act(s, 0, { type: 'rematch' })
  expect(r.phase).toBe('lobby')
  expect(r.settings).toEqual(s.settings)
  expect(r.summary).toEqual([])
  expect(r.players.map((p) => p.id)).toEqual(['0', '1', '2'])
  expect(r.players.every((p) => p.alive && !p.role && !p.claim)).toBe(true)
})
it('keeps a blocked wolf attack indistinguishable from attacking a fox', () => {
  const s = game('werewolf', 'knight', 'fox', 'villager', 'villager')
  const guarded = tick(choices(s, 3, 3))
  const immune = tick(choices(s, 2, 3))
  expect(project(guarded, '3', 60000)).toEqual(project(immune, '3', 60000))
})

it('does not take a wolf when an attacked hunter shoots a nekomata', () => {
  const s = tick(choices(game('werewolf', 'hunter', 'nekomata', 'villager', 'seer'), 1))
  expect(s.hunter).toBe('1')
  const r = act(s, 1, { type: 'target', playerId: '2' }, 60001)
  expect(r.players[2].left?.cause).toBe('shot')
  expect(r.players[0].alive).toBe(true)
  expect(r.result).toBeNull()
})

it.each(['day', 'ended'] as const)('keeps departures visible in %s until rematch', (phase) => {
  const s = game('werewolf', 'villager', 'seer', 'knight')
  s.phase = phase
  s.players[1].connected = false
  s.lastVote = { day: 1, round: 1, votes: [{ from: '0', to: '1' }], exiled: null }
  const r = act(s, 0, { type: 'leave' })
  expect(r.players[2].isHost).toBe(true)
  r.phase = 'ended'
  const view = project(r, '2', 2)
  expect(view.players[0]).toMatchObject({ id: '0', connected: false, isHost: false, role: 'werewolf' })
  expect(view.players[0]).not.toHaveProperty('gone')
  expect(view.lastVote).toEqual(s.lastVote)
  const lobby = act(r, 2, { type: 'rematch' })
  expect(lobby.players.map((p) => p.id)).toEqual(['1', '2', '3'])
  expect(act(lobby, 2, { type: 'leave' }).players.map((p) => p.id)).toEqual(['1', '3'])
})

it('offers night zero only to enabled seers, including NPCs, with random fallback', () => {
  const s = game('werewolf', 'seer', 'knight', 'villager')
  s.day = 0
  for (const i of [0, 2]) expect(() => act(s, i, { type: 'target', playerId: '3' })).toThrow(Invalid)
  expect(project(s, '1', 0).waiting).toBeNull()
  const morning = tick(s)
  expect(project(morning, '1', 0).results).toEqual([{ id: '0', day: 0, wolf: true, random: true }])
  expect(project(morning, '2', 0).results).toEqual([])
  s.settings.firstNightSeer = false
  expect(project(s, '1', 0).prompts).toEqual([{ type: 'sleep' }])
  expect(tick(s).players[1].results).toEqual([])
  s.settings.firstNightSeer = true
  s.phase = 'role'
  s.players[1].isNpc = true
  const r: Session = { state: s, counts: {}, hints: {}, game: '' }
  apply(r, { type: 'tick' }, { now: 60000, random: () => 0 })
  expect(r.state.players[1].choice).toBeTruthy()
})

it('holds a winning exile for the verdict, counts only connected humans and accepts next', () => {
  let s = choices(game('werewolf', 'medium', 'villager', 'seer'), 1, 0, 0, 0)
  s.phase = 'vote'
  s.players[2].connected = false
  s.players[3].isNpc = true
  expect(project(s, '3', 1).waiting).toBe(2)
  s = tick(s)
  expect(s.phase).toBe('verdict')
  expect(s.endsAt! - s.started).toBe(25000)
  const v = project(s, '1', s.started)
  expect(v.waiting).toBe(1)
  expect(v.result).toBeNull()
  expect(v.players[0].role).toBeNull()
  expect(v.results[0].wolf).toBe(true)
  expect(project(s, '2', 1).results).toEqual([])
  expect(() => act(s, 0, { type: 'next' }, 60001)).toThrow(Invalid)
  expect(act(s, 1, { type: 'next' }, 60001).result?.winner).toBe('village')
})

it('shortens only for the host, even as a ghost, and never extends or skips', () => {
  const s = game('villager', 'werewolf', 'villager', 'seer')
  s.players[0].alive = false
  expect(() => act(s, 1, { type: 'hurry', phase: s.phase })).toThrow(Invalid)
  expect(() => act(s, 1, { type: 'next' })).toThrow(Invalid)
  expect(() => act(s, 0, { type: 'hurry', phase: 'hunter' })).toThrow(Invalid)
  const r = act(s, 0, { type: 'hurry', phase: s.phase }, 500)
  expect(r.endsAt).toBe(10500)
  expect(r.log.at(-1)?.text).toBe('部屋主が時間をあと10秒にしました')
  expect(() => act(r, 0, { type: 'hurry', phase: r.phase }, 501)).toThrow(Invalid)
  expect(tick(r, 10499).phase).toBe('night')
})

it('times announcements by survivors and lets everyone advance the morning', () => {
  const s = game('werewolf', 'villager', 'villager', 'villager')
  s.day = 0
  let r = tick(s)
  expect(r.endsAt! - r.started).toBe(15000)
  for (let i = 0; i < 4; i++) r = act(r, i, { type: 'next' }, 60001)
  expect(r.phase).toBe('day')
  s.players.slice(1).forEach((p) => (p.isNpc = true))
  s.phase = 'vote'
  const verdict = tick(choices(s, 1, 0, 0, 0))
  expect(verdict.endsAt! - verdict.started).toBe(8000)
  s.phase = 'night'
  s.players[0].isNpc = true
  const morning = tick(choices(s, -1))
  expect(morning.endsAt! - morning.started).toBe(5000)
})

it('returns a night hunter to morning before publishing a win', () => {
  const s = tick(choices(game('werewolf', 'hunter', 'villager', 'villager'), 1))
  expect(s.phase).toBe('hunter')
  const r = act(s, 1, { type: 'target', playerId: '0' }, 60001)
  expect(r.phase).toBe('morning')
  expect(r.result).toBeNull()
  expect(project(r, '2', 60001).log.some((e) => e.kind === 'result')).toBe(false)
  expect(tick(r).result?.winner).toBe('village')
})
