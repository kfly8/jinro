import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const prefix = '@/components/'
const folders = ['./dist/components/', './components/']

export default defineConfig({
  plugins: [
    {
      // Same order as `paths` in tsconfig.json: the compiled component as the Worker uses it,
      // then the source for plain modules. Run `npm run build` first.
      name: 'components-path',
      enforce: 'pre',
      resolveId(id) {
        if (!id.startsWith(prefix)) return
        return folders
          .flatMap((folder) => ['.tsx', '.ts'].map((ext) => folder + id.slice(prefix.length) + ext))
          .map((path) => fileURLToPath(new URL(path, import.meta.url)))
          .find((path) => existsSync(path))
      },
    },
  ],
  test: { environment: 'node', fileParallelism: false },
})
