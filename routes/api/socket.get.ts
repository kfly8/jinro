import { defineHandler } from '../../zero/server'
import { workerExports } from '../../server/worker-exports'

export default defineHandler((c) => {
  const { GameRoom } = workerExports(c)
  let id: DurableObjectId
  try {
    id = GameRoom.idFromString(c.req.query('room') ?? '')
  } catch {
    return c.text('部屋が見つかりません', 404)
  }
  return GameRoom.get(id).fetch(c.req.raw)
})
