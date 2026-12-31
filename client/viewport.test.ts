import { expect, it, vi } from 'vitest'
import { keyboardWatch, setTyping, type Screen } from './viewport'

const phone: Screen = { width: 402, visible: 874, page: 874, touch: true, scale: 1, field: 'none' }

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

it('takes the new height when the phone is turned while typing', () => {
  const covered = keyboardWatch()
  covered(phone)
  expect(covered({ ...phone, field: 'draft', visible: 471 })).toBe(true)
  const wide: Screen = { ...phone, field: 'draft', width: 874, page: 402 }
  expect(covered({ ...wide, visible: 180 })).toBe(true)
  expect(covered({ ...wide, visible: 402 })).toBe(false)
  expect(covered({ ...phone, field: 'draft', visible: 471 })).toBe(true)
  expect(covered({ ...phone, field: 'draft' })).toBe(false)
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

it('stays compact until both keyboards have closed', () => {
  const toggle = vi.fn()
  vi.stubGlobal('document', { body: { classList: { toggle } } })
  try {
    setTyping('kana', true)
    setTyping('system', false)
    setTyping('system', true)
    setTyping('kana', false)
    setTyping('system', false)
    expect(toggle.mock.calls.filter(([name]) => name === 'typing').map(([, on]) => on)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ])
  } finally {
    vi.unstubAllGlobals()
  }
})
