import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import ts from 'typescript'
import { expect, it } from 'vitest'

const layers: Record<string, string[]> = {
  domain: ['domain'],
  shared: ['shared', 'domain'],
  application: ['application', 'domain', 'shared'],
  server: ['server', 'application', 'shared'],
  'server.tsx': ['server', 'application', 'shared', 'pages'],
  'pages.tsx': ['components', 'renderer', 'shared', 'domain'],
  client: ['client', 'components', 'shared', 'domain'],
  components: ['components', 'client', 'shared', 'domain'],
}

function* sources(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (!['node_modules', 'dist', 'public', 'test', '__tests__'].includes(entry.name) && !entry.name.startsWith('.'))
        yield* sources(path)
    } else if (/\.[cm]?[jt]sx?$/.test(path) && !/\.(test|spec)\./.test(path)) yield path
  }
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
      const forbidden = /\b(?:Date\s*\.\s*now|new\s+Date\s*\(\s*\)|Math\s*\.\s*random|crypto\s*\.|fetch\s*\(|hono\b|cloudflare:)/
      const match = source.match(forbidden)
      if (match) errors.push(file + ' uses ' + match[0])
    }
  }
  expect(errors).toEqual([])
})
