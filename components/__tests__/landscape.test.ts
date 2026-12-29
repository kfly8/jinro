import { expect, it } from 'vitest'
import { landscape } from '../landscape'

it('keeps the proportions of the picture in every window', () => {
  expect(landscape).toMatch(/^<svg viewBox="0 0 1440 640" preserveAspectRatio="xMidYMax slice"/)
})

it('mirrors only parts that exist', () => {
  const ids = [...landscape.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
  expect(new Set(ids).size).toBe(ids.length)
  for (const [, id] of landscape.matchAll(/href="#([^"]+)"/g)) expect(ids).toContain(id)
})
