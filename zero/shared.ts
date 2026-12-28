import type { RouteKey } from '../route-table.gen'

export function routeOf(key: RouteKey) {
  return key.slice(key.indexOf(' ') + 1)
}
