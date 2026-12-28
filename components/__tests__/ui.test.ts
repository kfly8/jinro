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
  expect(ir.signals).toContain('view')
  const toolbar = compile('toolbar')
  expect(toolbar.signals).toContain('ruby')
  expect(compile('room-header').find({ tag: 'h1' })).toBeTruthy()
  expect(toolbar.find({ tag: 'button' })?.events).toContain('click')
})
it('binds both fields, mode and pending submit', () => {
  const ir = compile('entry-form')
  expect(ir.signals).toEqual(expect.arrayContaining(['creating', 'phrase', 'name', 'busy']))
  expect(ir.find({ tag: 'form' })?.events).toContain('submit')
  const fields = ir.findAll({ tag: 'input' })
  expect(fields).toHaveLength(2)
  for (const field of fields) expect(field.events).toContain('input')
})

it.each([
  'roster',
  'chat-log',
  'composer',
  'claim-dialog',
  'lobby',
  'role-card',
  'actions',
  'instruction',
  'choices',
  'verdict',
  'morning',
  'ending',
  'celebration',
  'guide',
  'avatar',
  'role-art',
  'marked-text',
])('compiles %s as a Barefoot component', (name) => {
  expect(compile(name).root).toBeTruthy()
})
it('keeps the draft and claim independent of game snapshots', () => {
  const composer = compile('composer')
  expect(composer.signals).toContain('text')
  expect(composer.find({ tag: 'input' })?.events).toContain('input')
  expect(compile('chat-log').find({ tag: 'section' })?.events).toContain('scroll')
  const claim = compile('claim-dialog')
  expect(claim.signals).toEqual(expect.arrayContaining(['role', 'target', 'wolf']))
  expect(claim.find({ tag: 'select' })).toBeNull()
})
