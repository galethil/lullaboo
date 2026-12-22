/**
 * Procedural lullabies.
 *
 * Songs are written as plain text ("C4 D4 E4-2 | ...") and synthesised on the
 * device into looping layers, like the other sounds:
 *   a      the melody played by instrument A (mono)
 *   b      the same melody played by instrument B (mono)
 *   extra  a part that suits the song: a round, strings, sparkles, … (stereo)
 * The "Instrument" slider blends a ↔ b; the second slider sets `extra`.
 * Songs render in 'wrap' loop mode, so the loop restarts exactly on the beat.
 */
import {
  echoes,
  foldTail,
  onePoleLowpass,
  stream,
  white,
  type Channels,
  type Generator,
} from './generators'

// ---------------------------------------------------------------------------
// Notation
// ---------------------------------------------------------------------------

export interface NoteEvent {
  midi: number
  /** Start, in beats from the loop start. */
  beat: number
  beats: number
}

export interface ChordEvent {
  /** MIDI notes of the chord, root position around C3. */
  notes: number[]
  beat: number
  beats: number
}

const PITCH_CLASS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const accidental = (a: string) => (a === '#' ? 1 : a === 'b' ? -1 : 0)
const CHORD_SHAPES: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
}

const tokens = (src: string) => src.split(/\s+/).filter((t) => t && t !== '|')

/**
 * Melody: `<note><octave>[-<beats>]` or `r[-<beats>]` (rest), default 1 beat.
 * Bar lines `|` are only for reading. E.g. "C4 D4 E4-2 | G4-.5 A4-.5 r".
 */
export function parseMelody(src: string): { notes: NoteEvent[]; beats: number } {
  const notes: NoteEvent[] = []
  let beat = 0
  for (const tok of tokens(src)) {
    const m = /^(?:(r)|([A-G])([#b]?)(\d))(?:-(\d*\.?\d+))?$/.exec(tok)
    if (!m) throw new Error(`Bad note "${tok}"`)
    const beats = m[5] ? Number(m[5]) : 1
    if (!m[1]) {
      const midi = 12 * (Number(m[4]) + 1) + PITCH_CLASS[m[2]] + accidental(m[3])
      notes.push({ midi, beat, beats })
    }
    beat += beats
  }
  return { notes, beats: beat }
}

/** Chords: `<root>[#b][m|7|m7|maj7][-<beats>]`, e.g. "C-3 G7-1.5 Am-1.5". */
export function parseChords(src: string): ChordEvent[] {
  const chords: ChordEvent[] = []
  let beat = 0
  for (const tok of tokens(src)) {
    const m = /^([A-G])([#b]?)(m7|maj7|m|7)?(?:-(\d*\.?\d+))?$/.exec(tok)
    if (!m) throw new Error(`Bad chord "${tok}"`)
    const beats = m[4] ? Number(m[4]) : 1
    const root = 48 + PITCH_CLASS[m[1]] + accidental(m[2]) // C3..B3
    chords.push({ notes: CHORD_SHAPES[m[3] ?? ''].map((i) => root + i), beat, beats })
    beat += beats
  }
  return chords
}

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)

// ---------------------------------------------------------------------------
// Instruments: each adds one note into `out` (mono)
// ---------------------------------------------------------------------------

/** Add one note: start sample, frequency, held length in seconds, velocity. */
export type Instrument = (out: Float32Array, at: number, freq: number, seconds: number, sr: number, vel: number) => void

/** A decaying sine partial, using a recursive oscillator (cheap and exactly in tune). */
function partial(
  out: Float32Array,
  at: number,
  freq: number,
  amp: number,
  tau: number,
  sr: number,
  maxSeconds: number,
  attackSeconds = 0.003,
) {
  const n = Math.min(out.length - at, Math.floor(maxSeconds * sr))
  if (freq >= sr / 2 - 200 || n <= 0) return
  const w = (2 * Math.PI * freq) / sr
  const c = 2 * Math.cos(w)
  let s1 = -Math.sin(w) // sin(-w)
  let s2 = -Math.sin(2 * w) // sin(-2w)
  const decay = Math.exp(-1 / (tau * sr))
  const attackN = Math.max(1, Math.floor(attackSeconds * sr))
  const fadeN = Math.min(n, Math.floor(0.05 * sr))
  let env = amp
  for (let i = 0; i < n; i++) {
    const s0 = c * s1 - s2
    s2 = s1
    s1 = s0
    let g = env
    if (i < attackN) g *= i / attackN
    if (i > n - fadeN) g *= (n - i) / fadeN
    out[at + i] += s0 * g
    env *= decay
  }
}

/** Music box: bright tine that rings on, with a hint of inharmonic shimmer. */
export const musicBox: Instrument = (out, at, f, _sec, sr, vel) => {
  partial(out, at, f, vel, 1.3, sr, 3.5, 0.002)
  partial(out, at, f * 2, vel * 0.28, 0.55, sr, 2, 0.002)
  partial(out, at, f * 3, vel * 0.1, 0.3, sr, 1.2, 0.002)
  partial(out, at, f * 5.4, vel * 0.05, 0.12, sr, 0.6, 0.001)
}

/** Marimba: warm wooden bar, short ring. */
export const marimba: Instrument = (out, at, f, _sec, sr, vel) => {
  partial(out, at, f, vel, 0.55, sr, 2.5, 0.001)
  partial(out, at, f * 4, vel * 0.3, 0.12, sr, 0.8, 0.001)
  partial(out, at, f * 10, vel * 0.05, 0.035, sr, 0.25, 0.001)
}

/** Plucked string (Karplus-Strong with a fractional delay, so it stays in tune). */
function pluckString(
  out: Float32Array,
  at: number,
  freq: number,
  sr: number,
  amp: number,
  t60 = 3,
  softness = 0.5,
  maxSeconds = 3.5,
) {
  const n = Math.min(out.length - at, Math.floor(maxSeconds * sr))
  if (n <= 0) return
  const D = sr / freq - 0.5 // the averaging filter adds half a sample
  // Loop gain for a `t60` decay of the fundamental. The averaging filter and the
  // fractional-delay interpolation also lose a little each period, so make up for that.
  const w = (2 * Math.PI * freq) / sr
  const fr = D - Math.floor(D)
  const filterLoss = Math.cos(w / 2) * Math.sqrt((1 - fr) ** 2 + fr ** 2 + 2 * fr * (1 - fr) * Math.cos(w))
  const g = Math.min(0.9995, Math.pow(0.001, 1 / (freq * t60)) / filterLoss)
  const y = new Float32Array(n)
  const exciteN = Math.ceil(D)
  const read = (t: number) => {
    const k = Math.floor(t)
    const fr = t - k
    return k < 0 ? 0 : y[k] * (1 - fr) + y[k + 1] * fr
  }
  // Excitation: one period of smoothed noise, windowed and without DC, for a soft, round pluck.
  const excite = new Float32Array(exciteN)
  let lp = 0
  let mean = 0
  for (let i = 0; i < exciteN; i++) {
    lp += softness * (white() - lp)
    excite[i] = lp
    mean += lp / exciteN
  }
  for (let i = 0; i < exciteN; i++) excite[i] = (excite[i] - mean) * Math.sin((Math.PI * i) / exciteN)
  for (let i = 0; i < n; i++) {
    const p = i - D
    y[i] = (i < exciteN ? excite[i] : 0) + (p >= 1 ? g * 0.5 * (read(p) + read(p - 1)) : 0)
  }
  const fadeN = Math.min(n, Math.floor(0.05 * sr))
  for (let i = 0; i < n; i++) out[at + i] += y[i] * amp * (i > n - fadeN ? (n - i) / fadeN : 1)
}

export const harp: Instrument = (out, at, f, _sec, sr, vel) => pluckString(out, at, f, sr, vel * 3, 3, 0.12)

/** Soft electric piano (FM): a bell-like tone that is damped when the note ends. */
export const piano: Instrument = (out, at, f, sec, sr, vel) => {
  const n = Math.min(out.length - at, Math.floor((sec + 1.2) * sr))
  const w = (2 * Math.PI * f) / sr
  const tine = 7 * f < sr / 2 - 200
  const fadeN = Math.min(n, Math.floor(0.03 * sr))
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const index = 1.3 * Math.exp(-t / 0.35) + 0.15
    const car = Math.sin(w * i + index * Math.sin(w * i))
    let env = (t < 0.003 ? t / 0.003 : 1) * Math.exp(-t / 1.1)
    if (t > sec) env *= Math.exp(-(t - sec) / 0.25)
    if (i > n - fadeN) env *= (n - i) / fadeN
    const bell = tine ? Math.sin(7 * w * i) * 0.08 * Math.exp(-t / 0.05) : 0
    out[at + i] += (car + bell) * env * vel
  }
}

/** Flute: breathy, gentle attack, vibrato that blooms on long notes. */
export const flute: Instrument = (out, at, f, sec, sr, vel) => {
  const hold = sec * 0.92
  const n = Math.min(out.length - at, Math.floor((hold + 0.3) * sr))
  let ph = 0
  let hp = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const vib = 1 + 0.004 * Math.sin(2 * Math.PI * 5 * t) * Math.min(1, Math.max(0, (t - 0.25) / 0.4))
    ph += (2 * Math.PI * f * vib) / sr
    const noise = white()
    hp += 0.2 * (noise - hp)
    const tone = Math.sin(ph) + 0.3 * Math.sin(2 * ph) + 0.1 * Math.sin(3 * ph) + (noise - hp) * 0.05
    let env = t < 0.07 ? t / 0.07 : 1 - 0.12 * Math.min(1, t / Math.max(hold, 0.1))
    if (t > hold) env *= Math.exp(-(t - hold) / 0.07)
    out[at + i] += tone * env * vel
  }
}

// ---------------------------------------------------------------------------
// Song building
// ---------------------------------------------------------------------------

export interface SongSpec {
  bpm: number
  melody: string
  chords: string
}

export interface Song {
  sr: number
  /** Samples to render (loop + tail). */
  total: number
  loopLen: number
  samplesPerBeat: number
  notes: NoteEvent[]
  chords: ChordEvent[]
}

export interface Voice {
  instrument: Instrument
  /** Semitones added to the written melody. */
  transpose: number
  vel?: number
}

/** Loop length of a song in samples: the whole melody, rests included. */
export const songLoopSamples = (spec: SongSpec) => {
  const { beats } = parseMelody(spec.melody)
  return (sr: number) => Math.round((beats * 60 * sr) / spec.bpm)
}

/** Write a melody `octaves` higher or lower, e.g. for a second verse. */
export const shiftOctaves = (src: string, octaves: number) =>
  src.replace(/\b([A-G][#b]?)(\d)/g, (_, note: string, oct: string) => `${note}${Number(oct) + octaves}`)

/** Write a melody `times` over in a row. */
export const repeat = (src: string, times: number) => Array.from({ length: times }, () => src).join(' | ')

/** Render the melody with one instrument (mono). Notes past the loop end wrap to its start. */
export function playMelody(song: Song, voice: Voice, notes = song.notes) {
  const out = new Float32Array(song.total)
  const loopBeats = song.loopLen / song.samplesPerBeat
  for (const n of notes) {
    const beat = n.beat % loopBeats
    const at = Math.round(beat * song.samplesPerBeat)
    const seconds = (n.beats * song.samplesPerBeat) / song.sr
    // A touch of phrasing: downbeat-ish notes a little stronger, with slight random life.
    const accent = n.beat % 1 === 0 ? 1 : 0.85
    voice.instrument(out, at, hz(n.midi + voice.transpose), seconds, song.sr, (voice.vel ?? 1) * accent * (0.9 + Math.random() * 0.1))
  }
  return out
}

const rms = (data: Float32Array, len: number) => {
  let s = 0
  for (let i = 0; i < len; i++) s += data[i] * data[i]
  return Math.sqrt(s / len) || 1
}

/**
 * Scale channels so their combined RMS (over the loop) equals `level`, but
 * never let peaks exceed MAX_CREST × level: plucked notes are very peaky and
 * would otherwise be clipped.
 */
const MAX_CREST = 8
function setLevel(chans: Channels, len: number, level: number) {
  const r = Math.sqrt(chans.reduce((acc, c) => acc + rms(c, len) ** 2, 0) / chans.length) || 1
  let peak = 0
  for (const c of chans) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]))
  const scale = level / Math.max(r, peak / MAX_CREST)
  for (const c of chans) for (let i = 0; i < c.length; i++) c[i] *= scale
  return chans
}

/** An extra part, rendered as 1 or 2 channels. */
export type Part = (song: Song) => Channels

/**
 * Build a song generator: the melody on two instruments (levels matched, so
 * the Instrument slider keeps the loudness steady) and one extra part at
 * `extraLevel` relative to the melody.
 */
export function songGenerator(spec: SongSpec, a: Voice, b: Voice, extra: Part, extraLevel: number): Generator {
  const { notes } = parseMelody(spec.melody)
  const chords = parseChords(spec.chords)
  return (sr, total, loopLen) => {
    const song: Song = { sr, total, loopLen, samplesPerBeat: (60 * sr) / spec.bpm, notes, chords }
    return {
      a: setLevel([playMelody(song, a)], loopLen, 1),
      b: setLevel([playMelody(song, b)], loopLen, 1),
      extra: setLevel(extra(song), loopLen, extraLevel),
    }
  }
}

// ---------------------------------------------------------------------------
// Extra parts
// ---------------------------------------------------------------------------

/** Equal-power pan of a mono signal into [left, right]. */
function pan(mono: Float32Array, position: number): Channels {
  const x = ((position + 1) * Math.PI) / 4
  return [mono.map((v) => v * Math.cos(x)), mono.map((v) => v * Math.sin(x))]
}

const addInto = (target: Channels, src: Channels) => {
  target.forEach((t, ch) => {
    const s = src[ch]
    for (let i = 0; i < t.length; i++) t[i] += s[i]
  })
  return target
}

const stereo = (total: number): Channels => [new Float32Array(total), new Float32Array(total)]

/** Iterate over the chords with their start sample and length in samples. */
function eachChord(song: Song, fn: (chord: ChordEvent, at: number, n: number) => void) {
  for (const c of song.chords) {
    const at = Math.round(c.beat * song.samplesPerBeat)
    if (at >= song.loopLen) break
    fn(c, at, Math.round(c.beats * song.samplesPerBeat))
  }
}

/** Two slightly detuned sawtooths with a slow attack and release: the body of pads and bowed bass. */
function sawPad(
  out: Float32Array,
  at: number,
  n: number,
  freq: number,
  sr: number,
  amp: number,
  { attack = 0.45, release = 0.7, vibrato = 0.003 } = {},
) {
  const len = Math.min(out.length - at, n + Math.floor(release * 3 * sr))
  const phases = [Math.random(), Math.random()]
  const detune = [0.997, 1.003]
  for (let i = 0; i < len; i++) {
    const t = i / sr
    const vib = 1 + vibrato * Math.sin(2 * Math.PI * 4.8 * t)
    let s = 0
    for (let v = 0; v < 2; v++) {
      phases[v] += (freq * detune[v] * vib) / sr
      phases[v] -= Math.floor(phases[v])
      s += 2 * phases[v] - 1
    }
    let env = Math.min(1, t / attack)
    if (i >= n) env *= Math.exp(-(i - n) / (release * sr))
    out[at + i] += s * env * amp
  }
}

/** State-variable band-pass, used for the choir's vowel formants. */
function bandPass(data: Float32Array, sr: number, fc: number, damping: number) {
  const out = new Float32Array(data.length)
  const f = 2 * Math.sin((Math.PI * fc) / sr)
  let low = 0
  let band = 0
  for (let i = 0; i < data.length; i++) {
    low += f * band
    const high = data[i] - low - damping * band
    band += f * high
    out[i] = band
  }
  return out
}

/** Sustained string section playing the chords. */
export const strings: Part = (song) => {
  const out = new Float32Array(song.total)
  eachChord(song, (c, at, n) => {
    for (const note of c.notes) sawPad(out, at, n, hz(note + 12), song.sr, 0.25)
  })
  const soft = onePoleLowpass(onePoleLowpass(out, song.sr, 1400), song.sr, 1400)
  return [soft, soft.slice()]
}

/** A soft "ooh" choir: sawtooth voices through two vowel formants. */
export const choir: Part = (song) => {
  const src = new Float32Array(song.total)
  eachChord(song, (c, at, n) => {
    for (const note of c.notes) sawPad(src, at, n, hz(note + 12), song.sr, 0.25, { attack: 0.6, release: 0.9, vibrato: 0.006 })
  })
  const f1 = bandPass(src, song.sr, 380, 0.25)
  const f2 = bandPass(src, song.sr, 850, 0.2)
  const out = src.map((_, i) => f1[i] + f2[i] * 0.45)
  return [out, out.slice()]
}

/** Bowed cello holding the root of each chord. */
export const cello: Part = (song) => {
  const out = new Float32Array(song.total)
  eachChord(song, (c, at, n) => sawPad(out, at, n, hz(c.notes[0] - 12), song.sr, 0.5, { attack: 0.3, release: 0.5, vibrato: 0.005 }))
  const soft = onePoleLowpass(onePoleLowpass(out, song.sr, 700), song.sr, 900)
  return [soft, soft.slice()]
}

/** Plucked bass on the chord root, on the strong beats. */
export const bass = (beatsPerBar: number): Part => (song) => {
  const out = new Float32Array(song.total)
  eachChord(song, (c, at, n) => {
    const step = (beatsPerBar === 4 ? 2 : 3) * song.samplesPerBeat
    for (let k = 0; k * step < n - 1; k++) {
      pluckString(out, at + Math.round(k * step), hz(c.notes[0] - 12), song.sr, 3, 1.6, 0.25, 2)
    }
  })
  return [out, out.slice()]
}

/** Lute-like broken chords: one plucked chord tone per half beat. */
export const lute: Part = (song) => {
  const left = new Float32Array(song.total)
  const right = new Float32Array(song.total)
  const pattern = [0, 2, 1, 2, 1, 2] // root, fifth, third, ...
  eachChord(song, (c, at, n) => {
    const step = song.samplesPerBeat / 2
    for (let k = 0; k * step < n - 1; k++) {
      const idx = pattern[k % pattern.length]
      const note = c.notes[Math.min(idx, c.notes.length - 1)] + (idx === 0 ? 0 : 12)
      const out = k % 2 === 0 ? left : right
      pluckString(out, at + Math.round(k * step), hz(note), song.sr, k === 0 ? 2.4 : 1.6, 2.2, 0.35, 2.5)
    }
  })
  // Keep both sides present, just leaning.
  return [left.map((v, i) => v + right[i] * 0.4), right.map((v, i) => v + left[i] * 0.4)]
}

/** Waltz accompaniment: low root on beat one, chord on beats two and three. */
export const waltz: Part = (song) => {
  const out = new Float32Array(song.total)
  eachChord(song, (c, at, n) => {
    for (let beat = 0; beat * song.samplesPerBeat < n - 1; beat++) {
      const t = at + Math.round(beat * song.samplesPerBeat)
      if (beat % 3 === 0) pluckString(out, t, hz(c.notes[0] - 12), song.sr, 3, 1.8, 0.3, 2)
      else for (const note of c.notes.slice(0, 3)) pluckString(out, t, hz(note + 12), song.sr, 1, 1.2, 0.4, 1.5)
    }
  })
  return [out, out.slice()]
}

/** "Twinkling stars": occasional high chimes from the major pentatonic scale, scattered left and right. */
export const sparkles: Part = (song) => {
  const [left, right] = stereo(song.total)
  const scale = [0, 2, 4, 7, 9]
  const count = Math.round((song.loopLen / song.sr) * 0.7)
  for (let k = 0; k < count; k++) {
    const at = Math.floor(Math.random() * song.loopLen)
    const f = hz(84 + scale[Math.floor(Math.random() * scale.length)] + (Math.random() < 0.4 ? 12 : 0))
    const amp = 0.5 + Math.random() * 0.5
    const x = ((Math.random() * 1.6 - 0.8 + 1) * Math.PI) / 4 // equal-power pan
    for (const [out, g] of [
      [left, Math.cos(x)],
      [right, Math.sin(x)],
    ] as const) {
      partial(out, at, f, amp * g, 0.9, song.sr, 2.5, 0.002)
      partial(out, at, f * 2.76, 0.15 * g, 0.25, song.sr, 0.8, 0.002)
    }
  }
  return [left, right]
}

/** Dreamy echoes of the melody (only the echoes; the dry melody is in a/b). */
export const echo =
  (voice: Voice): Part =>
  (song) => {
    const dry = playMelody(song, voice)
    return [echoes(dry, song.sr, [0.43, 0.86]), echoes(dry, song.sr, [0.57, 1.14])]
  }

/**
 * The other voices of a round, on their own instrument and side. Each voice
 * enters at `enter` beats and sings the `theme` `times` over, so the round
 * builds up voice by voice and thins out again, like singers finishing in turn.
 */
export const round = (theme: string, voices: { voice: Voice; pan: number; enter: number; times: number }[]): Part => {
  const { notes, beats } = parseMelody(theme)
  return (song) => {
    const out = stereo(song.total)
    for (const { voice, pan: p, enter, times } of voices) {
      const sung = Array.from({ length: times }, (_, k) => notes.map((n) => ({ ...n, beat: n.beat + enter + k * beats }))).flat()
      addInto(out, pan(playMelody(song, voice, sung), p))
    }
    return out
  }
}

/** A gentle river under the boat. */
export const river: Part = (song) => {
  const water = stream(song.sr, song.total, song.loopLen)
  return water.flow.map((flow, ch) => {
    const mixed = flow.map((v, i) => v * 0.7 + water.babble[ch][i] * 0.6)
    return foldTail(onePoleLowpass(mixed, song.sr, 2500), song.loopLen)
  })
}
