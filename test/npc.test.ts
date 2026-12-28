import { expect, it, vi } from 'vitest'
import { lobby, seat, type State } from '../engine/state'
import { project } from '../engine/project'
import { check, prompt, fallback, personalities } from '../server/npc/speech'
import { apply, begin, speak, type Session } from '../server/npc/director'
import { decide, intent, suspicion, type Mind } from '../server/npc/strategy'
import { normalize, suggest } from '../server/passphrase'
import { join, parse } from '../server/validate'
import type { BudgetGuard } from '../server/budget'
import type { RoleId } from '../shared/protocol'

function setup(role: RoleId = 'seer') {
  const s: State = lobby('ひみつのへや')
  s.day = 1
  s.phase = 'day'
  s.endsAt = 120000
  s.players = ([role, 'werewolf', 'villager', 'knight'] as RoleId[]).map((r, i) => ({
    ...seat(String(i), ['ソラ', 'あき', 'リク', 'カイ'][i], i, i !== 1),
    role: r,
    connected: true,
  }))
  return s
}
function mind(s: State): Mind {
  return { view: project(s, '0', 1), results: s.players[0].results }
}
const zero = () => 0
const greet = { kind: 'greet' } as const
it('claims on the first wolf, otherwise waits for day two and votes on the reading', () => {
  const s = setup()
  s.players[0].results.push({ id: '2', day: 0, wolf: false })
  expect(intent(mind(s), zero, false)).toEqual(greet)
  s.day++
  expect(intent(mind(s), zero, false)).toMatchObject({ kind: 'claim', wolf: false })
  s.day = 1
  s.players[0].results.push({ id: '1', day: 1, wolf: true })
  expect(intent(mind(s), zero, false)).toMatchObject({ kind: 'claim', wolf: true })
  s.phase = 'vote'
  expect(decide(mind(s), zero)).toBe('1')
  s.phase = 'night'
  expect(decide(mind(s), zero)).toBe('3')
})
it('occasionally bluffs, avoids known allies, and nudges only eligible suspects', () => {
  const s = setup('werewolf')
  expect(intent(mind(s), zero, false)).toMatchObject({ kind: 'claim', role: 'seer' })
  expect(intent(mind(s), () => 0.9, false).kind).not.toBe('claim')
  const m = mind(s)
  const say = '話を聞きたいな'
  for (const suspect of ['ソラ', 'あき', 'いない'])
    expect(check(JSON.stringify({ say, suspect }), m, greet)?.hint).toBeUndefined()
  m.hint = check(
    '```json\n' + JSON.stringify({ say, suspect: 'カイ', extra: true }) + '\n```',
    m,
    greet,
  )?.hint
  expect(suspicion(m, '3')).toBeGreaterThan(suspicion(m, '2'))
  s.phase = 'night'
  expect(decide(mind(s), zero)).toBe('2')
})
it('rejects malformed, unsafe or revealing speech', () => {
  const m = mind(setup())
  for (const say of [
    '',
    false,
    'hi',
    'あ'.repeat(61),
    '死ね',
    'バカだね',
    'ころす',
    '猫 https://example.com',
    '猫 www.example.jp',
    '私は占い師です',
    'うらないしです',
    'ひとつ\nふたつ',
  ])
    expect(check(JSON.stringify({ say }), m, greet), String(say)).toBeNull()
  expect(check('text', m, greet)).toBeNull()
  const claim = { kind: 'claim', name: 'あき', role: 'seer', wolf: true } as const
  expect(check('{"say":"占い師です。あきさんは人狼です"}', m, claim)).toBeTruthy()
  expect(check('{"say":"占い師です。あきさんは人狼じゃないよ"}', m, claim)).toBeNull()
  expect(personalities).toHaveLength(12)
  expect(new Set(personalities.map((_, i) => fallback(greet, i, zero))).size).toBe(12)
})
it('quotes only the last 20 public lines without the room or private details', () => {
  const s = setup()
  for (let i = 0; i < 24; i++)
    s.log.push({
      id: i,
      day: 1,
      phase: 'day',
      kind: 'chat',
      from: '1',
      text: '行' + i,
      channel: i === 23 ? 'wolves' : 'public',
    })
  const text = prompt(mind(s), greet)[1].content
  expect(JSON.parse(text).引用会話).toHaveLength(20)
  expect(text).not.toContain('行23')
  expect(text).not.toContain(s.passphrase)
  expect(text).not.toContain('占い師')
})
it('prefers a mentioned speaker and caps fallback turns at two each', () => {
  const r: Session = { state: setup(), game: 'game', hints: {}, counts: {} }
  const c = { now: 0, random: zero }
  r.state.ai = 'resting'
  apply(
    r,
    { type: 'message', id: '1', message: { type: 'chat', channel: 'public', text: 'カイさんは？' } },
    c,
  )
  for (let i = 0; i < 6; i++) {
    c.now += 4000
    expect(begin(r, c)).toBeUndefined()
    if (!i) expect(r.state.log.at(-1)?.from).toBe('3')
    if (i < 5) expect(r.next).toBe(c.now + 4000)
  }
  expect(r.next).toBeUndefined()
  expect(Object.values(r.counts)).toEqual([2, 2, 2])
})
it('reserves before inference, settles invalid answers too, and never retries', async () => {
  const r: Session = { state: setup(), game: 'game', hints: {}, counts: {} }
  const job = begin(r, { now: 1, random: zero })!
  const run = vi.fn(async () => ({ choices: [{ message: { content: 'bad' } }], usage: { neurons: 3.7 } }))
  const ai = { run } as unknown as Ai
  const reserve = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce('ticket')
  const settle = vi.fn()
  const guard = { reserve, settle } as unknown as DurableObjectStub<BudgetGuard>
  expect(await speak(job, ai, guard)).toBeUndefined()
  expect(run).not.toHaveBeenCalled()
  expect(await speak(job, ai, guard)).toBeNull()
  expect(run).toHaveBeenCalledTimes(1)
  expect(settle).toHaveBeenCalledWith('ticket', 3.7)
})
it('validates normalized passphrases and incoming frames', () => {
  expect(normalize(' Ａb・ｶﾞ ッツ　')).toBe('abがっつ')
  for (let i = 0; i < 100; i++) expect(join({ name: 'あき', passphrase: suggest() })).toBeTruthy()
  expect(join({ name: 'あき', passphrase: 'あ・・・' })).toBeNull()
  for (const input of [
    'bad',
    'null',
    '[]',
    '{"type":"tick"}',
    '{"type":"chat","channel":"private","text":"あ"}',
    '{"type":"settings","settings":{}}',
    '{"type":"claim","role":"__proto__"}',
    '{"type":"vote","playerId":7}',
  ])
    expect(parse(input)).toBeNull()
})
