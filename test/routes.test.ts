import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { sources } from './sources'
import { routeOf } from '../zero/shared'

it('keeps the generated routes current', () => {
  execFileSync(process.execPath, ['scripts/route-table.mjs', '--check'])
  expect(routeOf('POST /api/rooms')).toBe('/api/rooms')
  // @ts-expect-error Only registered method/path pairs are keys.
  routeOf('GET /api/rooms')
})

it('defines every route with the Worker factory', () => {
  for (const file of sources('routes')) {
    const source = readFileSync(file, 'utf8')
    expect(source, file).toMatch(
      /import\s*{\s*defineHandler(?:, defineMiddleware)?\s*}\s*from ['"](?:\.\.\/)+zero\/server['"]/,
    )
    expect(source, file).toMatch(/export default defineHandler\s*\(/)
  }
})

it('mounts only the generated table', () => {
  const registrations: string[] = []
  for (const file of sources('.')) {
    const source = readFileSync(file, 'utf8')
    expect(source, file).not.toMatch(
      /\.(?:get|post|put|patch|delete|options|all|route|mount|use)\s*\(\s*['"`]\//,
    )
    expect(source, file).not.toMatch(/\.on\s*\(\s*['"`](?:GET|POST|PUT|PATCH|DELETE|OPTIONS)['"`]/i)
    const calls =
      /\b(?:app|router)\s*\.\s*(?:on|get|post|put|patch|delete|options|all|route|mount|use)\s*\([^\n]*/g
    for (const call of source.matchAll(calls)) registrations.push(file + ' ' + call[0])
  }
  expect(registrations).toEqual([
    "server.tsx app.use('*', async (c, next) => {",
    'server.tsx app.on(method, path, handler)',
  ])
})
