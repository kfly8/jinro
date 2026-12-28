import { preset as standard } from '../engine/state'
export function preset(seats: number) {
  return standard(seats).roles
}
