import { expect, it } from 'vitest'
import { fileRoute, renderTable } from '../scripts/route-table-rules.mjs'

it.each([
    ['index.get.tsx', 'GET', '/'],
    ['api/rooms/index.post.ts', 'POST', '/api/rooms'],
    ['rooms/[id]/[name].get.ts', 'GET', '/rooms/:id/:name'],
])('maps %s to its method and path', (file, method, path) => {
    expect(fileRoute(file)).toMatchObject({ method, path })
})

it.each(['bad.ts', 'x.unknown.ts', 'x.get.js', 'x.test.get.ts', '[...rest].get.ts', '_x/index.get.ts'])(
    'rejects %s',
    (file) => expect(() => fileRoute(file)).toThrow(),
)

it('rejects ambiguous routes', () => {
    expect(() => renderTable(['x.get.ts', 'x/index.get.tsx'])).toThrow(/Duplicate/)
    expect(() => renderTable(['[x].get.ts', '[y].get.ts'])).toThrow(/Duplicate/)
})

it('orders literal routes before parameters independently of filesystem order', () => {
    const files = ['[id].get.ts', 'r.get.tsx']
    const table = renderTable(files)
    expect(table).toBe(renderTable(files.reverse()))
    expect(table.indexOf("path: '/r'")).toBeLessThan(table.indexOf("path: '/:id'"))
})
