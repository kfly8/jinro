import type { RoomView } from '../shared/protocol'
import { Player, cues, tunes, type Cue, type Tune } from './sound'

export function soundEnabled(choice: boolean | undefined, view?: RoomView | null) {
  return choice ?? view?.you.isHost ?? false
}

function seconds(view: RoomView) {
  return Math.ceil(((view.endsAt ?? view.now) - view.now) / 1000)
}

// Projection renumbers lines for each viewer. Compare only public content, allowing
// for the oldest chat lines to drop off when the channel reaches its limit.
function messages(view: RoomView) {
  return view.log.filter(
    (line) => line.channel === 'public' && (line.kind === 'chat' || line.kind === 'claim'),
  )
}

function hasMessage(prev: RoomView, next: RoomView) {
  const before = messages(prev)
  const after = messages(next)
  let overlap = Math.min(before.length, after.length)
  while (overlap > 0) {
    const offset = before.length - overlap
    if (
      after.slice(0, overlap).every((line, i) => {
        const old = before[offset + i]
        return (
          old.from === line.from &&
          old.text === line.text &&
          old.kind === line.kind &&
          old.day === line.day &&
          old.phase === line.phase
        )
      })
    )
      break
    overlap--
  }
  return after
    .slice(overlap)
    .some(
      (line) =>
        line.phase === 'day' && line.day === next.day && line.from !== null && line.from !== next.you.id,
    )
}

function countdownTick(prev: RoomView, next: RoomView) {
  if (!['day', 'vote', 'runoff'].includes(next.phase)) return false
  const left = seconds(next)
  return left > 0 && left <= 10 && left < seconds(prev)
}

function humans(view: RoomView) {
  return view.players.filter((p) => !p.isNpc).length
}

function publicCues(prev: RoomView | null, next: RoomView): Cue[] {
  if (!prev) return []
  const phase = next.phase
  if (prev.phase !== phase) {
    const cue = phase === 'ended' ? next.result?.winner : cues[phase]
    return cue ? [cue] : []
  }
  const play: Cue[] = []
  if (phase === 'lobby' && humans(next) > humans(prev)) play.push('knock')
  if (phase === 'day' && prev.log !== next.log && hasMessage(prev, next)) play.push('message')
  if (countdownTick(prev, next)) play.push('tick')
  return play
}

export function soundEvents(prev: RoomView | null, next: RoomView) {
  return { tune: tunes[next.phase], cues: publicCues(prev, next) }
}

const duration: Partial<Record<Cue, number>> = {
  nightfall: 4.5,
  daybreak: 4.5,
  talk: 1.2,
  bell: 4.4,
  verdict: 4.2,
  village: 4.2,
  wolves: 4.4,
  fox: 4.3,
  jester: 1.8,
}

class Mixer {
  private player: Player
  private effects: GainNode
  private track?: { name: Tune; bus: GainNode; end: number }
  private lastMessage = -Infinity

  constructor(private ctx: AudioContext) {
    this.player = new Player(ctx)
    this.effects = this.player.bus(0.9, 0.35)
  }

  loop() {
    const track = this.track
    if (!track || track.end - this.ctx.currentTime > 2) return
    const start = Math.max(track.end, this.ctx.currentTime)
    track.end = start + this.player.tune(track.name, track.bus, start)
  }

  stop(fade = 0) {
    const now = this.ctx.currentTime
    // This includes effects and a former tune that is still fading out.
    if (!fade) this.player.release(now)
    if (!this.track) return
    const bus = this.track.bus
    bus.gain.cancelScheduledValues(now)
    bus.gain.setValueAtTime(bus.gain.value, now)
    bus.gain.linearRampToValueAtTime(0, now + fade)
    if (fade) this.player.release(now + fade, bus)
    this.track = undefined
  }

  private playCues(cues: Cue[], now: number) {
    let duck = 0
    // A stopped clock would save the cues up and play them all at once later.
    if (this.ctx.state !== 'running') return 0
    for (const cue of cues) {
      if (cue === 'message') {
        if (now - this.lastMessage < 1) continue
        this.lastMessage = now
      }
      this.player.cue(cue, this.effects, now)
      duck = Math.max(duck, duration[cue] ?? 0)
    }
    return duck
  }

  play(view: RoomView | null, events: ReturnType<typeof soundEvents>) {
    const now = this.ctx.currentTime
    const duck = this.playCues(events.cues, now)
    const delay = view?.phase === 'ended' ? duck : 0
    if (events.tune !== (this.track?.name ?? null)) {
      // A stopped clock would keep the old tune for a fade during the next one.
      this.stop(this.ctx.state === 'running' ? 1 : 0)
      if (events.tune) {
        const bus = this.player.bus(0.6, 0.25)
        const start = now + delay
        const end = start + this.player.tune(events.tune, bus, start)
        this.track = { name: events.tune, bus, end }
      }
    }
    if (duck && this.track) {
      const gain = this.track.bus.gain
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(gain.value, now)
      gain.linearRampToValueAtTime(0.36, now + 0.08)
      gain.setValueAtTime(0.36, now + duck)
      gain.linearRampToValueAtTime(0.6, now + duck + 0.5)
    }
  }
}

// On an iPhone, Web Audio follows the silent switch unless the page asks for playback.
function ignoreSilentSwitch(on: boolean) {
  const session = (navigator as { audioSession?: { type: string } }).audioSession
  if (session) session.type = on ? 'playback' : 'auto'
}

// `idle` is the tune of a page without a room.
export function createAudio(idle: Tune | null = null) {
  let ctx: AudioContext | undefined
  let mixer: Mixer | undefined
  let view: RoomView | null = null
  let clockOffset = 0
  let enabled = false
  let timer: ReturnType<typeof setInterval> | undefined
  let failed = false

  function close() {
    clearInterval(timer)
    timer = undefined
    failed = true
    mixer = undefined
    try {
      void ctx?.close().catch(() => {})
    } catch {
      // Audio is optional even on browsers with incomplete Web Audio support.
    }
  }

  function safely(action: () => void) {
    if (failed) return
    try {
      action()
    } catch {
      close()
    }
  }

  function advance() {
    if (!mixer || document.hidden) return
    mixer.loop()
    if (!view || view.endsAt === null) return
    const next = { ...view, now: performance.now() + clockOffset }
    if (seconds(next) < seconds(view)) {
      const events = soundEvents(view, next)
      view = next
      if (events.cues.length) mixer.play(next, events)
    }
  }

  function sync(previous: RoomView | null) {
    if (!enabled || !(view || idle) || document.hidden) {
      clearInterval(timer)
      timer = undefined
      // Also when hidden: the paused clock would keep the rest of a cue for a later phase.
      mixer?.stop()
      if (ctx && !enabled) ignoreSilentSwitch(false)
      return
    }
    // Try without waiting for a gesture: browsers may allow it after the tap that led here.
    ctx ??= new AudioContext()
    resume()
    ignoreSilentSwitch(true)
    if (!previous && view) view = { ...view, now: performance.now() + clockOffset }
    mixer ??= new Mixer(ctx)
    mixer.play(view, view ? soundEvents(previous, view) : { tune: idle, cues: [] })
    timer ??= setInterval(() => safely(advance), 200)
  }

  // A refused resume is not a failure: the next gesture tries again.
  function resume() {
    if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {})
  }

  function gesture() {
    if (enabled && !document.hidden) safely(resume)
  }

  function visibility() {
    safely(() => {
      sync(null)
      if (document.hidden) void ctx?.suspend().catch(() => {})
    })
  }

  // A touch counts as a user gesture when the finger lifts, not on pointerdown.
  const gestures = ['pointerup', 'click', 'keydown']

  return {
    mount() {
      for (const name of gestures) document.addEventListener(name, gesture, true)
      document.addEventListener('visibilitychange', visibility)
    },
    dispose() {
      for (const name of gestures) document.removeEventListener(name, gesture, true)
      document.removeEventListener('visibilitychange', visibility)
      close()
    },
    update(next: RoomView | null, on: boolean) {
      const previous = enabled ? view : null
      enabled = on
      // Keep the countdown independent of incoming messages (including private
      // ones). Only the local clock advances it until the public deadline changes.
      if (next && view && view.phase === next.phase && view.endsAt === next.endsAt) {
        view = { ...next, now: view.now }
      } else {
        view = next
        if (next) clockOffset = next.now - performance.now()
      }
      safely(() => sync(previous))
    },
  }
}
