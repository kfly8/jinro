import type { Phase, Team } from '../shared/protocol'

// All music and effects are synthesized here: no audio files, no licences, no requests.
// Sounds follow only what everybody may know. Phones lie on one table, so a private action never makes one.
export type Tune = 'village' | 'night' | 'trial'
export type Cue = 'knock' | 'nightfall' | 'daybreak' | 'talk' | 'bell' | 'verdict' | 'message' | 'tick' | Team

// Notes are 'name:length', '-' rests. One chord per bar.
interface Score {
  beat: number // seconds
  bar: number // beats
  melody: string
  chords: string
}
const scores: Record<Tune, Score> = {
  // A round dance in D dorian, six quavers to the bar.
  village: {
    beat: 0.2,
    bar: 6,
    melody: `D5:2 F5:1 A5:2 G5:1 F5:2 E5:1 D5:3 E5:2 F5:1 G5:2 E5:1 C5:3 E5:3
      D5:2 F5:1 A5:2 C6:1 B5:2 A5:1 G5:3 F5:1 E5:1 D5:1 E5:2 C5:1 D5:6
      A5:2 B5:1 C6:2 A5:1 G5:2 E5:1 G5:3 F5:2 G5:1 A5:2 F5:1 E5:2 C5:1 E5:3
      F5:1 G5:1 A5:1 G5:2 E5:1 F5:2 D5:1 B4:3 C5:2 E5:1 D5:2 C5:1 D5:6`,
    chords: 'Dm Dm C C Dm G Am Dm F C Dm Am F G C Dm',
  },
  // A slow music-box waltz in A minor.
  night: {
    beat: 0.82,
    bar: 3,
    melody: `E5:2 C5:1 B4:2 A4:1 C5:1 B4:1 G#4:1 A4:3 F5:2 D5:1 C5:2 B4:1 A4:1 B4:1 C5:1 E4:3
      A4:1 C5:1 E5:1 D5:2 F5:1 E5:2 C5:1 B4:3 C5:1 D5:1 E5:1 F5:1 D5:1 B4:1 C5:1 B4:1 G#4:1 A4:3`,
    chords: 'Am Am E Am Dm Am F E Am Dm Am E F Dm E Am',
  },
  // A heartbeat and a clock, with a few bare notes above.
  trial: {
    beat: 0.72,
    bar: 4,
    melody: `D5:3 D#5:1 D5:4 A4:3 A#4:1 A4:4 F5:3 E5:1 D5:4 C#5:2 E5:2 D5:4`,
    chords: 'Dm Dm Dm Dm Bb Gm A Dm',
  },
}
const steps: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
function hertz(note: string) {
  const [, letter, mark, octave] = /^([A-G])([#b]?)(\d)$/.exec(note)!
  const n = steps[letter] + (mark === '#' ? 1 : mark === 'b' ? -1 : 0) + 12 * (Number(octave) + 1)
  return 440 * 2 ** ((n - 69) / 12)
}
function triad(chord: string) {
  const [, root, minor] = /^([A-G]b?)(m?)$/.exec(chord)!
  const low = hertz(root + '3')
  return [low, low * 2 ** ((minor ? 3 : 4) / 12), low * 2 ** (7 / 12)]
}

function* melodyNotes({ melody, beat }: Score, at: number) {
  for (const token of melody.trim().split(/\s+/)) {
    const [note, length] = token.split(':')
    if (note !== '-') yield { at, hz: hertz(note) }
    at += Number(length) * beat
  }
}

export class Player {
  private ctx: BaseAudioContext
  private dry: GainNode
  private wet: ConvolverNode
  private noise: AudioBuffer
  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx
    const master = ctx.createDynamicsCompressor()
    master.threshold.value = -14
    master.ratio.value = 6
    master.connect(ctx.destination)
    this.dry = ctx.createGain()
    this.dry.connect(master)
    // The hall: two seconds of fading noise.
    const rate = ctx.sampleRate
    const hall = ctx.createBuffer(2, rate * 2, rate)
    this.noise = ctx.createBuffer(1, rate * 2, rate)
    for (const [buffer, power] of [
      [hall, 3],
      [this.noise, 0],
    ] as const)
      for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
        const data = buffer.getChannelData(ch)
        for (let i = 0; i < data.length; i++)
          data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** power
      }
    this.wet = ctx.createConvolver()
    this.wet.buffer = hall
    this.wet.connect(master)
  }
  bus(volume: number, echo: number) {
    const bus = this.ctx.createGain()
    const send = this.ctx.createGain()
    bus.gain.value = volume
    send.gain.value = echo
    bus.connect(this.dry)
    bus.connect(send).connect(this.wet)
    return bus
  }
  // A pass schedules many sources in advance. Cancel those still pending after a fade.
  private sources = new Map<AudioScheduledSourceNode, { out: AudioNode; end: number }>()
  private schedule(source: AudioScheduledSourceNode, out: AudioNode, at: number, end: number) {
    this.sources.set(source, { out, end })
    source.onended = () => this.sources.delete(source)
    source.start(at)
    source.stop(end)
  }
  // Without a bus, silences everything.
  release(at: number, out?: AudioNode) {
    for (const [source, note] of this.sources) {
      if ((!out || note.out === out) && note.end > at) source.stop(at)
    }
  }
  // One partial with a quick attack and an exponential fade.
  private tone(
    out: AudioNode,
    at: number,
    hz: number,
    length: number,
    level: number,
    type: OscillatorType = 'sine',
    attack = 0.005,
  ) {
    const osc = this.ctx.createOscillator()
    const env = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(hz, at)
    env.gain.setValueAtTime(0.0001, at)
    env.gain.exponentialRampToValueAtTime(level, at + attack)
    env.gain.exponentialRampToValueAtTime(0.0001, at + attack + length)
    osc.connect(env).connect(out)
    this.schedule(osc, out, at, at + attack + length + 0.05)
    return osc
  }
  private hiss(out: AudioNode, at: number, length: number, level: number, hz: number, q = 1, attack = 0.003) {
    const src = this.ctx.createBufferSource()
    const filter = this.ctx.createBiquadFilter()
    const env = this.ctx.createGain()
    src.buffer = this.noise
    src.loop = true
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(hz, at)
    filter.Q.value = q
    env.gain.setValueAtTime(0.0001, at)
    env.gain.exponentialRampToValueAtTime(level, at + attack)
    env.gain.exponentialRampToValueAtTime(0.0001, at + attack + length)
    src.connect(filter).connect(env).connect(out)
    this.schedule(src, out, at, at + attack + length + 0.05)
    return filter
  }
  private lute(out: AudioNode, at: number, hz: number, level: number) {
    this.tone(out, at, hz, 0.9, level, 'triangle')
    this.tone(out, at, hz * 2, 0.45, level * 0.35)
    this.tone(out, at, hz * 3, 0.2, level * 0.2)
  }
  private box(out: AudioNode, at: number, hz: number, level: number) {
    this.tone(out, at, hz * 2, 1.9, level)
    this.tone(out, at, hz * 6, 0.5, level * 0.18)
    this.tone(out, at, hz * 10.8, 0.12, level * 0.12)
  }
  private drum(out: AudioNode, at: number, level: number, hz = 95) {
    const osc = this.tone(out, at, hz, 0.28, level)
    osc.frequency.exponentialRampToValueAtTime(hz * 0.5, at + 0.2)
    this.hiss(out, at, 0.03, level * 0.25, 700)
  }
  private wood(out: AudioNode, at: number, level: number, hz = 420) {
    this.tone(out, at, hz, 0.09, level, 'triangle', 0.001)
    this.hiss(out, at, 0.03, level * 0.5, hz * 3, 2)
  }
  private bell(out: AudioNode, at: number, hz: number, level: number) {
    for (const [ratio, part, length] of [
      [0.5, 0.5, 3.2],
      [1, 1, 2.6],
      [1.19, 0.5, 1.8],
      [1.5, 0.35, 1.4],
      [2, 0.5, 1.1],
      [2.74, 0.25, 0.6],
    ])
      this.tone(out, at, hz * ratio, length, level * part)
  }
  private howl(out: AudioNode, at: number, level: number, hz = 330) {
    const osc = this.ctx.createOscillator()
    const soft = this.ctx.createBiquadFilter()
    const env = this.ctx.createGain()
    const sway = this.ctx.createOscillator()
    const depth = this.ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(hz, at)
    osc.frequency.exponentialRampToValueAtTime(hz * 1.75, at + 0.7)
    osc.frequency.setValueAtTime(hz * 1.75, at + 1.5)
    osc.frequency.exponentialRampToValueAtTime(hz * 1.1, at + 2.8)
    sway.frequency.value = 5
    depth.gain.value = hz * 0.018
    sway.connect(depth).connect(osc.frequency)
    soft.type = 'lowpass'
    soft.frequency.value = 900
    env.gain.setValueAtTime(0.0001, at)
    env.gain.exponentialRampToValueAtTime(level, at + 0.6)
    env.gain.setValueAtTime(level, at + 1.6)
    env.gain.exponentialRampToValueAtTime(0.0001, at + 2.9)
    osc.connect(soft).connect(env).connect(out)
    for (const o of [osc, sway]) {
      this.schedule(o, out, at, at + 3)
    }
  }
  private owl(out: AudioNode, at: number, level: number) {
    for (const [wait, length] of [
      [0, 0.16],
      [0.34, 0.5],
    ])
      this.tone(out, at + wait, 390, length, level, 'sine', 0.06).frequency.linearRampToValueAtTime(
        350,
        at + wait + length,
      )
  }
  private bird(out: AudioNode, at: number, level: number, hz: number) {
    for (let i = 0; i < 4; i++) {
      const osc = this.tone(out, at + i * 0.11, hz, 0.07, level, 'sine', 0.01)
      osc.frequency.exponentialRampToValueAtTime(hz * (i % 2 ? 0.75 : 1.3), at + i * 0.11 + 0.07)
    }
  }
  private villageBar(out: AudioNode, start: number, chord: string) {
    const { beat } = scores.village
    const [root, third, fifth] = triad(chord)
    this.tone(out, start, root / 2, 0.55, 0.2, 'triangle')
    this.tone(out, start + 3 * beat, fifth / 2, 0.45, 0.14, 'triangle')
    for (const step of [2, 5])
      for (const hz of [root, third, fifth]) this.lute(out, start + step * beat, hz, 0.045)
    this.drum(out, start, 0.16)
    this.drum(out, start + 3 * beat, 0.08, 130)
    for (const step of [1, 2, 4, 5]) this.hiss(out, start + step * beat, 0.04, 0.02, 6000)
  }
  private nightBar(out: AudioNode, start: number, chord: string, i: number) {
    const { beat } = scores.night
    const [root, third, fifth] = triad(chord)
    this.tone(out, start, root / 2, 2.4, 0.13, 'sine', 0.2)
    this.lute(out, start + beat, third, 0.035)
    this.lute(out, start + 2 * beat, fifth, 0.035)
    if (i % 4 === 0) {
      const wind = this.hiss(out, start, 5, 0.035, 320, 1.5, 3)
      wind.frequency.linearRampToValueAtTime(620, start + 3)
      wind.frequency.linearRampToValueAtTime(280, start + 8)
    }
    if (i === 7) this.owl(out, start + beat, 0.06)
  }
  private trialBar(out: AudioNode, start: number, chord: string) {
    const { beat, bar } = scores.trial
    const [root, , fifth] = triad(chord)
    this.tone(out, start, root / 2, 2.6, 0.14, 'triangle', 0.3)
    this.tone(out, start, fifth / 2, 2.6, 0.07, 'triangle', 0.5)
    for (const step of [0, 2]) {
      this.drum(out, start + step * beat, 0.3, 70)
      this.drum(out, start + (step + 0.35) * beat, 0.18, 62)
    }
    for (let step = 0; step < bar; step++) this.wood(out, start + step * beat, 0.03, step % 2 ? 900 : 1100)
  }
  // Schedules one pass of a tune and returns its length in seconds.
  tune(name: Tune, out: AudioNode, at: number) {
    const score = scores[name]
    for (const note of melodyNotes(score, at)) {
      if (name === 'village') this.lute(out, note.at, note.hz, 0.2)
      else if (name === 'trial') this.box(out, note.at, note.hz / 2, 0.09)
      else this.box(out, note.at, note.hz, 0.13)
    }
    const chords = score.chords.split(' ')
    for (const [i, chord] of chords.entries()) {
      const start = at + i * score.bar * score.beat
      if (name === 'village') this.villageBar(out, start, chord)
      else if (name === 'night') this.nightBar(out, start, chord, i)
      else this.trialBar(out, start, chord)
    }
    return chords.length * score.bar * score.beat
  }
  cue(name: Cue, out: AudioNode, at: number) {
    const run = (notes: string, gap: number, play: 'lute' | 'box', level: number) =>
      notes.split(' ').forEach((n, i) => this[play](out, at + i * gap, hertz(n), level))
    switch (name) {
      case 'knock':
        this.wood(out, at, 0.35, 260)
        this.wood(out, at + 0.16, 0.3, 240)
        break
      case 'nightfall':
        this.howl(out, at, 0.16)
        this.howl(out, at + 1.5, 0.07, 280)
        break
      case 'daybreak':
        this.bird(out, at, 0.06, 3100)
        this.bird(out, at + 0.7, 0.05, 3700)
        this.bell(out, at + 0.5, 523, 0.13)
        this.bell(out, at + 1.3, 659, 0.11)
        this.bird(out, at + 1.9, 0.05, 3300)
        break
      case 'talk':
        run('D5 F5 A5 D6', 0.09, 'lute', 0.2)
        break
      case 'bell':
        this.bell(out, at, 220, 0.26)
        this.bell(out, at + 1.2, 220, 0.2)
        break
      case 'verdict':
        for (let i = 0; i < 12; i++) this.drum(out, at + i * 0.07, 0.06 + i * 0.012, 110)
        this.drum(out, at + 0.95, 0.5, 80)
        this.bell(out, at + 0.95, 165, 0.16)
        break
      case 'message':
        this.box(out, at, hertz('A5') / 2, 0.14)
        break
      case 'tick':
        this.wood(out, at, 0.28, 1000)
        break
      case 'village':
        run('D5 F#5 A5 D6 A5 D6', 0.14, 'lute', 0.24)
        for (const n of ['D4', 'F#4', 'A4', 'D5']) this.lute(out, at + 0.95, hertz(n), 0.09)
        this.bell(out, at + 0.95, 587, 0.09)
        this.drum(out, at + 0.95, 0.2)
        break
      case 'wolves':
        run('D4 F4 A4 G#4', 0.22, 'lute', 0.24)
        this.howl(out, at + 0.9, 0.2)
        this.howl(out, at + 1.4, 0.12, 390)
        this.drum(out, at + 0.9, 0.4, 70)
        break
      case 'fox':
        run('E5 G5 A5 B5 D6 E6 B5 E6', 0.12, 'box', 0.13)
        this.bell(out, at + 1.05, 988, 0.08)
        break
      case 'jester':
        run('C5 E5 G5 E5 C6 G5 E5 C5', 0.11, 'lute', 0.2)
        this.wood(out, at + 0.98, 0.35, 500)
        this.wood(out, at + 1.12, 0.35, 380)
        break
    }
  }
}

export const tunes: Record<Phase, Tune | null> = {
  lobby: 'village',
  role: 'night',
  night: 'night',
  morning: null,
  day: 'village',
  vote: 'trial',
  runoff: 'trial',
  verdict: null,
  hunter: 'trial',
  ended: 'village',
}
export const cues: Partial<Record<Phase, Cue>> = {
  night: 'nightfall',
  morning: 'daybreak',
  day: 'talk',
  vote: 'bell',
  runoff: 'bell',
  verdict: 'verdict',
}
