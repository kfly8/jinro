import { expect, it, vi } from 'vitest'
import { enterRoom } from '../application/enter-room'

const input = { name: 'あき', passphrase: 'あさひ・うみ・ねこ' }

function rooms() {
  return {
    reserveRoom: vi.fn(async (): Promise<string | null> => 'ticket'),
    releaseRoom: vi.fn(async () => {}),
    suggest: vi.fn().mockReturnValueOnce('second').mockReturnValueOnce('third'),
    enter: vi.fn().mockResolvedValue(null),
  }
}

it('reserves once and releases after three collisions', async () => {
  const api = rooms()
  expect(await enterRoom(input, true, 'ip', api)).toMatchObject({ error: 'unavailable' })
  expect(api.reserveRoom).toHaveBeenCalledExactlyOnceWith('ip')
  expect(api.enter.mock.calls.map(([request]) => request.passphrase)).toEqual([
    input.passphrase,
    'second',
    'third',
  ])
  expect(api.releaseRoom).toHaveBeenCalledExactlyOnceWith('ticket')
})

it('stops before entry when the daily budget is exhausted', async () => {
  const api = rooms()
  api.reserveRoom.mockResolvedValue(null)
  expect(await enterRoom(input, true, 'ip', api)).toMatchObject({ error: 'rate_limited' })
  expect(api.enter).not.toHaveBeenCalled()
  expect(api.releaseRoom).not.toHaveBeenCalled()
})

it('returns a reservation on refusal but keeps it on an uncertain outcome', async () => {
  const api = rooms()
  const refusal = { error: 'invalid', message: '入力が長すぎます' }
  api.enter.mockResolvedValueOnce(refusal).mockRejectedValueOnce(new Error('timeout'))
  expect(await enterRoom(input, true, 'ip', api)).toEqual(refusal)
  expect(api.releaseRoom).toHaveBeenCalledExactlyOnceWith('ticket')
  await expect(enterRoom(input, true, 'ip', api)).rejects.toThrow('timeout')
  expect(api.releaseRoom).toHaveBeenCalledTimes(1)
})
