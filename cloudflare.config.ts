import { bindings, defineConfig, exports } from 'cf/config'

export default defineConfig({
  // Not a secret: pinning it lets CI run with only CLOUDFLARE_API_TOKEN.
  accountId: 'e680616185a3b617a32987a6571991b7',
  worker: {
    name: 'jinro',
    compatibilityDate: '2026-12-17',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: 'server.tsx',
    domains: ['jinro.kobaken.co'],
    workersDev: false,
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
