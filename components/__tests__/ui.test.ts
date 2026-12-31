import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToTest } from '@barefootjs/test'
import { expect, it, vi } from 'vitest'
import { promiseDialog } from '../dialogs'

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
  expect(toolbar.signals).toEqual(expect.arrayContaining(['ruby', 'sound']))
  expect(compile('room-header').find({ tag: 'h1' })).toBeTruthy()
  expect(toolbar.find({ tag: 'button' })?.events).toContain('click')
})
it('binds the name, the passphrase boxes, mode and pending submit', () => {
  const ir = compile('entry-form')
  expect(ir.signals).toEqual(expect.arrayContaining(['creating', 'words', 'name', 'avatar', 'busy']))
  expect(ir.find({ tag: 'form' })?.events).toContain('submit')
  expect(ir.find({ tag: 'dialog' })).toBeTruthy()
  const fields = ir.findAll({ tag: 'input' })
  expect(fields).toHaveLength(2)
  for (const field of fields) expect(field.events).toContain('input')
})

it.each([
  'roster',
  'chat-log',
  'composer',
  'kana-pad',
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
  'install',
])('compiles %s as a Barefoot component', (name) => {
  expect(compile(name).root).toBeTruthy()
})
it('keeps the draft and claim independent of game snapshots', () => {
  const composer = compile('composer')
  expect(composer.signals).toContain('text')
  expect(composer.find({ tag: 'textarea' })?.events).toEqual(['blur', 'input'])
  expect(composer.findAll({ tag: 'form' }).some((f) => f.events.includes('submit'))).toBe(false)
  expect(compile('chat-log').find({ tag: 'section' })?.events).toContain('scroll')
  const claim = compile('claim-dialog')
  expect(claim.signals).toEqual(expect.arrayContaining(['role', 'target', 'wolf']))
  expect(claim.find({ tag: 'select' })).toBeNull()
})

it('shows four promises and nothing else to read', () => {
  const guide = compile('guide')
  expect(guide.findAll({ tag: 'li' })).toHaveLength(4)
  expect(guide.find({ tag: 'details' })).toBeNull()
})

it('keeps the promise through phase changes and reconnects until accepted', () => {
  const button = { focus: vi.fn(), onclick: () => {} }
  const dialog = {
    open: false,
    querySelector: () => button,
    showModal() {
      this.open = true
    },
    close() {
      this.open = false
    },
    oncancel: (_event: Event) => {},
    onclose: () => {},
  }
  vi.stubGlobal('document', { querySelector: () => dialog })
  try {
    const sync = promiseDialog()
    sync('lobby')
    expect(dialog.open).toBe(false)
    sync('role')
    expect(dialog.open).toBe(true)
    expect(button.focus).toHaveBeenCalledOnce()
    const cancel = new Event('cancel', { cancelable: true })
    dialog.oncancel(cancel)
    expect(cancel.defaultPrevented).toBe(true)
    sync('night')
    expect(dialog.open).toBe(true)
    dialog.close()
    dialog.onclose()
    expect(dialog.open).toBe(true)
    dialog.close()
    sync('night')
    expect(dialog.open).toBe(true)
    sync('ended')
    expect(dialog.open).toBe(false)
    sync('day')
    expect(dialog.open).toBe(true)
    button.onclick()
    expect(dialog.open).toBe(false)
    sync('role')
    expect(dialog.open).toBe(false)
  } finally {
    vi.unstubAllGlobals()
  }
})
