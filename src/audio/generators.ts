/**
 * Procedural sound generators.
 *
 * Every sound is synthesised on the device into a seamless looping
 * AudioBuffer, so the app needs no audio files, no network and no backend.
 *
 * A generator receives the sample rate, the number of samples to produce
 * (loop length + crossfade tail) and the loop length. It returns one or more
 * named layers (e.g. "waves" and "murmur"), each with one Float32Array per
 * channel (one channel = mono, played in the centre). Layers are played as
 * separate, synchronised loops so the sound controls can change their
 * balance, pitch and tone while playing. `renderLayers` then makes each
 * layer loop seamlessly (see LoopMode).
 */

export type Channels = Float32Array[]
export type Layers = Record<string, Channels>
export type Generator = (sr: number, total: number, loopLen: number) => Layers

const CHANNELS = 2
const CROSSFADE_SECONDS = 1.5
/** Music: how long notes may ring past the loop end before wrapping to its start. */
const WRAP_TAIL_SECONDS = 4
const TARGET_RMS = 0.16

export const white = () => Math.random() * 2 - 1

/** Smoothly wandering random value in [0, 1] (for gusts, swells, etc.). */
export function wander(sr: number, total: number, ratePerSecond: number): Float32Array {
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

export function pinkChannel(total: number): Float32Array {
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

export function onePoleLowpass(data: Float32Array, sr: number, cutoff: number): Float32Array {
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

const perChannel = (fn: (ch: number) => Float32Array): Channels =>
  Array.from({ length: CHANNELS }, (_, ch) => fn(ch))

/** Like perChannel, for generators that produce several layers in one pass. */
function perChannelLayers<K extends string>(fn: (ch: number) => Record<K, Float32Array>) {
  const out = {} as Record<K, Channels>
  for (let ch = 0; ch < CHANNELS; ch++) {
    const layers = fn(ch)
    for (const key of Object.keys(layers) as K[]) (out[key] ??= []).push(layers[key])
  }
  return out
}

const single = (channels: Channels): Layers => ({ main: channels })

// ---------------------------------------------------------------------------
// Sounds
// ---------------------------------------------------------------------------

export const whiteNoise: Generator = (_sr, total) =>
  single(perChannel(() => Float32Array.from({ length: total }, white)))

export const pinkNoise: Generator = (_sr, total) => single(perChannel(() => pinkChannel(total)))

export const brownNoise: Generator = (_sr, total) => single(perChannel(() => brownChannel(total)))

/** Layers: `base` (soft hiss + low rumble) and `drops` (individual droplets). */
export const rain: Generator = (sr, total) =>
  perChannelLayers(() => {
    const hiss = onePoleHighpass(pinkChannel(total), sr, 600)
    const rumble = onePoleLowpass(brownChannel(total), sr, 250)
    const base = new Float32Array(total)
    const drops = new Float32Array(total)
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
      base[i] = hiss[i] * 0.55 + rumble[i] * 1.2
      drops[i] = (drop - hpState) * 0.9
    }
    return { base, drops }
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
  return single(perChannel(() => surf(total, env)))
}

/**
 * Deep, slow waves over a soft murmuring bed and pebbles rustling in the backwash.
 * Layers: `waves` (surf + rustle, which follows the waves) and `murmur`.
 */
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

  return perChannelLayers(() => {
    const waveLayer = surf(total, env, 1.6, 1.0)
    const bed = pinkChannel(total)
    const murmur = new Float32Array(total)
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
      murmur[i] = band * (0.45 + 0.55 * murmurLevel[i]) * 0.9

      // Rustle: dense tiny grains, like sand and pebbles rolling.
      if (Math.random() < (rustleEnv[i] * 1400) / sr) {
        grain = Math.pow(Math.random(), 2) * 0.9
        grainDecay = Math.exp(-1 / (sr * (0.0004 + Math.random() * 0.0016)))
      }
      grain *= grainDecay
      const g = white() * grain
      hp += 0.3 * (g - hp)
      lp += 0.55 * (g - hp - lp)

      waveLayer[i] += lp * 0.8
    }
    return { waves: waveLayer, murmur }
  })
}

interface Bubble {
  phase: number
  freq: number
  amp: number
  decay: number
  chirp: number
}

/**
 * Short waves breaking on a beach: splash, foam fizzing up the sand, backwash.
 * Layers: `swell` (the waves), `splash` (splash + foam hiss) and `fizz` (bubbles).
 */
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

  return perChannelLayers(() => {
    const swell = surf(total, env, 1.2, 0.8)
    const splashOut = new Float32Array(total)
    const fizzOut = new Float32Array(total)
    const bubbles: Bubble[] = []
    let sLp = 0
    let sHp = 0
    let fHp = 0
    for (let i = 0; i < total; i++) {
      swell[i] *= 0.8

      // Splash: broadband noise burst, top end softened.
      const n = white()
      sHp += 0.1 * (n - sHp)
      sLp += 0.6 * (n - sHp - sLp)
      const splashSig = sLp * splash[i] * 0.9

      // Foam hiss.
      const m = white()
      fHp += 0.35 * (m - fHp)
      const foam = (m - fHp) * wash[i] * 0.35
      splashOut[i] = splashSig + foam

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
      fizzOut[i] = fizz
    }
    return { swell, splash: splashOut, fizz: fizzOut }
  })
}

/**
 * Cozy fire: low roar with a gentle flicker, crackles and the odd pop.
 * Layers: `roar` (the flames) and `crackle` (crackles, pops and a little hiss).
 */
export const fireplace: Generator = (sr, total) => {
  const flicker = onePoleLowpass(wander(sr, total, 2), sr, 3)
  return perChannelLayers(() => {
    const roar = onePoleLowpass(brownChannel(total), sr, 420)
    const hiss = onePoleHighpass(pinkChannel(total), sr, 3000)
    const crackle = new Float32Array(total)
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

      roar[i] *= 0.65 + 0.5 * flicker[i]
      crackle[i] = hiss[i] * 0.03 + (c - hp) * 0.7 + popLp * 1.2
    }
    return { roar, crackle }
  })
}

export const wind: Generator = (sr, total) => {
  const centre = wander(sr, total, 0.25)
  const gust = onePoleLowpass(wander(sr, total, 0.4), sr, 0.5)
  return single(
    perChannel(() => {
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
    }),
  )
}

/** Layers: `air` (the moving air with blade flutter) and `hum` (motor hum). */
export const fan: Generator = (sr, total) =>
  perChannelLayers(() => {
    const body = onePoleLowpass(brownChannel(total), sr, 900)
    const air = onePoleLowpass(pinkChannel(total), sr, 1800)
    const airOut = new Float32Array(total)
    const hum = new Float32Array(total)
    const bladeHz = 14
    const humHz = 98
    const w = 2 * Math.PI * humHz
    for (let i = 0; i < total; i++) {
      const t = i / sr
      const blade = 1 + 0.06 * Math.sin(2 * Math.PI * bladeHz * t)
      airOut[i] = (body[i] * 1.4 + air[i] * 0.25) * blade
      // A few harmonics so the hum is audible on small phone speakers too.
      hum[i] =
        (Math.sin(w * t) + 0.5 * Math.sin(2 * w * t) + 0.3 * Math.sin(3 * w * t) + 0.15 * Math.sin(4 * w * t)) *
        0.018
    }
    return { air: airOut, hum }
  })

/** Womb-like heartbeat at ~66 bpm. Loop length is a whole number of beats. */
export const heartbeatPeriod = (sr: number) => Math.round((sr * 60) / 66)

/** Layers: `beat` (the heartbeat) and `whoosh` (womb whoosh, pulsing with the beat). */
export const heartbeat: Generator = (sr, total) => {
  const period = heartbeatPeriod(sr)
  const thump = (t: number, freq: number, amp: number) => {
    if (t < 0 || t > 0.25) return 0
    const env = (1 - Math.exp(-t / 0.006)) * Math.exp(-t / 0.07)
    const f = freq * (1 - t * 1.2)
    return Math.sin(2 * Math.PI * f * t) * env * amp
  }
  return perChannelLayers(() => {
    const whooshSrc = onePoleLowpass(brownChannel(total), sr, 350)
    const beat = new Float32Array(total)
    const whoosh = new Float32Array(total)
    for (let i = 0; i < total; i++) {
      const t = (i % period) / sr
      const b = thump(t, 55, 1) + thump(t - 0.3, 48, 0.7)
      beat[i] = b * 0.5
      whoosh[i] = whooshSrc[i] * 1.1 * (1 + b * 0.6)
    }
    return { beat, whoosh }
  })
}

/** Rhythmic "shhh… shhh…" Loop length is a whole number of shushes. */
export const shushPeriod = (sr: number) => Math.round(sr * 1.8)

export const shush: Generator = (sr, total) => {
  const period = shushPeriod(sr)
  return single(
    perChannel(() => {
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
    }),
  )
}

/** Feedback echoes with a darkening loop, like sound travelling far under water. Returns only the echoes. */
export function echoes(src: Float32Array, sr: number, delaysSeconds: number[], feedback = 0.55) {
  const wet = new Float32Array(src.length)
  for (const d of delaysSeconds) {
    const D = Math.floor(d * sr)
    const y = new Float32Array(src.length)
    let lp = 0
    for (let i = 0; i < src.length; i++) {
      lp += 0.15 * ((i >= D ? y[i - D] : 0) - lp)
      y[i] = src[i] + feedback * lp
      wet[i] += (y[i] - src[i]) / delaysSeconds.length
    }
  }
  return wet
}

/**
 * Whale song: long, gliding moans and rising "whoops" over a deep sea hush.
 * Layers: `sea` (underwater bed) and `song` (the calls, with echoes).
 */
export const whaleSong: Generator = (sr, total) => {
  const call = new Float32Array(total)
  let t = Math.floor(sr * (0.5 + Math.random() * 2))
  while (t < total) {
    const dur = 2.2 + Math.random() * 3.8
    const n = Math.floor(dur * sr)
    const whoop = Math.random() < 0.35
    const f0 = whoop ? 150 + Math.random() * 110 : 220 + Math.random() * 240
    const f1 = whoop ? f0 * (1.8 + Math.random() * 0.8) : f0 * (0.45 + Math.random() * 0.35)
    const arch = (Math.random() - 0.3) * 0.35
    const amp = 0.5 + Math.random() * 0.5
    const vibRate = 3 + Math.random() * 4
    const vibDepth = 0.004 + Math.random() * 0.01
    let phase = 0
    for (let k = 0; k < n && t + k < total; k++) {
      const u = k / n
      const glide = whoop ? Math.pow(u, 0.6) : u * u * (3 - 2 * u)
      const f =
        (f0 + (f1 - f0) * glide) *
        (1 + arch * Math.sin(Math.PI * u)) *
        (1 + vibDepth * Math.sin((2 * Math.PI * vibRate * k) / sr))
      phase += (2 * Math.PI * f) / sr
      const env = Math.pow(Math.sin(Math.PI * u), 1.5)
      call[t + k] +=
        (Math.sin(phase) + 0.45 * Math.sin(2 * phase) + 0.2 * Math.sin(3 * phase) + 0.08 * Math.sin(4 * phase)) *
        env *
        amp
    }
    t += n + Math.floor(sr * (1.5 + Math.random() * 6))
  }
  const dry = onePoleLowpass(call, sr, 1500)
  const swell = onePoleLowpass(wander(sr, total, 0.1), sr, 0.2)

  return perChannelLayers((ch) => {
    const wet = echoes(dry, sr, ch === 0 ? [0.37, 0.71] : [0.43, 0.83])
    const song = new Float32Array(total)
    const deep = onePoleLowpass(brownChannel(total), sr, 250)
    const hush = onePoleLowpass(pinkChannel(total), sr, 900)
    const sea = new Float32Array(total)
    for (let i = 0; i < total; i++) {
      song[i] = (dry[i] * 0.7 + wet[i] * 0.9) * 0.18
      sea[i] = deep[i] * (0.6 + 0.4 * swell[i]) + hush[i] * 0.015
    }
    return { sea, song }
  })
}

/**
 * Babbling brook: water rushing over stones, full of little bubbles.
 * Layers: `flow` (the rushing water) and `babble` (bubbles and burbles).
 */
export const stream: Generator = (sr, total) => {
  const activity = onePoleLowpass(wander(sr, total, 1.5), sr, 2)
  return perChannelLayers(() => {
    const src = pinkChannel(total)
    const rumble = onePoleLowpass(brownChannel(total), sr, 300)
    const jitter = wander(sr, total, 25)
    const flow = new Float32Array(total)
    const babble = new Float32Array(total)
    const bubbles: Bubble[] = []
    let low = 0
    let band = 0
    for (let i = 0; i < total; i++) {
      // Flow: pink noise through a band-pass whose centre jitters quickly.
      const f = 2 * Math.sin((Math.PI * (500 + jitter[i] * 1400)) / sr)
      low += f * band
      const high = src[i] - low - 0.5 * band
      band += f * high
      flow[i] = band * 0.5 + rumble[i] * 0.8

      // Babble: small bubbles, each a short sine whose pitch rises as it pops.
      if (bubbles.length < 40 && Math.random() < (40 + 140 * activity[i]) / sr) {
        const r = Math.random()
        bubbles.push({
          phase: 0,
          freq: 300 + Math.pow(Math.random(), 2) * 1500,
          amp: (0.3 + 0.7 * Math.random()) * 0.5,
          decay: Math.exp(-1 / (sr * (0.008 + r * 0.03))),
          chirp: 1 + (3 + Math.random() * 9) / sr,
        })
      }
      let b = 0
      for (let k = bubbles.length - 1; k >= 0; k--) {
        const bub = bubbles[k]
        bub.phase += (2 * Math.PI * bub.freq) / sr
        bub.freq *= bub.chirp
        bub.amp *= bub.decay
        b += Math.sin(bub.phase) * bub.amp
        if (bub.amp < 3e-3) {
          bubbles[k] = bubbles[bubbles.length - 1]
          bubbles.pop()
        }
      }
      babble[i] = b
    }
    return { flow, babble }
  })
}

interface Cricket {
  freq: number
  pulseHz: number
  pulses: number
  periodSeconds: number
  amp: number
  /** -1 (left) .. 1 (right). */
  pan: number
}

/** One cricket: chirps of a few short pulses, with the odd rest. Mono. */
function cricketTrack(sr: number, total: number, c: Cricket) {
  const out = new Float32Array(total)
  const pulseStep = Math.floor(sr / c.pulseHz)
  const pulseLen = Math.floor(pulseStep * 0.6)
  const rests = wander(sr, total, 0.08)
  const w = (2 * Math.PI * c.freq) / sr
  let t = Math.floor(Math.random() * c.periodSeconds * sr)
  while (t < total) {
    const level = c.amp * Math.min(1, Math.max(0, (rests[t] - 0.25) / 0.2))
    if (level > 0) {
      for (let p = 0; p < c.pulses; p++) {
        const start = t + p * pulseStep
        for (let k = 0; k < pulseLen && start + k < total; k++) {
          const env = Math.pow(Math.sin((Math.PI * k) / pulseLen), 2)
          out[start + k] += Math.sin(w * (start + k)) * env * level
        }
      }
    }
    t += Math.floor(c.periodSeconds * sr * (0.92 + Math.random() * 0.16))
  }
  return out
}

/**
 * Summer night: a few crickets close by, a chorus further away, a soft breeze.
 * Layers: `air` (breeze), `near` (close crickets) and `chorus` (distant crickets).
 */
export const summerNight: Generator = (sr, total) => {
  const make = (count: number, amp: number): [Float32Array, number][] =>
    Array.from({ length: count }, () => {
      const c: Cricket = {
        freq: 3600 + Math.random() * 1200,
        pulseHz: 24 + Math.random() * 12,
        pulses: 3 + Math.floor(Math.random() * 3),
        periodSeconds: 0.45 + Math.random() * 0.65,
        amp: amp * (0.6 + Math.random() * 0.4),
        pan: Math.random() * 2 - 1,
      }
      return [cricketTrack(sr, total, c), c.pan]
    })
  const near = make(3, 1)
  const chorus = make(10, 0.4)
  const breeze = onePoleLowpass(wander(sr, total, 0.3), sr, 0.5)

  /** Sum crickets into one channel with equal-power panning. */
  const mix = (tracks: [Float32Array, number][], ch: number) => {
    const out = new Float32Array(total)
    for (const [track, pan] of tracks) {
      const g = ch === 0 ? Math.cos(((pan + 1) * Math.PI) / 4) : Math.sin(((pan + 1) * Math.PI) / 4)
      for (let i = 0; i < total; i++) out[i] += track[i] * g
    }
    return out
  }

  return perChannelLayers((ch) => {
    const leaves = onePoleLowpass(pinkChannel(total), sr, 700)
    const air = new Float32Array(total)
    for (let i = 0; i < total; i++) air[i] = leaves[i] * (0.3 + 0.7 * breeze[i]) * 0.5
    const nearCh = mix(near, ch)
    const chorusCh = onePoleLowpass(mix(chorus, ch), sr, 2500)
    for (let i = 0; i < total; i++) chorusCh[i] *= 1.2 // makes up for the distance lowpass
    return { air, near: nearCh, chorus: chorusCh }
  })
}

/**
 * Make a noise texture loop on its own inside a 'wrap' render: fold the part
 * after `loopLen` into the start with an equal-power crossfade, then silence
 * it so the wrap adds nothing more.
 */
export function foldTail(data: Float32Array, loopLen: number) {
  const fade = Math.min(data.length - loopLen, loopLen)
  for (let i = 0; i < fade; i++) {
    const x = (i / fade) * (Math.PI / 2)
    data[i] = data[i] * Math.sin(x) + data[loopLen + i] * Math.cos(x)
  }
  data.fill(0, loopLen)
  return data
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

/**
 * How a loop is made seamless:
 * - 'crossfade' (textures): the generator renders a little past the loop end
 *   and that tail is crossfaded into the start.
 * - 'wrap' (music): notes start inside the loop; whatever still rings past
 *   the end (note tails, echoes) is added back onto the start, exactly as it
 *   would sound when the loop repeats. Nothing is faded, so the first note of
 *   a song is never muted.
 */
export type LoopMode = 'crossfade' | 'wrap'

export interface RenderOptions {
  /**
   * Default gain of each layer. Loudness is normalised on the mix at these
   * gains, so every sound plays at a similar level with its controls at their
   * defaults. The same gain is applied to all layers so their balance is kept.
   */
  weights?: Record<string, number>
  mode?: LoopMode
  /** Render at this sample rate instead of the context's (saves memory and time). */
  sampleRate?: number
  targetRms?: number
}

/** Render a generator into one seamless looping AudioBuffer per layer. */
export function renderLayers(
  ctx: BaseAudioContext,
  generator: Generator,
  loopSamples: number,
  { weights = {}, mode = 'crossfade', sampleRate, targetRms = TARGET_RMS }: RenderOptions = {},
): Record<string, AudioBuffer> {
  const sr = sampleRate ?? ctx.sampleRate
  const tail = Math.floor(sr * (mode === 'wrap' ? WRAP_TAIL_SECONDS : CROSSFADE_SECONDS))
  const layers = generator(sr, loopSamples + tail, loopSamples)
  const names = Object.keys(layers)

  for (const name of names) {
    for (const data of layers[name]) {
      if (mode === 'wrap') {
        for (let i = 0; i < tail; i++) data[i % loopSamples] += data[loopSamples + i]
      } else {
        // Equal-power crossfade: fold the tail into the head.
        for (let i = 0; i < tail; i++) {
          const x = (i / tail) * (Math.PI / 2)
          data[i] = data[i] * Math.sin(x) + data[loopSamples + i] * Math.cos(x)
        }
      }
    }
  }

  // Loudness-normalise the default mix. Mono layers play in both channels.
  let sum = 0
  for (let ch = 0; ch < CHANNELS; ch++) {
    for (let i = 0; i < loopSamples; i++) {
      let x = 0
      for (const name of names) {
        const chans = layers[name]
        x += chans[Math.min(ch, chans.length - 1)][i] * (weights[name] ?? 1)
      }
      sum += x * x
    }
  }
  const rms = Math.sqrt(sum / (loopSamples * CHANNELS)) || 1
  const gain = targetRms / rms

  const buffers: Record<string, AudioBuffer> = {}
  for (const name of names) {
    const chans = layers[name]
    const buffer = ctx.createBuffer(chans.length, loopSamples, sr)
    chans.forEach((data, ch) => {
      const out = buffer.getChannelData(ch)
      for (let i = 0; i < loopSamples; i++) out[i] = Math.tanh(data[i] * gain) // soft clip
    })
    buffers[name] = buffer
  }
  return buffers
}
