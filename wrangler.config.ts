import { defineWranglerConfig } from 'wrangler/experimental-config'

// Build settings only. The Worker itself is configured in cloudflare.config.ts.
export default defineWranglerConfig({
  assetsDirectory: './public',
  // The deploy button runs only `cf build`, so that has to build the browser files too.
  build: { command: 'npm run build' },
  types: {
    generate: false,
  },
})
