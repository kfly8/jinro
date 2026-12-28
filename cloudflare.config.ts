import { bindings, defineConfig, exports } from 'cf/config'

// Nothing here may belong to one account: the deploy button builds this file for anyone.
// `npm run deploy` sets the domain and the account of jinro.kobaken.co.
const domain = process.env.JINRO_DOMAIN

export default defineConfig({
  worker: {
    name: 'jinro',
    compatibilityDate: '2026-12-17',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: 'server.tsx',
    domains: domain ? [domain] : [],
    workersDev: !domain,
    previewUrls: false,
    observability: { enabled: true, headSamplingRate: 1, logs: { enabled: true, invocationLogs: false } },
    env: {
      ASSETS: bindings.assets(),
      AI: bindings.ai(),
    },
    exports: {
      GameRoom: exports.durableObject({ storage: 'sqlite' }),
      BudgetGuard: exports.durableObject({ storage: 'sqlite' }),
    },
  },
})
