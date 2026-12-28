import { suggest as phrase } from '../application/passphrase'

export function suggest() {
  return phrase(crypto.getRandomValues(new Uint32Array(3)))
}
