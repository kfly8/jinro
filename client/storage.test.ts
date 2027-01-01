import { afterEach, expect, it, vi } from 'vitest'
import { kanaChoice, profile, roomPromise } from './storage'

afterEach(() => vi.unstubAllGlobals())

it('remembers acknowledgement across reloads only for the same room', () => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: data.get.bind(data), setItem: data.set.bind(data) })
  expect(roomPromise('one').acknowledged()).toBe(false)
  roomPromise('one').accept()
  expect(roomPromise('one').acknowledged()).toBe(true)
  expect(roomPromise('two').acknowledged()).toBe(false)
  roomPromise().accept()
  expect(data.size).toBe(1)
})

it('keeps acknowledgement for this page when storage is unavailable', () => {
  vi.stubGlobal('localStorage', undefined)
  const promise = roomPromise('one')
  expect(promise.acknowledged()).toBe(false)
  promise.accept()
  expect(promise.acknowledged()).toBe(true)
})

it('ignores malformed profiles and validates each field independently', () => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: data.get.bind(data), setItem: data.set.bind(data) })
  for (const raw of ['{', 'null', '[]', '{"name":1,"avatar":"3"}']) {
    data.set('jinro:profile', raw)
    expect(profile()).toEqual({})
  }
  for (const avatar of [13, 14, 15, 16]) {
    data.set('jinro:profile', JSON.stringify({ name: 'もち', avatar }))
    expect(profile()).toEqual({ name: 'もち', avatar })
  }
  for (const avatar of [-1, 17, 1.5, null]) {
    data.set('jinro:profile', JSON.stringify({ name: 'もち', avatar }))
    expect(profile()).toEqual({ name: 'もち' })
  }
  for (const name of ['あ'.repeat(11), ' ', false]) {
    data.set('jinro:profile', JSON.stringify({ name, avatar: 0 }))
    expect(profile()).toEqual({ avatar: 0 })
  }
  vi.stubGlobal('localStorage', undefined)
  expect(profile({ name: 'もち', avatar: 0 })).toEqual({})
  expect(profile()).toEqual({})
})

it.each([true, false])('starts the compact keyboard by touch (%s) until the player chooses', (touch) => {
  const data = new Map<string, string>()
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' && touch }))
  vi.stubGlobal('localStorage', { getItem: data.get.bind(data), setItem: data.set.bind(data) })
  expect(kanaChoice()).toBe(touch)
  expect(data.size).toBe(0)
  kanaChoice(true)
  expect(kanaChoice()).toBe(true)
  kanaChoice(false)
  expect(kanaChoice()).toBe(false)
  vi.stubGlobal('localStorage', undefined)
  expect(kanaChoice()).toBe(touch)
  expect(kanaChoice(true)).toBe(true)
})
