import { living, player } from '../domain/game'
import { apply, type Session } from '../application/director'
import { npcNames } from '../application/players'
import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { deadline, Invalid, step } from '../application/room'
import { project } from '../application/view'
import { humans, lobby, seat, settingsErrors, type State } from '../application/state'
import {
  MAX_SEATS,
  MIN_SEATS,
  ROLE_IDS,
  type ActionPrompt,
  type ClientMessage,
  type RoleId,
  type RoomView,
} from '../shared/protocol'

// Whole games with any roles, any number of humans and any mix of eager, slow and absent players.

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

const table = fc
  .integer({ min: MIN_SEATS, max: MAX_SEATS })
  .chain((seats) =>
    fc.record({
      seats: fc.constant(seats),
      people: fc.integer({ min: 1, max: seats }),
      wolves: fc.integer({ min: 1, max: Math.floor((seats - 1) / 2) }),
      others: fc.array(fc.constantFrom(...ROLE_IDS.filter((r) => r !== 'werewolf')), {
        minLength: seats,
        maxLength: seats,
      }),
      firstNightSeer: fc.boolean(),
      seed: fc.integer(),
    }),
  )
  .map((t) => {
    const s = lobby('テスト')
    const roles = Object.fromEntries(ROLE_IDS.map((r) => [r, 0])) as Record<RoleId, number>
    roles.werewolf = t.wolves
    for (const r of t.others.slice(0, t.seats - t.wolves)) roles[r]++
    s.settings = { ...s.settings, seats: t.seats, firstNightSeer: t.firstNightSeer, roles }
    s.players = Array.from({ length: t.people }, (_, i) => ({
      ...seat('p' + i, '人' + i, i),
      connected: true,
      isHost: !i,
    }))
    return { state: s, seed: t.seed }
  })
  .filter(({ state }) => !settingsErrors(state).length)

const move = fc.record({
  who: fc.nat(MAX_SEATS - 1),
  // Mostly useful moves, so that games get somewhere.
  kind: fc.constantFrom('act', 'act', 'act', 'act', 'wait', 'expire', 'expire', 'hurry', 'drop', 'chat'),
  choice: fc.nat(100),
  delay: fc.nat(9000),
})
const game = fc.record({ table, moves: fc.array(move, { maxLength: 120 }) })

function reply(a: ActionPrompt, choice: number): ClientMessage {
  switch (a.type) {
    case 'target':
    case 'vote':
      return { type: a.type, playerId: a.candidates[choice % a.candidates.length] }
    case 'readyToVote':
      return { type: 'readyToVote', ready: !a.ready }
    case 'claim':
      return { type: 'claim', role: 'seer' }
    default:
      return { type: a.type }
  }
}

/** Plays the moves and shows every state to `look`, together with who has confirmed a role card. */
function play(
  { table: { state, seed }, moves }: typeof game extends fc.Arbitrary<infer T> ? T : never,
  look: (s: State, now: number, seen: Set<string>, before?: State, cmd?: Parameters<typeof step>[1]) => void,
  finish = false,
) {
  const random = rng(seed)
  const seen = new Set<string>()
  let now = 1000
  let s = step(state, { type: 'message', id: 'p0', message: { type: 'start' } }, { now, random }).state
  look(s, now, seen)
  const run = (cmd: Parameters<typeof step>[1]) => {
    const before = s
    s = step(s, cmd, { now, random }).state
    if (cmd.type === 'message' && cmd.message.type === 'confirmRole') seen.add(cmd.id)
    look(s, now, seen, before, cmd)
  }
  for (const m of moves) {
    if (s.phase === 'ended') break
    const p = humans(s)[m.who % humans(s).length]
    now += m.kind === 'expire' ? Math.max(0, deadline(s) - now) : m.delay
    if (deadline(s) <= now) run({ type: 'tick' })
    if (m.kind === 'drop') run({ type: 'connection', id: p.id, connected: !p.connected })
    if (m.kind === 'hurry' && s.endsAt !== null && s.endsAt > now + 10000) {
      const host = humans(s).find((p) => p.isHost)
      if (host) run({ type: 'message', id: host.id, message: { type: 'hurry', phase: s.phase } })
    }
    const view = project(s, p.id, now)
    if (m.kind === 'act' && view.prompts.length)
      run({
        type: 'message',
        id: p.id,
        message: reply(view.prompts[m.choice % view.prompts.length], m.choice),
      })
    if (m.kind === 'chat' && view.chat.length)
      run({ type: 'message', id: p.id, message: { type: 'chat', channel: view.chat[0], text: 'やあ' } })
  }
  // Everybody walks away: timeouts alone have to finish the game.
  for (let i = 0; finish && i < 1000 && s.phase !== 'ended'; i++) {
    now = Math.max(now, deadline(s))
    run({ type: 'tick' })
  }
  return s
}
const views = (s: State, now: number): [string, RoomView][] =>
  humans(s).map((p) => [p.id, project(s, p.id, now)])

it('asks nothing of a player who has not seen their role card, and then leaves time to choose', async () => {
  await fc.assert(
    fc.property(game, (g) => {
      play(g, (s, now, seen, before) => {
        if (s.phase === 'ended') return
        for (const [id, view] of views(s, now)) {
          if (seen.has(id)) continue
          expect(view.prompts.filter((a) => a.type !== 'confirmRole')).toEqual([])
          expect(view.chat.filter((c) => c !== 'ghosts')).toEqual([])
          expect(() =>
            step(
              s,
              { type: 'message', id, message: { type: 'claim', role: 'seer' } },
              { now, random: () => 0 },
            ),
          ).toThrow(Invalid)
        }
        if (!before || before.phase !== s.phase || before.serial !== s.serial) return
        for (const [id, view] of views(s, now)) {
          const late = project(before, id, now).prompts.some((a) => a.type === 'confirmRole')
          if (late && view.prompts.some((a) => ['target', 'vote', 'sleep'].includes(a.type)))
            expect(s.endsAt! - now).toBeGreaterThanOrEqual(30000)
        }
      })
    }),
  )
})

it('accepts exactly the choices it offers', async () => {
  await fc.assert(
    fc.property(game, (g) => {
      play(g, (s, now) => {
        const send = (id: string, message: ClientMessage) => () =>
          step(s, { type: 'message', id, message }, { now, random: () => 0 })
        for (const [id, view] of views(s, now))
          for (const type of ['target', 'vote'] as const) {
            const a = view.prompts.find((a) => a.type === type)
            for (const q of s.players) {
              const offered = !!a && 'candidates' in a && a.candidates.includes(q.id)
              if (offered) expect(send(id, { type, playerId: q.id })).not.toThrow()
              else expect(send(id, { type, playerId: q.id })).toThrow(Invalid)
            }
          }
      })
    }),
  )
})

it('shows a living player the same view whatever the secrets of the others are', async () => {
  await fc.assert(
    fc.property(game, (g) => {
      play(g, (s, now) => {
        if (s.phase === 'ended') return
        for (const me of humans(s).filter((p) => p.alive)) {
          const other = structuredClone(s)
          const known = (p: State['players'][number]) =>
            p.id === me.id || (me.role === 'werewolf' && p.role === 'werewolf')
          const strangers = other.players.filter((p) => !known(p))
          const roles = strangers.map((p) => p.role)
          strangers.forEach((p, i) => {
            p.role = roles[(i + 1) % roles.length]
            p.results = [{ id: me.id, wolf: true, day: 0 }]
            p.guard = me.id
            p.choice = me.id
            if (p.left?.cause === 'attacked') p.left.cause = 'cursed'
          })
          for (const e of other.log)
            if (e.channel === 'private' && e.recipient !== me.id) e.text = 'ひみつ'
            else if (e.channel === 'ghosts' || (e.channel === 'wolves' && me.role !== 'werewolf'))
              e.text = 'ひみつ'
          expect(project(other, me.id, now)).toEqual(project(s, me.id, now))
        }
      })
    }),
  )
})

it('closes every chat once the game is over', async () => {
  await fc.assert(
    fc.property(game, (g) => {
      play(g, (s, now) => {
        if (s.phase !== 'ended') return
        for (const [id, view] of views(s, now)) {
          expect(view.chat).toEqual([])
          for (const channel of ['public', 'wolves', 'ghosts'] as const)
            expect(() =>
              step(
                s,
                { type: 'message', id, message: { type: 'chat', channel, text: 'やあ' } },
                { now, random: () => 0 },
              ),
            ).toThrow(Invalid)
        }
      })
    }),
  )
})

it('opens the wolf chat only to living wolves with another person to talk to, after the first night', async () => {
  await fc.assert(
    fc.property(game, (g) => {
      play(g, (s, now) => {
        for (const [id, view] of views(s, now)) {
          if (!view.chat.includes('wolves')) continue
          expect(s.phase).toBe('night')
          expect(s.day).toBeGreaterThan(0)
          const pack = humans(s).filter((p) => p.alive && p.role === 'werewolf')
          expect(pack.map((p) => p.id)).toContain(id)
          expect(pack.length).toBeGreaterThan(1)
        }
      })
    }),
  )
})

it('reads only werewolves as wolves and marks only missed human seer choices', async () => {
  await fc.assert(
    fc.property(game, (g) => {
      const check: Parameters<typeof play>[1] = (s, now, _seen, before, cmd) => {
        if (!before || before.phase !== 'night' || s.phase === 'night') return
        for (const p of humans(before)) {
          if (!p.alive || p.role !== 'seer' || (!before.day && !before.settings.firstNightSeer)) continue
          // Submitting the last choice can itself end the night.
          const chosen =
            cmd?.type === 'message' && cmd.id === p.id && cmd.message.type === 'target'
              ? cmd.message.playerId
              : p.choice
          const reading = project(s, p.id, now).results.at(-1)
          expect(reading?.day).toBe(before.day)
          if (chosen) {
            expect(reading?.id).toBe(chosen)
            expect(reading).not.toHaveProperty('random')
          } else expect(reading?.random).toBe(true)
        }
      }
      const s = play(g, check, true)
      for (const p of s.players)
        for (const r of p.results) {
          expect(r.wolf).toBe(player(s, r.id).role === 'werewolf')
          if (p.isNpc || p.role !== 'seer') expect(r).not.toHaveProperty('random')
        }
    }),
  )
})

it('starts no game where two AI players share a pair of traits while another pair is unused', async () => {
  await fc.assert(
    fc.property(table, ({ state, seed }) => {
      const r: Session = { state, game: '', counts: {}, hints: {} }
      apply(r, { type: 'message', id: 'p0', message: { type: 'start' } }, { now: 1000, random: rng(seed) })
      const bots = r.state.players.filter((p) => p.isNpc)
      expect(Object.keys(r.traits!).sort()).toEqual(bots.map((p) => p.id).sort())
      const traits = Object.values(r.traits!)
      for (const pairs of [
        traits.map((t) => `${t.outgoing} ${t.bold}`),
        traits.map((t) => `${t.wary} ${t.playful}`),
      ])
        expect(new Set(pairs).size).toBe(Math.min(4, bots.length))
    }),
  )
})

it('only moves forward and always reaches an end with the right winner', async () => {
  await fc.assert(
    fc.property(game, (g) => {
      const order = (s: State, _now: number, _seen: unknown, before?: State) => {
        if (!before) return
        expect(s.day).toBeGreaterThanOrEqual(before.day)
        expect(s.serial).toBeGreaterThanOrEqual(before.serial)
        for (const p of before.players)
          if (!p.alive) expect(s.players.find((q) => q.id === p.id)!.alive).toBe(false)
        expect(s.endsAt === null).toBe(s.phase === 'ended')
      }
      const s = play(g, order, true)
      expect(s.phase).toBe('ended')
      const exiled = s.players.find((p) => p.id === s.lastVote?.exiled)
      const alive = (role: RoleId) => living(s).filter((p) => p.role === role).length
      const wolves = alive('werewolf')
      const won = s.result!.winner
      if (won === 'jester') expect(exiled?.role).toBe('jester')
      else {
        expect(won).toBe(alive('fox') ? 'fox' : wolves ? 'wolves' : 'village')
        // Nobody wins while the village still outnumbers the wolves.
        if (wolves) expect(wolves).toBeGreaterThanOrEqual(living(s).length - alive('fox') - wolves)
      }
      expect(s.players).toHaveLength(s.settings.seats)
      expect(new Set(s.players.map((p) => p.avatar)).size).toBe(s.settings.seats)
      expect(new Set(s.players.map((p) => p.name)).size).toBe(s.settings.seats)
      expect(living(s).length).toBeLessThanOrEqual(s.settings.seats)
      expect(npcNames.length).toBeGreaterThanOrEqual(MAX_SEATS)
    }),
  )
})
