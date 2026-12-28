import { ROLE_IDS, type Game, type RoleCounts, type RoleId } from './game'
import { shuffle, type Random } from './random'

export const names: Record<RoleId, string> = {
  villager: '村人',
  werewolf: '人狼',
  madman: '狂人',
  seer: '占い師',
  medium: '霊媒師',
  knight: '騎士',
  jester: 'てるてる坊主',
  fox: '妖狐',
  hunter: 'ハンター',
  nekomata: '猫又',
}
export function presetRoles(count: number): RoleCounts {
  const werewolf = count >= 10 ? 3 : count >= 7 ? 2 : 1
  const knight = Number(count >= 5)
  const medium = Number(count >= 7)
  const madman = Number(count >= 6)
  return {
    werewolf,
    seer: 1,
    knight,
    medium,
    madman,
    fox: 0,
    hunter: 0,
    jester: 0,
    nekomata: 0,
    villager: count - werewolf - knight - medium - madman - 1,
  }
}

export function roleErrors(roles: RoleCounts, count: number) {
  const errors: string[] = []
  if (ROLE_IDS.reduce((n, r) => n + roles[r], 0) !== count) errors.push('役職の合計を人数に合わせてね')
  if (!roles.werewolf || roles.werewolf * 2 >= count - roles.fox)
    errors.push('人狼は１人以上、妖狐を除いた人数の半分より少なくしてね')
  return errors
}

export function deal(s: Game, random: Random) {
  const roles = shuffle(
    ROLE_IDS.flatMap((r) => Array<RoleId>(s.settings.roles[r]).fill(r)),
    random,
  )
  s.players.forEach((p, i) => {
    p.role = roles[i]
  })
}
