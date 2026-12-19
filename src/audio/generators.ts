/**
 * Procedural sound generators.
 *
 * Every sound is synthesised on the device into a seamless looping
 * AudioBuffer, so the app needs no audio files, no network and no backend.
 *
 * A generator receives the sample rate, the number of samples to produce
 * (loop length + crossfade tail) and the loop length. It returns one
 * Float32Array per channel. `renderLoop` then folds the tail into the head
 * with an equal-power crossfade so the loop point is inaudible.
 */

export type Generator = (sr: number, total: number, loopLen: number) => Float32Array[]

const CHANNELS = 2
const CROSSFADE_SECONDS = 1.5
const TARGET_RMS = 0.16

const white = () => Math.random() * 2 - 1

/** Smoothly wandering random value in [0, 1] (for gusts, swells, etc.). */
function wander(sr: number, total: number, ratePerSecond: number): Float32Array {
  const out = new Float32Array(total)
  const step = Math.max(1, Math.floor(sr / ratePerSecond))
  let from = Math.random()
  let to = Math.random()
  for (let i = 0; i < total; i++) {
    const k = i % step
    if (k === 0 && i > 0) {
      from = to
      to = Math.random()
    }
    const t = k / step
    const s = t * t * (3 - 2 * t) // smoothstep
    out[i] = from + (to - from) * s
  }
  return out
}

function pinkChannel(total: number): Float32Array {
  // Paul Kellet's refined pink noise filter
  const out = new Float32Array(total)
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
  for (let i = 0; i < total; i++) {
    const w = white()
    b0 = 0.99886 * b0 + w * 0.0555179
    b1 = 0.99332 * b1 + w * 0.0750759
    b2 = 0.969 * b2 + w * 0.153852
    b3 = 0.8665 * b3 + w * 0.3104856
    b4 = 0.55 * b4 + w * 0.5329522
    b5 = -0.7616 * b5 - w * 0.016898
    out[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362
    b6 = w * 0.115926
  }
  return out
}

function brownChannel(total: number): Float32Array {
  const out = new Float32Array(total)
  let last = 0
  for (let i = 0; i < total; i++) {
    last = (last + 0.02 * white()) / 1.02
    out[i] = last
  }
  return out
}

function onePoleLowpass(data: Float32Array, sr: number, cutoff: number): Float32Array {
  const out = new Float32Array(data.length)
  const a = 1 - Math.exp((-2 * Math.PI * cutoff) / sr)
  let y = 0
  for (let i = 0; i < data.length; i++) {
    y += a * (data[i] - y)
    out[i] = y
  }
  return out
}

function onePoleHighpass(data: Float32Array, sr: number, cutoff: number): Float32Array {
  const low = onePoleLowpass(data, sr, cutoff)
  const out = new Float32Array(data.length)
  for (let i = 0; i < data.length; i++) out[i] = data[i] - low[i]
  return out
}

const perChannel = (fn: (ch: number) => Float32Array) =>
  Array.from({ length: CHANNELS }, (_, ch) => fn(ch))

// ---------------------------------------------------------------------------
// Sounds
// ---------------------------------------------------------------------------

export const whiteNoise: Generator = (_sr, total) =>
  perChannel(() => Float32Array.from({ length: total }, white))

export const pinkNoise: Generator = (_sr, total) => perChannel(() => pinkChannel(total))

export const brownNoise: Generator = (_sr, total) => perChannel(() => brownChannel(total))

export const rain: Generator = (sr, total) =>
  perChannel(() => {
    const base = onePoleHighpass(pinkChannel(total), sr, 600)
    const rumble = onePoleLowpass(brownChannel(total), sr, 250)
    const out = new Float32Array(total)
    // Individual droplets: short, bright, randomly spaced noise bursts.
    const dropsPerSecond = 90
    const p = dropsPerSecond / sr
    let env = 0
    let decay = 0
    let hpState = 0
    for (let i = 0; i < total; i++) {
      if (Math.random() < p) {
        env = Math.pow(Math.random(), 2.5) * 1.6
        decay = Math.exp(-1 / (sr * (0.002 + Math.random() * 0.01)))
      }
      env *= decay
      const drop = white() * env
      hpState += 0.25 * (drop - hpState)
      out[i] = base[i] * 0.55 + (drop - hpState) * 0.9 + rumble[i] * 1.2
    }
    return out
  })

export const ocean: Generator = (sr, total) => {
  // Shared swell envelope so both channels breathe together.
  const env = new Float32Array(total)
  let i = 0
  while (i < total) {
    const len = Math.floor(sr * (7 + Math.random() * 5))
    const peak = 0.65 + Math.random() * 0.35
    const crest = 0.55 + Math.random() * 0.1
    for (let k = 0; k < len && i < total; k++, i++) {
      const t = k / len
      const shape =
        t < crest
          ? Math.pow(Math.sin(((t / crest) * Math.PI) / 2), 2)
          : Math.exp(-(t - crest) * 6)
      env[i] = 0.12 + shape * peak
    }
  }
  const smoothEnv = onePoleLowpass(env, sr, 0.6)

  return perChannel(() => {
    const body = brownChannel(total)
    const out = new Float32Array(total)
    let y = 0
    for (let j = 0; j < total; j++) {
      const e = smoothEnv[j]
      // Brighter filter at the crest of each wave = the "crash" hiss.
      const a = 0.01 + 0.12 * e * e
      y += a * (white() - y)
      out[j] = (y * 2.2 + body[j] * 0.9) * e
    }
    return out
  })
}

export const wind: Generator = (sr, total) => {
  const centre = wander(sr, total, 0.25)
  const gust = onePoleLowpass(wander(sr, total, 0.4), sr, 0.5)
  return perChannel(() => {
    const src = pinkChannel(total)
    const out = new Float32Array(total)
    let low = 0
    let band = 0
    const q = 0.35
    for (let i = 0; i < total; i++) {
      const fc = 180 + centre[i] * 700
      const f = 2 * Math.sin((Math.PI * fc) / sr)
      low += f * band
      const high = src[i] - low - q * band
      band += f * high
      out[i] = band * (0.35 + gust[i] * 0.9)
    }
    return out
  })
}

export const fan: Generator = (sr, total) =>
  perChannel(() => {
    const body = onePoleLowpass(brownChannel(total), sr, 900)
    const air = onePoleLowpass(pinkChannel(total), sr, 1800)
    const out = new Float32Array(total)
    const bladeHz = 14
    const humHz = 98
    for (let i = 0; i < total; i++) {
      const t = i / sr
      const blade = 1 + 0.06 * Math.sin(2 * Math.PI * bladeHz * t)
      const hum = Math.sin(2 * Math.PI * humHz * t) * 0.015
      out[i] = (body[i] * 1.4 + air[i] * 0.25) * blade + hum
    }
    return out
  })

/** Womb-like heartbeat at ~66 bpm. Loop length is a whole number of beats. */
export const heartbeatPeriod = (sr: number) => Math.round((sr * 60) / 66)

export const heartbeat: Generator = (sr, total) => {
  const period = heartbeatPeriod(sr)
  const thump = (t: number, freq: number, amp: number) => {
    if (t < 0 || t > 0.25) return 0
    const env = (1 - Math.exp(-t / 0.006)) * Math.exp(-t / 0.07)
    const f = freq * (1 - t * 1.2)
    return Math.sin(2 * Math.PI * f * t) * env * amp
  }
  return perChannel(() => {
    const whoosh = onePoleLowpass(brownChannel(total), sr, 350)
    const out = new Float32Array(total)
    for (let i = 0; i < total; i++) {
      const t = (i % period) / sr
      const beat = thump(t, 55, 1) + thump(t - 0.3, 48, 0.7)
      out[i] = beat * 0.5 + whoosh[i] * 1.1 * (1 + beat * 0.6)
    }
    return out
  })
}

/** Rhythmic "shhh… shhh…" Loop length is a whole number of shushes. */
export const shushPeriod = (sr: number) => Math.round(sr * 1.8)

export const shush: Generator = (sr, total) => {
  const period = shushPeriod(sr)
  return perChannel(() => {
    const src = Float32Array.from({ length: total }, white)
    const out = new Float32Array(total)
    let low = 0
    let band = 0
    const f = 2 * Math.sin((Math.PI * 2600) / sr)
    const q = 1.1
    for (let i = 0; i < total; i++) {
      low += f * band
      const high = src[i] - low - q * band
      band += f * high
      const t = (i % period) / period
      const env = 0.25 + 0.75 * Math.pow(Math.sin(Math.PI * Math.min(1, t / 0.75)), 2)
      out[i] = (band * 0.8 + high * 0.15) * env
    }
    return out
  })
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export function renderLoop(
  ctx: BaseAudioContext,
  generator: Generator,
  loopSamples: number,
): AudioBuffer {
  const sr = ctx.sampleRate
  const fade = Math.floor(sr * CROSSFADE_SECONDS)
  const channels = generator(sr, loopSamples + fade, loopSamples)

  // Equal-power crossfade: fold the tail into the head.
  for (const data of channels) {
    for (let i = 0; i < fade; i++) {
      const x = (i / fade) * (Math.PI / 2)
      data[i] = data[i] * Math.sin(x) + data[loopSamples + i] * Math.cos(x)
    }
  }

  // Loudness-normalise so every sound plays at a similar level.
  let sum = 0
  for (const data of channels) for (let i = 0; i < loopSamples; i++) sum += data[i] * data[i]
  const rms = Math.sqrt(sum / (loopSamples * channels.length)) || 1
  const gain = TARGET_RMS / rms

  const buffer = ctx.createBuffer(channels.length, loopSamples, sr)
  channels.forEach((data, ch) => {
    const out = buffer.getChannelData(ch)
    for (let i = 0; i < loopSamples; i++) out[i] = Math.tanh(data[i] * gain) // soft clip
  })
  return buffer
}
