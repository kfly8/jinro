import { preset as standard } from '../shared/protocol'
import { MAX_SEATS, ROLE_IDS, type RoomSettings } from '../shared/protocol'

export function preset(seats: number) {
  return standard(seats).roles
}

export function resizeRoles(settings: RoomSettings, seats: number) {
  const defaults = preset(settings.seats)
  const roles = settings.roles
  if (ROLE_IDS.every((id) => roles[id] === defaults[id])) return preset(seats)

  // Leave special roles to the host when there are no villagers left to remove.
  return { ...roles, villager: Math.min(MAX_SEATS, Math.max(0, roles.villager + seats - settings.seats)) }
}
