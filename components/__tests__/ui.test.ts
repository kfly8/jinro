import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToTest } from '@barefootjs/test'
import { expect, it } from 'vitest'

function compile(name: string) {
  const file = resolve(__dirname, '..', name + '.tsx')
  const ir = renderToTest(readFileSync(file, 'utf8'), file)
  expect(ir.errors).toEqual([])
  return ir
}
it('binds the reading preference and announces the current phase', () => {
  const ir = compile('village')
  expect(ir.signals).toEqual(expect.arrayContaining(['ruby', 'phase']))
  expect(ir.find({ tag: 'h1' })).toBeTruthy()
  expect(ir.find({ tag: 'button' })?.events).toContain('click')
})
it('binds both fields, mode and pending submit', () => {
  const ir = compile('entry-form')
  expect(ir.signals).toEqual(expect.arrayContaining(['creating', 'phrase', 'name', 'busy']))
  expect(ir.find({ tag: 'form' })?.events).toContain('submit')
  const fields = ir.findAll({ tag: 'input' })
  expect(fields).toHaveLength(2)
  for (const field of fields) expect(field.events).toContain('input')
})
