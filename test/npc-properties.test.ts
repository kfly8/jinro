import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { check, rejection } from '../application/check'
import { fallback } from '../application/fallback'
import { lobby, seat } from '../application/state'
import { mind } from '../application/session'
import { names } from '../domain/roles'
import { ROLE_IDS } from '../domain/game'
import { personas } from '../domain/npc/personas'
import { evidence, publicReason } from '../domain/npc/evidence'
import type { Mind } from '../domain/npc/mind'

function village() {
  const state = lobby('ひみつのへや')
  state.day = 2
  state.phase = 'day'
  state.players = ['ソラ', 'あき', 'ゲン', 'ココ'].map((name, index) => ({
    ...seat(String(index), name, index, index !== 1),
    role: 'villager' as const,
  }))
  return mind({ state, game: 'g', hints: {}, counts: {} }, state.players[0], 1)
}

const other = fc.constantFrom('1', '2', '3')
const role = fc.constantFrom(...ROLE_IDS)
const report = fc.record({
  from: other,
  day: fc.constantFrom(1, 2),
  role: fc.constantFrom('seer', 'medium'),
  result: fc.record({ playerId: other, isWolf: fc.boolean() }),
})

function publicClues(m: Mind) {
  return [...evidence(m)].map(([id, items]) => ({
    id,
    reason: publicReason(items),
    clues: items.filter((item) => item.public),
  }))
}

it('keeps the same public clues and reasons across private roles, readings and hints', async () => {
  await fc.assert(
    fc.property(
      fc.array(report, { maxLength: 12 }),
      role,
      other,
      fc.boolean(),
      other,
      (claims, ownRole, id, wolf, hint) => {
        const m = village()
        m.claims = claims
        const expected = publicClues(m)
        m.view.you.role = m.view.players[0].role = ownRole
        m.view.players[1].role = 'werewolf'
        m.results = [{ id, wolf, day: 1 }]
        m.hint = hint
        expect(publicClues(m)).toEqual(expected)
      },
    ),
  )
})

it('rejects explicit first-person role declarations during ordinary discussion', async () => {
  await fc.assert(
    fc.property(
      role,
      fc.constantFrom('私', 'ぼく', '俺', 'ワガハイ'),
      fc.constantFrom('は', 'が', 'の役職は'),
      fc.constantFrom('です', 'だよ', 'だった'),
      fc.constantFrom('greet', 'defend'),
      (claimed, first, particle, ending, kind) => {
        const m = village()
        const say = first + particle + names[claimed] + ending
        expect(rejection(say, m, { kind })).toBe('unauthorizedClaim')
        expect(check(JSON.stringify({ say }), m, { kind })).toBeNull()
      },
    ),
  )
})

it('rejects references to a silent player’s opinion even after a claim yesterday', async () => {
  await fc.assert(
    fc.property(
      other,
      role,
      fc.constantFrom('さんの意見に賛成', 'さんの発言が気になる', 'さんの話を聞いたよ'),
      (id, claimed, phrase) => {
        const m = village()
        m.claims.push({ from: id, role: claimed, day: 1 })
        const say = m.view.players[Number(id)].name + phrase
        const i = { kind: 'greet' } as const
        expect(rejection(say, m, i)).toBe('silentAttribution')
        expect(check(JSON.stringify({ say }), m, i)).toBeNull()
        m.claims[0].day = 2
        expect(check(JSON.stringify({ say }), m, i)?.say).toBe(say)
      },
    ),
  )
})

it('accepts built-in readings for ordinary names only with the intended result', async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 0, max: personas.length - 1 }),
      other,
      fc.constantFrom('seer', 'medium'),
      fc.boolean(),
      (avatar, id, role, wolf) => {
        const m = village()
        const name = m.view.players[Number(id)].name
        const i = { kind: 'claim', name, role, wolf } as const
        const say = fallback(i, { avatar, name: m.view.players[0].name }, () => 0)
        const raw = JSON.stringify({ say })
        expect(check(raw, m, i)?.say).toBe(say)
        expect(rejection(say, m, { ...i, wolf: !wolf })).toBe('invalidResult')
      },
    ),
  )
})

it('caps inconsistencies across days and counts only the first ballot of each day', async () => {
  const day = fc.record({
    switched: fc.boolean(),
    missed: fc.boolean(),
    random: fc.boolean(),
    trusted: fc.boolean(),
  })
  await fc.assert(
    fc.property(fc.array(day, { minLength: 1, maxLength: 8 }), (days) => {
      const m = village()
      m.view.day = days.length + 1
      m.votes = []
      m.history = {}
      m.claims = [
        { day: m.view.day, from: '2', role: 'seer', line: 100, result: { playerId: '3', isWolf: true } },
      ]
      let expected = 0
      for (const [index, { switched, missed, random, trusted }] of days.entries()) {
        const day = index + 1
        m.history[day] = {
          said: { '1': '2' },
          trusted: trusted ? { '1': { '3': day } } : {},
          missed: missed ? ['1'] : [],
        }
        m.votes.push(
          { day, round: 1, votes: [{ from: '1', to: switched ? '3' : '2', random }], exiled: null },
          { day, round: 2, votes: [{ from: '1', to: switched ? '2' : '3' }], exiled: null },
        )
        if (switched && !random) expected += 0.35
        if (missed) expected += 0.15
        if (trusted) expected += 0.15
      }
      expect(
        evidence(m)
          .get('1')!
          .reduce((sum, item) => sum + item.weight, 0),
      ).toBeCloseTo(Math.min(0.6, expected))
    }),
  )
})
