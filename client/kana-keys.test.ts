import { expect, it } from 'vitest'
import { direction } from './kana-keys'
import { flicks } from './kana'

it.each([
  [3, -4, 'か'],
  [-30, 8, 'き'],
  [5, -30, 'く'],
  [30, -8, 'け'],
  [-8, 30, 'こ'],
])('reads a move of %i, %i as %s', (dx, dy, kana) => {
  expect(flicks['か'][direction(dx, dy)]).toBe(kana)
})
