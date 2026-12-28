import { readdirSync } from 'node:fs'
import { join } from 'node:path'

export function* sources(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (
        !['node_modules', 'dist', 'public', 'test', '__tests__'].includes(entry.name) &&
        !entry.name.startsWith('.')
      )
        yield* sources(path)
    } else if (/\.[cm]?[jt]sx?$/.test(path) && !/\.(test|spec)\./.test(path)) yield path
  }
}
