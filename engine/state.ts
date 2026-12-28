import {
  MAX_SEATS,
  MIN_SEATS,
  ROLE_IDS,
  type PlayerView,
  type RoomView,
  type RoomSettings,
  type LogEntry,
  type RoleId,
} from '../shared/protocol'

export type Random = () => number
export type Clock = { now: number; random: Random }
export type Player = PlayerView & {
  choice: string | null
  guard: string | null
  offline: number | null
  gone?: boolean
  /** Has not confirmed the role card of this game yet. */
  unseen?: boolean
  results: RoomView['results']
}
export interface PublicClaim {
  from: string
  role: RoleId
  day: number
  result?: { playerId: string; isWolf: boolean }
  // Log id of the line that first made this claim. Rooms saved before it was added lack it.
  line?: number
}
export interface State
  extends Pick<
    RoomView,
    'phase' | 'day' | 'endsAt' | 'passphrase' | 'settings' | 'lastVote' | 'result' | 'ai'
  > {
  players: Player[]
  claims: PublicClaim[]
  log: (LogEntry & { recipient?: string })[]
  summary: string[]
  started: number
  round: string[]
  hunter: string | null
  afterHunter: 'morning' | 'verdict'
  serial: number
}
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
export function preset(seats = 6): RoomSettings {
  const werewolf = seats >= 10 ? 3 : seats >= 7 ? 2 : 1
  const knight = Number(seats >= 5)
  const medium = Number(seats >= 7)
  const madman = Number(seats >= 6)
  return {
    seats,
    daySeconds: 180,
    firstNightSeer: true,
    roles: {
      werewolf,
      seer: 1,
      knight,
      medium,
      madman,
      fox: 0,
      hunter: 0,
      jester: 0,
      nekomata: 0,
      villager: seats - werewolf - knight - medium - madman - 1,
    },
  }
}
export function lobby(passphrase: string): State {
  return {
    passphrase,
    settings: preset(),
    players: [],
    claims: [],
    phase: 'lobby',
    day: 0,
    endsAt: null,
    log: [],
    summary: [],
    lastVote: null,
    result: null,
    ai: 'on',
    started: 0,
    round: [],
    hunter: null,
    afterHunter: 'morning',
    serial: 0,
  }
}
export function seat(id: string, name: string, avatar: number, isNpc = false): Player {
  return {
    id,
    name,
    avatar,
    isNpc,
    isHost: false,
    connected: isNpc,
    alive: true,
    left: null,
    role: null,
    ready: false,
    claim: null,
    choice: null,
    guard: null,
    offline: null,
    results: [],
  }
}
export const living = (s: State) => s.players.filter((p) => p.alive)
export const humans = (s: State) => s.players.filter((p) => !p.isNpc)
export const pick = <T>(a: T[], random: Random): T => a[Math.floor(random() * a.length)]
export function shuffle<T>(a: T[], random: Random) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
export function settingsErrors(s: State) {
  const { seats, roles } = s.settings
  const errors: string[] = []
  if (seats < MIN_SEATS || seats > MAX_SEATS || seats < humans(s).length)
    errors.push('参加者が入れる人数にしてね')
  if (ROLE_IDS.reduce((n, r) => n + roles[r], 0) !== seats) errors.push('役職の合計を人数に合わせてね')
  if (!roles.werewolf || roles.werewolf * 2 >= seats - roles.fox)
    errors.push('人狼は１人以上、妖狐を除いた人数の半分より少なくしてね')
  return errors
}
