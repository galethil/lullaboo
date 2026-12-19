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

interface Wave {
  start: number
  len: number
  peak: number
  /** Absolute sample index where the wave crests / breaks. */
  crest: number
}

/**
 * A train of irregular waves: slow swell up to the crest, then a decay.
 * Shared by all channels so the stereo image breathes together.
 */
function waveTrain(sr: number, total: number, minSeconds: number, maxSeconds: number, floor = 0.12) {
  const env = new Float32Array(total)
  const waves: Wave[] = []
  let i = 0
  while (i < total) {
    const len = Math.floor(sr * (minSeconds + Math.random() * (maxSeconds - minSeconds)))
    const peak = 0.65 + Math.random() * 0.35
    const crest = 0.55 + Math.random() * 0.1
    waves.push({ start: i, len, peak, crest: i + Math.floor(len * crest) })
    for (let k = 0; k < len && i < total; k++, i++) {
      const t = k / len
      const shape =
        t < crest
          ? Math.pow(Math.sin(((t / crest) * Math.PI) / 2), 2)
          : Math.exp(-(t - crest) * 6)
      env[i] = floor + shape * peak
    }
  }
  return { env: onePoleLowpass(env, sr, 0.6), waves }
}

/** The core surf: rumbling body + hiss that brightens at each crest. */
function surf(total: number, env: Float32Array, hiss = 2.2, body = 0.9) {
  const rumble = brownChannel(total)
  const out = new Float32Array(total)
  let y = 0
  for (let j = 0; j < total; j++) {
    const e = env[j]
    const a = 0.01 + 0.12 * e * e
    y += a * (white() - y)
    out[j] = (y * hiss + rumble[j] * body) * e
  }
  return out
}

export const ocean: Generator = (sr, total) => {
  const { env } = waveTrain(sr, total, 7, 12)
  return perChannel(() => surf(total, env))
}

/** Deep, slow waves over a soft murmuring bed and pebbles rustling in the backwash. */
export const oceanMurmur: Generator = (sr, total) => {
  const { env, waves } = waveTrain(sr, total, 9, 14)
  const murmurLevel = onePoleLowpass(wander(sr, total, 0.35), sr, 0.4)
  const murmurPitch = wander(sr, total, 0.2)

  // Rustle swells up just after each crest as the water drags back over stones.
  const rustleEnv = new Float32Array(total).fill(0.08)
  for (const w of waves) {
    const dur = w.start + w.len - w.crest + Math.floor(sr * 1.5)
    for (let k = 0; k < dur && w.crest + k < total; k++) {
      const t = k / dur
      rustleEnv[w.crest + k] += w.peak * 2.6 * Math.sqrt(t) * Math.pow(1 - t, 1.6)
    }
  }

  return perChannel(() => {
    const waveLayer = surf(total, env, 1.6, 1.0)
    const bed = pinkChannel(total)
    const out = new Float32Array(total)
    let low = 0
    let band = 0
    let grain = 0
    let grainDecay = 0
    let hp = 0
    let lp = 0
    for (let i = 0; i < total; i++) {
      // Murmur: band-passed pink noise drifting between ~300 and ~750 Hz.
      const f = 2 * Math.sin((Math.PI * (300 + murmurPitch[i] * 450)) / sr)
      low += f * band
      const high = bed[i] - low - 0.7 * band
      band += f * high
      const murmur = band * (0.45 + 0.55 * murmurLevel[i])

      // Rustle: dense tiny grains, like sand and pebbles rolling.
      if (Math.random() < (rustleEnv[i] * 1400) / sr) {
        grain = Math.pow(Math.random(), 2) * 0.9
        grainDecay = Math.exp(-1 / (sr * (0.0004 + Math.random() * 0.0016)))
      }
      grain *= grainDecay
      const g = white() * grain
      hp += 0.3 * (g - hp)
      lp += 0.55 * (g - hp - lp)

      out[i] = waveLayer[i] + murmur * 0.9 + lp * 0.8
    }
    return out
  })
}

interface Bubble {
  phase: number
  freq: number
  amp: number
  decay: number
  chirp: number
}

/** Short waves breaking on a beach: splash, foam fizzing up the sand, backwash. */
export const shoreline: Generator = (sr, total) => {
  const { env, waves } = waveTrain(sr, total, 6, 9, 0.08)
  const splash = new Float32Array(total)
  const wash = new Float32Array(total)
  for (const w of waves) {
    // Splash: fast attack at the crest, ~0.35 s decay.
    const pre = Math.floor(sr * 0.04)
    for (let k = -pre; k < sr * 2.5; k++) {
      const i = w.crest + k
      if (i < 0 || i >= total) continue
      const t = k / sr
      splash[i] += w.peak * (t < 0 ? 1 + t / 0.04 : Math.exp(-t / 0.35))
    }
    // Wash: foam rushes up the sand and slowly fizzes away.
    const dur = w.start + w.len - w.crest + Math.floor(sr * 1.2)
    for (let k = 0; k < dur && w.crest + k < total; k++) {
      const t = k / dur
      wash[w.crest + k] += w.peak * (1 - Math.exp(-k / (0.25 * sr))) * Math.pow(1 - t, 2)
    }
  }

  return perChannel(() => {
    const swell = surf(total, env, 1.2, 0.8)
    const out = new Float32Array(total)
    const bubbles: Bubble[] = []
    let sLp = 0
    let sHp = 0
    let fHp = 0
    for (let i = 0; i < total; i++) {
      // Splash: broadband noise burst, top end softened.
      const n = white()
      sHp += 0.1 * (n - sHp)
      sLp += 0.6 * (n - sHp - sLp)
      const splashSig = sLp * splash[i] * 0.9

      // Foam hiss.
      const m = white()
      fHp += 0.35 * (m - fHp)
      const foam = (m - fHp) * wash[i] * 0.35

      // Fizz: tiny bubbles popping, each a short rising blip.
      if (bubbles.length < 40 && Math.random() < (wash[i] * 900) / sr) {
        bubbles.push({
          phase: 0,
          freq: 1400 + Math.pow(Math.random(), 2) * 4200,
          amp: Math.random() * 0.25 * wash[i],
          decay: Math.exp(-1 / (sr * (0.003 + Math.random() * 0.01))),
          chirp: 1 + 1.5 / sr,
        })
      }
      let fizz = 0
      for (let b = bubbles.length - 1; b >= 0; b--) {
        const bub = bubbles[b]
        bub.phase += (2 * Math.PI * bub.freq) / sr
        bub.freq *= bub.chirp
        bub.amp *= bub.decay
        fizz += Math.sin(bub.phase) * bub.amp
        if (bub.amp < 1e-3) {
          bubbles[b] = bubbles[bubbles.length - 1]
          bubbles.pop()
        }
      }

      out[i] = swell[i] * 0.8 + splashSig + foam + fizz
    }
    return out
  })
}

/** Cozy fire: low roar with a gentle flicker, crackles and the odd pop. */
export const fireplace: Generator = (sr, total) => {
  const flicker = onePoleLowpass(wander(sr, total, 2), sr, 3)
  return perChannel(() => {
    const roar = onePoleLowpass(brownChannel(total), sr, 420)
    const hiss = onePoleHighpass(pinkChannel(total), sr, 3000)
    const out = new Float32Array(total)
    let burst = 0
    const burstDecay = Math.exp(-1 / (sr * 0.3))
    let crack = 0
    let crackDecay = 0
    let pop = 0
    let popDecay = 0
    let hp = 0
    let popLp = 0
    for (let i = 0; i < total; i++) {
      // Crackles come in little clusters.
      if (Math.random() < 0.9 / sr) burst = 1
      burst *= burstDecay
      if (Math.random() < (2 + 45 * burst) / sr) {
        crack = Math.pow(Math.random(), 1.5) * 0.9
        crackDecay = Math.exp(-1 / (sr * (0.0003 + Math.random() * 0.0012)))
      }
      crack *= crackDecay
      const c = white() * crack
      hp += 0.5 * (c - hp)

      // Occasional soft, woody pop.
      if (Math.random() < 0.12 / sr) {
        pop = 0.5 + Math.random() * 0.4
        popDecay = Math.exp(-1 / (sr * 0.004))
      }
      pop *= popDecay
      popLp += 0.2 * (white() * pop - popLp)

      out[i] = roar[i] * (0.65 + 0.5 * flicker[i]) + hiss[i] * 0.03 + (c - hp) * 0.7 + popLp * 1.2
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
