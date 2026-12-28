import { defineHandler } from '../../zero/server'
import { suggest } from '../../server/passphrase'

export default defineHandler((c) => c.json({ passphrase: suggest() }, 200, { 'Cache-Control': 'no-store' }))
