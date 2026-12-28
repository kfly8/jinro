import { defineWranglerConfig } from 'wrangler/experimental-config'

// Build settings only. The Worker itself is configured in cloudflare.config.ts.
export default defineWranglerConfig({
  assetsDirectory: './public',
  types: {
    generate: false,
  },
})
