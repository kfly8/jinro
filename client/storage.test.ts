import { afterEach, expect, it, vi } from 'vitest'
import { roomPromise } from './storage'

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
