// The contract between the server and the UI.
// The server sends a complete, per-player RoomView after every change; the client keeps no game state of its own.

import type {
  Choice,
  Game,
  GamePlayer,
  LogChannel,
  LogEntry,
  Phase,
  PublicClaim,
  RoleCounts,
  RoleId,
  VoteResult,
} from '../domain/game'
import { presetRoles } from '../domain/roles'
export {
  ROLE_IDS,
  type RoleId,
  type RoleCounts,
  type Team,
  type Phase,
  type LogChannel,
  type LogEntry,
  type VoteResult,
} from '../domain/game'

export function preset(seats = 6): RoomSettings {
  return { seats, daySeconds: 180, firstNightSeer: true, roles: presetRoles(seats) }
}

export interface RoomSettings {
  /** Total seats, humans + NPCs. MIN_SEATS..MAX_SEATS. NPCs fill the seats humans leave empty. */
  seats: number
  /** The sum equals `seats`. */
  roles: RoleCounts
  daySeconds: 120 | 180 | 300
  /** Whether the seer may choose someone to read on the first night. */
  firstNightSeer: boolean
}

export const MIN_SEATS = 4
export const MAX_SEATS = 12
export const AVATAR_COUNT = 17
export const NAME_MAX = 10
export const CHAT_MAX = 80
export const PASSPHRASE_MIN = 4
export const PASSPHRASE_MAX = 24

export function isAvatar(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < AVATAR_COUNT
}

export interface PlayerView extends Pick<
  GamePlayer,
  'id' | 'name' | 'isNpc' | 'alive' | 'left' | 'role' | 'claim'
> {
  /** What an NPC was like, only after the game ends. */
  character?: { name: string; kana?: string; habit: string }
  avatar: number
  isHost: boolean
  connected: boolean
  ready: boolean
}

/** What the viewer can do now. The UI shows controls only for the entries present here. */
export type ActionPrompt =
  | { type: 'next' }
  | { type: 'confirmRole' }
  | { type: 'sleep' } // no night ability: tap to say good night (keeps abilities secret)
  | Choice
  | { type: 'readyToVote'; ready: boolean }
  | { type: 'claim' }

export interface RoomView {
  passphrase: string
  phase: Phase
  /** 0 on the first night, then 1, 2, ... */
  day: number
  /** Epoch ms, or null when the phase has no timer. */
  endsAt: number | null
  /** Server clock when this view was built, so that the client can correct its own. */
  now: number
  you: { id: string; isHost: boolean; alive: boolean; role: RoleId | null }
  /** Only the viewer's readings, dated by the night or vote. */
  results: GamePlayer['results']
  waiting: number | null
  players: PlayerView[]
  settings: RoomSettings
  /** Problems in the settings, in Japanese. The game can start only when empty. */
  settingsErrors: string[]
  log: LogEntry[]
  prompts: ActionPrompt[]
  /** Channels the viewer may write to now. */
  chat: Exclude<LogChannel, 'private'>[]
  lastVote: VoteResult | null
  result: Game['result']
  /** 'resting' = the daily AI budget is used up or AI failed; NPCs speak with built-in lines. */
  ai: 'on' | 'resting'
}

export type ClientMessage =
  /** Host only. Names the phase, so that a late message cannot cut the next one short. */
  | { type: 'hurry'; phase: Phase }
  | { type: 'settings'; settings: RoomSettings }
  | { type: 'kick'; playerId: string }
  | { type: 'start' }
  | { type: 'chat'; channel: Exclude<LogChannel, 'private'>; text: string }
  | { type: 'next' }
  | { type: 'confirmRole' }
  | { type: 'sleep' }
  | { type: 'target'; playerId: string }
  | { type: 'vote'; playerId: string }
  | { type: 'readyToVote'; ready: boolean }
  /** `result` only for seer / medium claims. */
  | ({ type: 'claim' } & Pick<PublicClaim, 'role' | 'result'>)
  | { type: 'rematch' } // host, after the end: back to the lobby with the same people
  | { type: 'leave' }

// WebSocket close codes sent by the room.
export const CLOSE_REPLACED = 1000
export const CLOSE_FLOODING = 1008
export const CLOSE_SEAT_REMOVED = 4001 // also used when the room expires

export type ServerMessage =
  | { type: 'view'; view: RoomView }
  | { type: 'error'; code: ErrorCode; message: string }

export type ErrorCode =
  | 'not_found'
  | 'invalid'
  | 'full'
  | 'in_progress'
  | 'rate_limited'
  | 'forbidden'
  | 'closed'
  | 'unavailable'

// HTTP
// POST /api/rooms        JoinRequest -> JoinResponse | ApiError   create as host with a generated passphrase
// POST /api/rooms/join   JoinRequest -> JoinResponse | ApiError   join; with a valid token, take the same seat again
// GET  /api/passphrase   -> { passphrase: string }                a fresh suggestion, e.g. "あさひ・きつね・うみ"
// GET  /api/socket?room=<roomId>   WebSocket; the token goes in Sec-WebSocket-Protocol: "jinro", "<token>"
export interface JoinRequest {
  /** On creation, send the suggestion or an empty string. Only an unused, exact suggestion is kept. */
  passphrase: string
  name: string
  /** Preferred face (0..13) for a new seat. */
  avatar?: number
  /** From an earlier JoinResponse for the same passphrase (kept in localStorage). */
  token?: string
}
export interface JoinResponse {
  roomId: string
  playerId: string
  token: string
  /** The actual room passphrase, which may differ from the suggestion. */
  passphrase: string
}
export interface ApiError {
  error: ErrorCode
  message: string
}
