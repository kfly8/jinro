import { expect, it } from 'vitest'
import { spread } from './entry'

const empty = ['', '', '']

it.each(['あさひ・うみ・ねこ', 'あさひ うみ　ねこ', ' ・あさひ、うみ。ねこ '])(
  'fills all boxes from %s',
  (text) => {
    expect(spread(empty, 0, text)).toEqual(['あさひ', 'うみ', 'ねこ'])
  },
)

it('fills all boxes with a whole passphrase pasted into any of them', () => {
  for (const at of [0, 1, 2])
    expect(spread(['いぬ', '', 'さる'], at, 'あさひ・うみ・ねこ')).toEqual(['あさひ', 'うみ', 'ねこ'])
})

it('changes only the box being typed in', () => {
  expect(spread(['あさひ', 'うみ', 'ねこ'], 1, 'うま')).toEqual(['あさひ', 'うま', 'ねこ'])
  expect(spread(['あさひ', 'うみ', 'ねこ'], 1, '')).toEqual(['あさひ', '', 'ねこ'])
})

it('drops a typed separator and keeps the next box', () => {
  expect(spread(['', 'うみ', ''], 0, 'あさひ・')).toEqual(['あさひ', 'うみ', ''])
  expect(spread(['あさひ', '', ''], 1, 'うみ・ねこ')).toEqual(['あさひ', 'うみ', 'ねこ'])
})
