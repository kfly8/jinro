import { afterEach, expect, it, vi } from 'vitest'
import { fixture } from '../components/fixtures'
import type { LogEntry, RoomView } from '../shared/protocol'
import { createAudio, soundEnabled, soundEvents } from './audio'
import { Player } from './sound'
import { soundChoice } from './storage'

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const line: LogEntry = {
  id: 5,
  phase: 'day',
  day: 2,
  from: '1',
  channel: 'public',
  kind: 'chat',
  text: 'こんにちは',
}

it('uses the current host until a choice is saved, even across host changes', () => {
  const host = fixture('lobby')
  const guest = fixture('lobby')
  guest.you.isHost = false
  const data = new Map()
  vi.stubGlobal('localStorage', { getItem: data.get.bind(data), setItem: data.set.bind(data) })
  expect(soundEnabled(soundChoice())).toBe(false)
  expect(soundEnabled(soundChoice(), guest)).toBe(false)
  expect(soundEnabled(soundChoice(), host)).toBe(true)
  soundChoice(false)
  expect(soundEnabled(soundChoice(), host)).toBe(false)
  soundChoice(true)
  expect(soundEnabled(soundChoice(), guest)).toBe(true)
  vi.stubGlobal('localStorage', undefined)
  expect(soundEnabled(soundChoice(false), host)).toBe(false)
  expect(soundEnabled(soundChoice(), host)).toBe(true)
})

it('ignores role, life, readiness, choices and private lines even when projection renumbers lines', () => {
  for (const role of ['villager', 'seer', 'werewolf'] as const) {
    for (const ghost of [true, false]) {
      const day = fixture('day', role, ghost, 0)
      const next = fixture('day', role, ghost, 0)
      next.players[0].ready = true
      next.prompts = []
      for (const channel of ['private', 'wolves', 'ghosts'] as const) {
        if (
          ghost ||
          (channel === 'wolves' && role === 'werewolf') ||
          (channel === 'private' && role === 'seer')
        ) {
          next.log.unshift({ ...line, channel, kind: channel === 'private' ? 'result' : 'chat' })
        }
      }
      next.log.forEach((entry, i) => (entry.id = i + 1))
      expect(soundEvents(day, next)).toEqual({ tune: 'village', cues: [] })
      for (const kind of ['chat', 'claim'] as const) {
        const log = [...next.log, { ...line, kind, id: next.log.length + 1 }]
        expect(soundEvents(day, { ...next, log })).toEqual({ tune: 'village', cues: ['message'] })
      }
      const night = fixture('night', role, ghost, 0)
      expect(soundEvents(night, { ...night, prompts: [], log: next.log })).toEqual({
        tune: 'night',
        cues: [],
      })
    }
  }
})

it('handles a rolling public log, own messages, joins, phases and initial views', () => {
  const day = fixture('day')
  const log = [...day.log.slice(2), line]
  expect(soundEvents(day, { ...day, log }).cues).toEqual(['message'])
  expect(soundEvents(day, { ...day, log: [...day.log, { ...line, from: day.you.id }] }).cues).toEqual([])
  const lobby = fixture('lobby')
  expect(soundEvents(lobby, { ...lobby, players: [...lobby.players, lobby.players[0]] }).cues).toEqual([
    'knock',
  ])
  expect(soundEvents(day, fixture('vote'))).toEqual({ tune: 'trial', cues: ['bell'] })
  const end = fixture('ended', 'jester')
  expect(soundEvents(day, end)).toEqual({ tune: 'village', cues: ['jester'] })
  expect(soundEvents(null, end)).toEqual({ tune: 'village', cues: [] })
})

function setup(idle?: 'village') {
  vi.useFakeTimers()
  const doc = Object.assign(new EventTarget(), { hidden: false })
  vi.stubGlobal('document', doc)
  let paused = 0
  let since = 0
  let state = 'suspended'
  const resume = vi.fn(async () => {
    paused += performance.now() - since
    state = 'running'
  })
  const suspend = vi.fn(async () => {
    since = performance.now()
    state = 'suspended'
  })
  const created = vi.fn()
  const node = () => ({
    connect: (target: unknown) => target,
    threshold: {},
    ratio: {},
    gain: { cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
  })
  vi.stubGlobal(
    'AudioContext',
    class {
      constructor() {
        created()
      }
      resume = resume
      suspend = suspend
      close = async () => {}
      get state() {
        return state
      }
      get currentTime() {
        return (performance.now() - paused) / 1000
      }
      createGain = node
      createDynamicsCompressor = node
      createConvolver = node
      createBuffer = () => ({ numberOfChannels: 0 })
    },
  )
  const tune = vi.spyOn(Player.prototype, 'tune').mockReturnValue(20)
  const cue = vi.spyOn(Player.prototype, 'cue').mockImplementation(() => {})
  const bus = vi.spyOn(Player.prototype, 'bus')
  const release = vi.spyOn(Player.prototype, 'release')
  const session = { type: 'auto' }
  vi.stubGlobal('navigator', { audioSession: session })
  const audio = createAudio(idle)
  audio.mount()
  return { audio, session, doc, tune, cue, bus, release, created, resume, suspend }
}

it('unlocks once, schedules ahead, keeps a shared tune and fades on change', () => {
  const { audio, doc, created, resume, suspend, tune, bus, cue, release } = setup()
  audio.update(fixture('role'), false)
  doc.dispatchEvent(new Event('pointerup'))
  expect(created).not.toHaveBeenCalled()
  audio.update(fixture('role'), true)
  doc.dispatchEvent(new Event('pointerup'))
  doc.dispatchEvent(new Event('click'))
  expect(created).toHaveBeenCalledTimes(1)
  expect(resume).toHaveBeenCalledTimes(1)
  expect(bus.mock.calls).toEqual([
    [0.9, 0.35],
    [0.6, 0.25],
  ])
  expect(cue).not.toHaveBeenCalled()
  const music = tune.mock.calls[0][1] as GainNode
  audio.update(fixture('night'), true)
  expect(cue.mock.calls[0][0]).toBe('nightfall')
  expect(music.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.36, 0.08)
  vi.advanceTimersByTime(17999)
  expect(tune).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(1)
  expect(tune).toHaveBeenLastCalledWith('night', music, 20)
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(60000)
  expect(suspend).toHaveBeenCalledOnce()
  expect(tune).toHaveBeenCalledTimes(2)
  doc.hidden = false
  doc.dispatchEvent(new Event('visibilitychange'))
  expect(resume).toHaveBeenCalledTimes(2)
  // Hiding silences everything, and the tune starts afresh without its cue.
  expect(release).toHaveBeenLastCalledWith(18)
  vi.advanceTimersByTime(1000)
  expect(tune).toHaveBeenCalledTimes(3)
  expect(cue).toHaveBeenCalledTimes(1)
  const again = tune.mock.calls[2][1]
  audio.update(fixture('ended', 'werewolf'), true)
  expect(release).toHaveBeenLastCalledWith(20, again)
  expect(cue.mock.calls.at(-1)?.[0]).toBe('wolves')
  expect(tune.mock.calls.at(-1)?.[2]).toBeCloseTo(23.4)
  audio.update(null, true)
  audio.update(fixture('day'), true)
  expect(cue).toHaveBeenCalledTimes(2)
  audio.dispose()
})

it('tries again at the next gesture after a refused resume and saves up no cues', async () => {
  const { audio, doc, created, resume, cue } = setup()
  // Every attempt without a gesture is refused.
  resume.mockRejectedValueOnce(new Error('NotAllowedError'))
  resume.mockRejectedValueOnce(new Error('NotAllowedError'))
  audio.update(fixture('role'), true)
  await Promise.resolve()
  audio.update(fixture('night'), true)
  expect(cue).not.toHaveBeenCalled()
  doc.dispatchEvent(new Event('click'))
  expect(created).toHaveBeenCalledTimes(1)
  expect(resume).toHaveBeenCalledTimes(3)
  audio.update(fixture('morning'), true)
  expect(cue.mock.calls.map(([name]) => name)).toEqual(['daybreak'])
  audio.dispose()
})

it('plays and loops on a page without a room only when turned on, despite the silent switch', () => {
  const { audio, session, created, tune, cue, release } = setup('village')
  audio.update(null, false)
  expect(created).not.toHaveBeenCalled()
  audio.update(null, true)
  expect(session.type).toBe('playback')
  vi.advanceTimersByTime(18000)
  expect(tune.mock.calls.map(([name, , at]) => [name, at])).toEqual([
    ['village', 0],
    ['village', 20],
  ])
  audio.update(null, false)
  expect(release).toHaveBeenLastCalledWith(18)
  expect(session.type).toBe('auto')
  expect(cue).not.toHaveBeenCalled()
  audio.dispose()
})

it('starts when a page opened in the background is shown', () => {
  const { audio, doc, created, tune } = setup('village')
  doc.hidden = true
  audio.update(null, true)
  expect(created).not.toHaveBeenCalled()
  doc.hidden = false
  doc.dispatchEvent(new Event('visibilitychange'))
  expect(tune).toHaveBeenCalledOnce()
  audio.dispose()
})

it('resumes a refused context when sound is turned off and on again', async () => {
  const { audio, created, resume } = setup('village')
  resume.mockRejectedValueOnce(new Error('NotAllowedError'))
  audio.update(null, true)
  await Promise.resolve()
  audio.update(null, false)
  expect(resume).toHaveBeenCalledTimes(1)
  audio.update(null, true)
  expect(created).toHaveBeenCalledTimes(1)
  expect(resume).toHaveBeenCalledTimes(2)
  audio.dispose()
})

it.each(['day', 'vote', 'runoff', 'night'] as const)('counts down once per second in %s', (phase) => {
  const { audio, cue } = setup()
  audio.update({ ...fixture(phase, 'seer', false, 0), endsAt: 11000 }, true)
  vi.advanceTimersByTime(12000)
  expect(cue.mock.calls.map(([name]) => name)).toEqual(phase === 'night' ? [] : Array(10).fill('tick'))
  audio.dispose()
})

it('limits public messages and fails silently without Web Audio', () => {
  const { audio, cue } = setup()
  const day: RoomView = fixture('day')
  audio.update(day, true)
  let log = day.log
  for (const now of [0, 500, 1000]) {
    vi.advanceTimersByTime(now ? 500 : 0)
    log = [...log, { ...line, text: String(now) }]
    audio.update({ ...day, log }, true)
  }
  expect(cue).toHaveBeenCalledTimes(2)
  audio.dispose()
  vi.stubGlobal('AudioContext', undefined)
  const silent = createAudio()
  silent.update(day, true)
})

it('keeps the public countdown when enabling mid-phase or receiving a private update', () => {
  const { audio, cue } = setup()
  const day = { ...fixture('day', 'seer', false, 0), endsAt: 12000 }
  audio.update(day, false)
  vi.advanceTimersByTime(5000)
  audio.update(day, true)
  audio.update({ ...day, now: 6100, log: [...day.log, { ...line, channel: 'private' }] }, true)
  expect(cue).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1000)
  expect(cue.mock.calls.map(([name]) => name)).toEqual(['tick'])
  audio.dispose()
})

it('cancels scheduled sources on the old bus without extending short notes or cutting effects', () => {
  const stops: number[][] = []
  const param = {
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
  }
  const node = () => ({
    connect: (target: unknown) => target,
    threshold: {},
    ratio: {},
    frequency: param,
    Q: param,
    gain: param,
    start() {},
  })
  const source = () => {
    const scheduled: number[] = []
    stops.push(scheduled)
    return {
      ...node(),
      stop(at: number) {
        scheduled.push(at)
      },
    }
  }
  const player = new Player({
    createGain: node,
    createDynamicsCompressor: node,
    createConvolver: node,
    createBuffer: () => ({ numberOfChannels: 0 }),
    createBufferSource: source,
    createOscillator: source,
    createBiquadFilter: node,
  } as unknown as BaseAudioContext)
  const bus = player.bus(0.6, 0.25)
  player.tune('village', bus, 0)
  const notes = stops.length
  player.cue('nightfall', player.bus(0.9, 0.35), 0)
  player.release(1, bus)
  expect(stops.slice(0, notes).some(([end]) => end > 1)).toBe(true)
  expect(
    stops.slice(0, notes).every(([end, cutoff]) => (end > 1 ? cutoff === 1 : cutoff === undefined)),
  ).toBe(true)
  expect(stops.slice(notes).every((times) => times.length === 1)).toBe(true)
  player.release(0.5)
  expect(stops.every((times) => times[0] <= 0.5 || times.at(-1) === 0.5)).toBe(true)
})
