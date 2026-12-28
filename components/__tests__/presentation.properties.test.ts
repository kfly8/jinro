import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { soundEvents } from '../../client/audio'
import { ROLE_IDS, type Phase, type RoomView } from '../../shared/protocol'
import { fixture, phases } from '../fixtures'
import { instruction } from '../presentation'

const phase = fc.constantFrom(...(Object.keys(phases) as Phase[]))
const role = fc.constantFrom(...ROLE_IDS)
const view = fc
  .tuple(phase, role, fc.boolean(), fc.boolean(), fc.boolean())
  .map(([phase, role, ghost, first, done]) => fixture(phase, role, ghost, 0, first, done))

it('always gives an instruction, even when a role card is pending in a later phase', async () => {
  await fc.assert(
    fc.property(view, fc.boolean(), fc.boolean(), (room, isHost, pending) => {
      const text = instruction({
        ...room,
        you: { ...room.you, isHost },
        prompts: pending ? [{ type: 'confirmRole' }] : room.prompts,
      })
      expect(text.trim()).not.toBe('')
    }),
  )
})

const hiddenLines = fc.array(
  fc.record({
    id: fc.nat(),
    day: fc.nat(3),
    phase,
    kind: fc.constantFrom('chat', 'result'),
    channel: fc.constantFrom('private', 'wolves', 'ghosts'),
    text: fc.string(),
    from: fc.constantFrom(null, '0', '1'),
  }),
)

function withSecrets(room: RoomView, secrets: RoomView, hidden: RoomView['log']): RoomView {
  return {
    ...room,
    you: { ...room.you, role: secrets.you.role },
    players: room.players.map((p, i) => ({
      ...p,
      role: secrets.players[i]?.role ?? null,
      ready: secrets.players[i]?.ready ?? false,
    })),
    results: secrets.results,
    waiting: secrets.waiting,
    prompts: secrets.prompts,
    chat: secrets.chat,
    log: [...hidden, ...room.log].map((line, id) => ({ ...line, id })),
  }
}

it('keeps sound independent of private state and renumbered logs', async () => {
  await fc.assert(
    fc.property(
      view,
      view,
      view,
      view,
      hiddenLines,
      hiddenLines,
      fc.boolean(),
      (room, next, before, after, oldLines, newLines, samePhase) => {
        const prev = samePhase ? { ...next, now: next.now - 1000, log: next.log.slice(0, -1) } : room
        expect(soundEvents(withSecrets(prev, before, oldLines), withSecrets(next, after, newLines))).toEqual(
          soundEvents(prev, next),
        )
      },
    ),
  )
})
