import { expect, it } from 'vitest'
import { parse } from '../server/validate'

it.each(['next', 'hurry'])('accepts only a plain %s command', (type) => {
  expect(parse(JSON.stringify({ type }))).toEqual({ type })
  expect(parse(JSON.stringify({ type, seconds: 0 }))).toBeNull()
})
