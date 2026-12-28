import { expect, it } from 'vitest'
import { preset } from '../shared/protocol'
import { resizeRoles } from './settings'

it('follows the server preset in both directions until the roles are customized', () => {
  expect(resizeRoles(preset(6), 7)).toEqual(preset(7).roles)
  expect(resizeRoles(preset(7), 6)).toEqual(preset(6).roles)
})
it('adds and removes villagers around a custom role mix without changing the snapshot', () => {
  const settings = preset(7)
  settings.roles.knight = 0
  settings.roles.hunter = 1
  const before = { ...settings.roles }
  expect(resizeRoles(settings, 8)).toEqual({ ...before, villager: before.villager + 1 })
  expect(resizeRoles(settings, 6)).toEqual({ ...before, villager: before.villager - 1 })
  expect(settings.roles).toEqual(before)
})
it('never discards a special role when the host has no villagers left', () => {
  const settings = preset(5)
  settings.roles.hunter = settings.roles.villager
  settings.roles.villager = 0
  expect(resizeRoles(settings, 4)).toEqual(settings.roles)
})
