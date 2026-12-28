import type { ApiError, JoinRequest, JoinResponse } from '../shared/protocol'

interface RoomEntry {
  reserveRoom(ip: string): Promise<string | null>
  releaseRoom(ticket: string): Promise<void>
  suggest(): string
  enter(input: JoinRequest, create: boolean): Promise<JoinResponse | ApiError | null>
}

export async function enterRoom(
  input: JoinRequest,
  create: boolean,
  ip: string,
  rooms: RoomEntry,
): Promise<JoinResponse | ApiError> {
  const ticket = create ? await rooms.reserveRoom(ip) : null
  if (create && !ticket)
    return { error: 'rate_limited', message: '今日つくれる部屋はここまで。朝の9時から、またつくれるよ' }

  for (let attempt = 0; attempt < 3; attempt++) {
    const candidate = attempt ? { ...input, passphrase: rooms.suggest() } : input
    const result = await rooms.enter(candidate, create)
    if (!result) continue
    if ('error' in result && ticket) await rooms.releaseRoom(ticket)
    return result
  }
  // A thrown call may have created the room. Only definite refusals return the slot.
  if (ticket) await rooms.releaseRoom(ticket)
  return { error: 'unavailable', message: '部屋をつくれませんでした。もう一度試してね' }
}
