import { sources } from './sources'
import { readFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import ts from 'typescript'
import { expect, it } from 'vitest'

const layers: Record<string, string[]> = {
  domain: ['domain'],
  shared: ['shared', 'domain'],
  application: ['application', 'domain', 'shared'],
  server: ['server', 'application', 'shared'],
  'server.tsx': ['server', 'routes', 'route-table.gen', 'zero'],
  'route-table.gen.ts': ['routes'],
  routes: ['zero', 'server', 'application', 'shared', 'pages', 'renderer'],
  zero: ['route-table.gen'],
  'pages.tsx': ['components', 'renderer', 'shared', 'domain'],
  client: ['zero', 'client', 'components', 'shared', 'domain'],
  components: ['components', 'client', 'shared', 'domain'],
}

function target(file: string, specifier: string) {
  if (specifier.startsWith('.')) return join(dirname(file), specifier).split('/')[0]
  if (specifier.startsWith('@/')) return normalize(specifier.slice(2)).split('/')[0]
  const name = specifier.split('/')[0]
  return Object.hasOwn(layers, name) ? name : 'external'
}

it('keeps imports within layer boundaries and both rules and room logic pure', () => {
  const errors: string[] = []
  for (const file of sources('.')) {
    const layer = file.split('/')[0]
    const source = readFileSync(file, 'utf8')
    const pure = layer === 'domain' || layer === 'application'
    const { importedFiles } = ts.preProcessFile(source, true, true)
    for (const { fileName } of importedFiles) {
      const dependency = target(file, fileName)
      if (dependency === 'external' && !pure && layer !== 'shared') continue
      if (layers[layer] && !layers[layer].includes(dependency)) errors.push(file + ' imports ' + fileName)
    }
    if (pure) {
      const forbidden =
        /\b(?:Date\s*\.\s*now|performance\s*\.|new\s+Date\s*\(\s*\)|Math\s*\.\s*random|crypto\s*\.|fetch\s*\(|hono\b|cloudflare:)/
      const match = source.match(forbidden)
      if (match) errors.push(file + ' uses ' + match[0])
    }
  }
  expect(errors).toEqual([])
})

it('restricts route and Worker imports even in files outside the named layers', () => {
  for (const file of sources('.')) {
    const { importedFiles } = ts.preProcessFile(readFileSync(file, 'utf8'), true, true)
    for (const { fileName } of importedFiles) {
      const path = fileName.startsWith('.')
        ? join(dirname(file), fileName)
        : normalize(fileName.replace(/^@\//, ''))
      if (path.startsWith('routes/')) expect(['server.tsx', 'route-table.gen.ts'], file).toContain(file)
      if (/^zero\/server(?:\.|$)/.test(path)) expect(file).toMatch(/^(server\.tsx$|routes\/)/)
    }
  }
})
