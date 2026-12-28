import { expect, it } from 'vitest'
import { parse } from '../application/validate'

it('needs the phase to hurry', () => {
  expect(parse('{"type":"hurry","phase":"day"}')).toEqual({ type: 'hurry', phase: 'day' })
  expect(parse('{"type":"hurry"}')).toBeNull()
  expect(parse('{"type":"hurry","phase":1}')).toBeNull()
})
it.each(['next'])('accepts only a plain %s command', (type) => {
  expect(parse(JSON.stringify({ type }))).toEqual({ type })
  expect(parse(JSON.stringify({ type, seconds: 0 }))).toBeNull()
})
