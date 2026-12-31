import { expect, it } from 'vitest'
import { keyboardWatch, type Screen } from './viewport'

const phone: Screen = { visible: 874, page: 874, touch: true, scale: 1, field: 'none' }

it('sees the keyboard on an iPhone, where the page keeps its height', () => {
  const covered = keyboardWatch()
  expect(covered(phone)).toBe(false)
  expect(covered({ ...phone, field: 'draft' })).toBe(false)
  expect(covered({ ...phone, field: 'draft', visible: 471 })).toBe(true)
  expect(covered({ ...phone, visible: 471 })).toBe(false)
  expect(covered(phone)).toBe(false)
})

it('sees the keyboard on Android, where the page shrinks with it', () => {
  const covered = keyboardWatch()
  covered(phone)
  expect(covered({ ...phone, field: 'draft', visible: 560, page: 560 })).toBe(true)
  expect(covered({ ...phone, field: 'draft' })).toBe(false)
})

it('takes the new height after the phone is turned', () => {
  const covered = keyboardWatch()
  covered(phone)
  covered({ ...phone, visible: 402, page: 402 })
  expect(covered({ ...phone, visible: 402, page: 402, field: 'draft' })).toBe(false)
  expect(covered({ ...phone, visible: 180, page: 402, field: 'draft' })).toBe(true)
  expect(covered({ ...phone, visible: 471, field: 'draft' })).toBe(true)
})

it.each<[string, Partial<Screen>]>([
  ["the browser's own bars", { visible: 790 }],
  ['a pinch zoom', { visible: 437, scale: 2 }],
  ['a smaller window on a computer', { visible: 500, page: 500, touch: false }],
  ['another text field', { visible: 471, field: 'other' }],
])('does not take %s for the keyboard', (_, change) => {
  const covered = keyboardWatch()
  covered(phone)
  expect(covered({ ...phone, field: 'draft', ...change })).toBe(false)
})
