import { expect, it } from 'vitest'
import * as fc from 'fast-check'
import { attack, candidates, rowOf, rows, sentences, typed, withMark, type Mark } from './kana'
import { CHAT_MAX } from '../shared/protocol'
import { roles } from '../components/roles'

const living = ['ルゥ', 'ツキ', 'ミナ', 'ナギ']
const taps = (rows: string) => [...rows].map((row) => ({ row }))
const reading = (s: string) => [...s].map((c) => ({ row: rowOf[c] }))

it.each([
  ['らあや', 'ルゥがあやしい'],
  ['たかさ', 'ツキを信じる'],
  ['まなた', 'ミナはどう思う？'],
  ['たかあは', 'ツキの占いは本当？'],
])('expands %s to %s', (keys, line) => {
  expect(candidates(taps(keys), { living })[0]).toBe(line)
})

it.each(['健太', 'Emma', '⭐️', 'N:*', 'ルゥ'])('continues after %s', (name) => {
  const context = { living: [name], draft: 'ねえ、' + name }
  expect(candidates([], { living: [name] })).toEqual([name, 'わたし', 'みんな'])
  expect(candidates([], context)).toContain('が')
  expect(candidates(taps('あや'), context)[0]).toBe('があやしい')
  expect(candidates(taps('さ'), context)[0]).toBe('を信じる')
})

it('keeps dead players as words and limits attack to wolves', () => {
  const ctx = { living: ['ルゥ'], dead: ['ツキ'] }
  expect(candidates([], ctx)).toEqual(['ルゥ', 'ツキ', 'わたし', 'みんな'])
  expect(candidates(taps('たか'), ctx)).toContain('ツキ')
  expect(candidates(taps('たかさ'), ctx)).not.toContain('ツキを信じる')
  const keys = reading('るぅをおそう')
  expect(candidates(keys, ctx)).not.toContain('ルゥをおそう')
  expect(candidates(keys, { ...ctx, wolves: true })).toContain('ルゥをおそう')
  expect(candidates(reading('おそう'), { ...ctx, draft: 'ルゥ' })).not.toContain('をおそう')
})

it('uses the village role names', () => {
  for (const [name, kana] of Object.values(roles)) {
    expect(candidates(reading(kana || 'はんたー'), { living })).toContain(name)
  }
})
it('keeps exact input and only offers whole words that fit', () => {
  const keys = [
    { row: 'は', kana: 'ぱ' },
    { row: 'や', kana: 'ゅ' },
  ]
  expect(candidates(keys, { living })[0]).toBe('ぱゅ')
  expect(candidates(keys, { living })).toContain('パュ')
  expect(candidates(keys, { living, draft: 'あ'.repeat(CHAT_MAX - 1) })).toEqual([])
  expect(candidates([], { living, draft: 'あ'.repeat(CHAT_MAX) })).toEqual([])
})
it('finds every sentence by its full reading for any kana name', async () => {
  const kana = fc.constantFrom(...Object.keys(rowOf).filter((c) => !/[、。？！]/.test(c)))
  await fc.assert(
    fc.property(fc.array(kana, { minLength: 1, maxLength: 10 }), (chars) => {
      const name = chars.join('')
      for (const template of [...sentences, attack]) {
        const parts = template
          .replace('N', name)
          .replaceAll('*', '')
          .split(' ')
          .map((w) => w.split(':'))
        const line = parts.map(([word]) => word).join('')
        const keys = reading(
          parts
            .map(([word, k]) => k ?? word)
            .join('')
            .replace('？', ''),
        )
        expect(candidates(keys, { living: [name], wolves: template === attack })).toContain(line)
      }
    }),
  )
})

it('puts exact typing first and offers plain taps as typed after the best word', () => {
  const exact = [
    { row: 'か', kana: 'き' },
    { row: 'な', kana: 'の' },
    { row: 'あ', kana: 'う' },
  ]
  expect(candidates(exact, { living }).slice(0, 2)).toEqual(['きのう', '昨日'])
  expect(candidates([{ row: 'あ' }, { row: 'か' }, { row: 'あ', kana: 'い' }], { living })[0]).toBe('あかい')
  expect(candidates(taps('らあや'), { living }).slice(0, 2)).toEqual(['ルゥがあやしい', 'らあや'])
})

it.each([
  ['か', '゛', 'が'],
  ['が', '゛', 'か'],
  ['は', '゜', 'ぱ'],
  ['ば', '゜', 'ぱ'],
  ['ぱ', '゛', 'ば'],
  ['つ', '小', 'っ'],
  ['っ', '゛', 'づ'],
  ['う', '゛', 'ゔ'],
  ['ょ', '小', 'よ'],
])('changes %s with %s to %s', (kana, mark, changed) => {
  expect(withMark({ row: rowOf[kana], kana }, mark as Mark)).toEqual({ row: rowOf[kana], kana: changed })
})

it('marks a plain tap and leaves characters without that mark alone', () => {
  expect(withMark({ row: 'さ' }, '゛')).toEqual({ row: 'さ', kana: 'ざ' })
  for (const mark of ['゛', '゜', '小'] as const) expect(withMark({ row: 'な' }, mark)).toEqual({ row: 'な' })
})

it('offers what was typed when no word matches', () => {
  expect(candidates(taps('らららら'), { living })).toEqual(['らららら'])
  const mixed = [...taps('らら'), { row: 'は', kana: 'ぷ' }]
  expect(candidates(mixed, { living })).toEqual(['ららぷ', 'ララプ'])
})

it('always has something to send while the typed characters fit', async () => {
  const key = fc
    .constantFrom(...Object.keys(rowOf))
    .chain((kana) => fc.constantFrom({ row: rowOf[kana] }, { row: rowOf[kana], kana }))
  await fc.assert(
    fc.property(fc.array(key, { minLength: 1, maxLength: 30 }), fc.nat(CHAT_MAX), (keys, length) => {
      const options = candidates(keys, { living, draft: 'あ'.repeat(length) })
      if (length + typed(keys).length <= CHAT_MAX) expect(options).not.toEqual([])
      for (const option of options) expect(length + option.length).toBeLessThanOrEqual(CHAT_MAX)
    }),
  )
})

it('never inserts a name from recent lines unless supplied as a player', async () => {
  const taken = fc.array(fc.constantFrom(...rows), { maxLength: 30 })
  await fc.assert(
    fc.property(taken, fc.subarray(living), (keys, names) => {
      const options = candidates(taps(keys.join('')), { living: names, recent: living })
      for (const name of living.filter((n) => !names.includes(n))) {
        expect(options.some((o) => o.includes(name))).toBe(false)
      }
    }),
  )
})
