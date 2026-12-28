import { ROLE_IDS, type RoomSettings, type RoleId } from '../shared/protocol'
export function preset(seats: number): RoomSettings['roles'] {
  const list: RoleId[] = [
    'werewolf',
    'seer',
    'villager',
    'villager',
    'knight',
    'madman',
    'werewolf',
    'medium',
    'villager',
    'hunter',
    'werewolf',
    'fox',
  ]
  return Object.fromEntries(
    ROLE_IDS.map((id) => [id, list.slice(0, seats).filter((r) => r === id).length]),
  ) as RoomSettings['roles']
}
