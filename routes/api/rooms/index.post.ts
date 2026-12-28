import { defineHandler } from '../../../zero/server'
import { checkRateAndOrigin, roomBodyLimit } from '../../../server/room-limits'
import { roomEntry } from '../../../server/room-entry'

export default defineHandler(checkRateAndOrigin('room'), roomBodyLimit, (c) => roomEntry(c, true))
