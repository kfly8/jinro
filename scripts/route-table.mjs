import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { relative, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderTable } from './route-table-rules.mjs'

const root = fileURLToPath(new URL('../routes/', import.meta.url))
const out = new URL('../route-table.gen.ts', import.meta.url)
const files = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
const table = renderTable(files)
if (process.argv.includes('--check')) {
    if (readFileSync(out, 'utf8') !== table) {
        console.error('route-table.gen.ts is out of date. Run node scripts/route-table.mjs')
        process.exitCode = 1
    }
} else writeFileSync(out, table)
