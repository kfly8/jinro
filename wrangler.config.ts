import { defineWranglerConfig } from 'wrangler/experimental-config'

// Build settings only. The Worker itself is configured in cloudflare.config.ts.
export default defineWranglerConfig({
  assetsDirectory: './public',
  // The deploy button runs only `cf build`, so that has to build the browser files too.
  build: {
    command: 'npm run build',
    // Sources only: the build writes to `public/`, `dist/` and `route-table.gen.ts`.
    watchDir: [
      'application',
      'client',
      'components',
      'domain',
      'pages.tsx',
      'renderer.tsx',
      'routes',
      'server',
      'server.tsx',
      'shared',
      'zero',
    ],
  },
  types: {
    generate: false,
  },
})
