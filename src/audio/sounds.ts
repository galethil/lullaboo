import {
  AudioLines,
  AudioWaveform,
  Baby,
  Droplets,
  CloudRain,
  Fan,
  Fish,
  Flame,
  HeartPulse,
  Mountain,
  MoonStar,
  Shell,
  TreePalm,
  Waves,
  Wind,
  type LucideIcon,
} from 'lucide-react'
import * as gen from './generators'
import { SONGS } from './songs'

export type SoundId =
  | 'white'
  | 'pink'
  | 'brown'
  | 'rain'
  | 'ocean'
  | 'murmur'
  | 'shore'
  | 'wind'
  | 'fan'
  | 'heartbeat'
  | 'shush'
  | 'fire'
  | 'whale'
  | 'stream'
  | 'night'
  // Lullabies (see songs.ts)
  | 'brother-jacob'
  | 'twinkle'
  | 'brahms'
  | 'moonlight'
  | 'silent-night'
  | 'greensleeves'
  | 'little-lamb'
  | 'row-boat'
  | 'amazing-grace'

/** Live settings of one layer of a sound. */
export interface LayerMix {
  /** Linear gain, default 1. */
  gain?: number
  /** Playback rate (pitch and speed together), default 1. */
  rate?: number
  /** Lowpass cutoff in Hz, default fully open. */
  cutoff?: number
}

/** Everything the sound controls can change while a sound plays. */
export interface Mix {
  layers?: Record<string, LayerMix>
  /** Lowpass on the whole sound in Hz, default fully open. */
  cutoff?: number
  /** Tone tilt in dB: negative = warmer/darker, positive = brighter. Default 0. */
  tilt?: number
  /** Slow rise and fall of the level: depth 0..1, rate in Hz. */
  swell?: { depth: number; rate: number }
}

export interface ControlDef {
  label: string
  /** Words at the left and right end of the slider. */
  low: string
  high: string
  /** Default slider position, 0..1. */
  initial: number
}

export type TweakValues = [number, number]

export interface SoundDef {
  id: SoundId
  /** Sounds and lullabies live in separate tabs. Default 'sound'. */
  kind?: 'sound' | 'song'
  name: string
  hint: string
  icon: LucideIcon
  /** Two-stop pastel gradient used for the tile, glow and background tint. */
  colors: [string, string]
  generator: gen.Generator
  /** Loop length in samples for a given sample rate. */
  loopSamples: (sr: number) => number
  /** How the loop is made seamless (default 'crossfade', music uses 'wrap'). */
  loop?: gen.LoopMode
  /** Render at this sample rate instead of the device's. */
  renderRate?: number
  /** Loudness target (RMS) instead of the default. */
  level?: number
  /** One short sentence explaining what the two sliders do. */
  about: string
  controls: [ControlDef, ControlDef]
  /** Map the two slider positions (0..1) to live audio settings. */
  mix: (a: number, b: number) => Mix
}

const lerp = (from: number, to: number, t: number) => from + (to - from) * t
/** Exponential interpolation, for frequencies and rates. */
const expLerp = (from: number, to: number, t: number) => from * Math.pow(to / from, t)
/** Rate around 1 at t = 0.5, spanning `octaves` in total. */
const rateAround = (t: number, octaves: number) => Math.pow(2, (t - 0.5) * octaves)
const ctl = (label: string, low: string, high: string, initial: number): ControlDef => ({
  label,
  low,
  high,
  initial,
})

const seconds = (s: number) => (sr: number) => Math.round(sr * s)
const wholeCycles = (period: (sr: number) => number, approxSeconds: number) => (sr: number) => {
  const p = period(sr)
  return p * Math.max(1, Math.round((sr * approxSeconds) / p))
}

// Grid order (3 per row): noises · oceans · weather & home · comfort · nature
const AMBIENT: SoundDef[] = [
  {
    id: 'white',
    name: 'White',
    hint: 'Classic static',
    icon: AudioLines,
    colors: ['#c7d2fe', '#a5f3fc'],
    generator: gen.whiteNoise,
    loopSamples: seconds(12),
    about: 'Soften the hiss, and let it rise and fall like slow, calm breathing.',
    controls: [ctl('Brightness', 'Soft', 'Crisp', 1), ctl('Breathing', 'Steady', 'Deep breaths', 0)],
    mix: (a, b) => ({ cutoff: expLerp(1500, 20000, a), swell: { depth: 0.55 * b, rate: 0.11 } }),
  },
  {
    id: 'pink',
    name: 'Pink',
    hint: 'Soft & balanced',
    icon: AudioWaveform,
    colors: ['#fbcfe8', '#f9a8d4'],
    generator: gen.pinkNoise,
    loopSamples: seconds(12),
    about: 'Tilt the tone warmer or airier, and add a slow, gentle sway.',
    controls: [ctl('Tone', 'Warm', 'Airy', 0.5), ctl('Sway', 'Steady', 'Swaying', 0)],
    mix: (a, b) => ({ tilt: lerp(-9, 9, a), swell: { depth: 0.6 * b, rate: 0.07 } }),
  },
  {
    id: 'brown',
    name: 'Brown',
    hint: 'Deep & warm',
    icon: Mountain,
    colors: ['#fde68a', '#fdba74'],
    generator: gen.brownNoise,
    loopSamples: seconds(12),
    about: 'Make the rumble deeper and darker, and add a long, rolling swell.',
    controls: [ctl('Depth', 'Deep', 'Full', 1), ctl('Swell', 'Steady', 'Rolling', 0)],
    mix: (a, b) => ({ cutoff: expLerp(120, 8000, a), swell: { depth: 0.6 * b, rate: 0.05 } }),
  },
  {
    id: 'ocean',
    name: 'Ocean',
    hint: 'Rolling waves',
    icon: Waves,
    colors: ['#a5f3fc', '#5eead4'],
    generator: gen.ocean,
    loopSamples: seconds(48),
    about: 'Make the waves calmer or livelier, and hear them from far away or up close.',
    controls: [ctl('Pace', 'Calm', 'Lively', 0.5), ctl('Distance', 'Far', 'Close', 1)],
    mix: (a, b) => ({ layers: { main: { rate: rateAround(a, 0.8) } }, cutoff: expLerp(450, 20000, b) }),
  },
  {
    id: 'murmur',
    name: 'Murmur',
    hint: 'Waves & rustle',
    icon: Shell,
    colors: ['#c4b5fd', '#7dd3fc'],
    generator: gen.oceanMurmur,
    loopSamples: seconds(44),
    about: 'The waves stay steady. Set how much soft murmur flows underneath, and pick deep, low waves or brighter, higher ones.',
    controls: [ctl('Murmur', 'Off', 'Full', 0.5), ctl('Waves', 'Deep', 'Bright', 0.5)],
    mix: (a, b) => ({
      layers: {
        murmur: { gain: 2 * a },
        waves: { rate: rateAround(b, 0.7), cutoff: b < 0.5 ? expLerp(900, 20000, b * 2) : 20000 },
      },
    }),
  },
  {
    id: 'shore',
    name: 'Shore',
    hint: 'Splashes on sand',
    icon: TreePalm,
    colors: ['#fef3c7', '#67e8f9'],
    generator: gen.shoreline,
    loopSamples: seconds(32),
    about: 'The waves keep rolling in. Choose how hard they splash, and how much foam fizzes on the sand.',
    controls: [ctl('Splash', 'Gentle', 'Splashy', 0.5), ctl('Fizz', 'Off', 'Bubbly', 0.5)],
    mix: (a, b) => ({ layers: { splash: { gain: lerp(0.15, 1.85, a) }, fizz: { gain: 2 * b } } }),
  },
  {
    id: 'rain',
    name: 'Rain',
    hint: 'Gentle shower',
    icon: CloudRain,
    colors: ['#bae6fd', '#93c5fd'],
    generator: gen.rain,
    loopSamples: seconds(20),
    about: 'Make the droplets softer or more pattering, and hear the rain outside or from indoors.',
    controls: [ctl('Droplets', 'Soft', 'Pattering', 0.5), ctl('Where', 'Outside', 'Indoors', 0)],
    mix: (a, b) => ({ layers: { drops: { gain: Math.pow(4, 2 * a - 1) } }, cutoff: expLerp(20000, 700, b) }),
  },
  {
    id: 'wind',
    name: 'Wind',
    hint: 'Breezy night',
    icon: Wind,
    colors: ['#bbf7d0', '#99f6e4'],
    generator: gen.wind,
    loopSamples: seconds(40),
    about: 'Add stronger gusts, and move the wind from a low rumble to a higher whistle.',
    controls: [ctl('Gusts', 'Steady', 'Gusty', 0), ctl('Pitch', 'Low', 'High', 0.5)],
    mix: (a, b) => ({ swell: { depth: 0.7 * a, rate: 0.13 }, layers: { main: { rate: rateAround(b, 1.2) } } }),
  },
  {
    id: 'fan',
    name: 'Fan',
    hint: 'Steady hum',
    icon: Fan,
    colors: ['#ddd6fe', '#a5b4fc'],
    generator: gen.fan,
    loopSamples: seconds(15),
    about: 'Turn the fan speed down or up, and choose how much motor hum you hear.',
    controls: [ctl('Speed', 'Low', 'High', 0.5), ctl('Motor hum', 'Off', 'Strong', 0.25)],
    mix: (a, b) => {
      const rate = rateAround(a, 0.6)
      return { layers: { air: { rate }, hum: { rate, gain: 16 * b * b } } }
    },
  },
  {
    id: 'heartbeat',
    name: 'Heartbeat',
    hint: 'Like in the womb',
    icon: HeartPulse,
    colors: ['#fecdd3', '#fda4af'],
    generator: gen.heartbeat,
    loopSamples: wholeCycles(gen.heartbeatPeriod, 20),
    about: 'Set the heartbeat pace, and how much of the soft womb whoosh surrounds it.',
    controls: [ctl('Tempo', 'Slow', 'Fast', 0.5), ctl('Whoosh', 'Off', 'Full', 0.5)],
    mix: (a, b) => {
      // Both layers share the rate so the whoosh keeps pulsing with the beat.
      const rate = rateAround(a, 0.55)
      return { layers: { beat: { rate }, whoosh: { rate, gain: 2 * b } } }
    },
  },
  {
    id: 'shush',
    name: 'Shush',
    hint: 'Shhh… shhh…',
    icon: Baby,
    colors: ['#f5d0fe', '#d8b4fe'],
    generator: gen.shush,
    loopSamples: wholeCycles(gen.shushPeriod, 18),
    about: 'Slow the shushing down or speed it up, and make it softer or crisper.',
    controls: [ctl('Pace', 'Slow', 'Quick', 0.5), ctl('Tone', 'Soft', 'Crisp', 0.5)],
    mix: (a, b) => ({ layers: { main: { rate: rateAround(a, 0.6) } }, tilt: lerp(-8, 8, b) }),
  },
  {
    id: 'fire',
    name: 'Fireplace',
    hint: 'Cozy crackle',
    icon: Flame,
    colors: ['#fecaca', '#fb923c'],
    generator: gen.fireplace,
    loopSamples: seconds(30),
    about: 'Choose a quiet bed of embers or a roaring fire, and how much it crackles and pops.',
    controls: [ctl('Flames', 'Embers', 'Roaring', 0.5), ctl('Crackle', 'Off', 'Lively', 0.5)],
    mix: (a, b) => ({ layers: { roar: { gain: lerp(0.25, 1.75, a) }, crackle: { gain: 2 * b } } }),
  },
  {
    id: 'whale',
    name: 'Whales',
    hint: 'Deep sea song',
    icon: Fish,
    colors: ['#93c5fd', '#818cf8'],
    generator: gen.whaleSong,
    loopSamples: seconds(60),
    loop: 'wrap', // the song's reverb tails carry over the loop point
    renderRate: 22050, // all low sounds; halves the synthesis work
    level: 0.12, // the calls come and go; a lower average keeps their peaks clean
    about: 'Humpback whales calling through the deep, calm sea. Hear them far away or close by, with deeper or higher voices.',
    controls: [ctl('Song', 'Far away', 'Close', 0.5), ctl('Voice', 'Deep', 'High', 0.5)],
    mix: (a, b) => ({
      layers: { song: { gain: lerp(0.2, 1.8, a), cutoff: expLerp(500, 20000, a), rate: rateAround(b, 1) } },
    }),
  },
  {
    id: 'stream',
    name: 'Stream',
    hint: 'Babbling brook',
    icon: Droplets,
    colors: ['#a7f3d0', '#7dd3fc'],
    generator: gen.stream,
    loopSamples: seconds(30),
    renderRate: 32000, // thousands of bubbles to synthesise; plenty of bandwidth for water
    about: 'Water running over the stones. Set how strongly it flows, and how much it bubbles and babbles.',
    controls: [ctl('Flow', 'Trickle', 'Rushing', 0.5), ctl('Babble', 'Calm', 'Bubbly', 0.5)],
    mix: (a, b) => ({
      layers: { flow: { gain: lerp(0.2, 1.8, a), cutoff: expLerp(1200, 20000, a) }, babble: { gain: 2 * b } },
    }),
  },
  {
    id: 'night',
    name: 'Night',
    hint: 'Crickets & breeze',
    icon: MoonStar,
    colors: ['#d9f99d', '#a5b4fc'],
    generator: gen.summerNight,
    loopSamples: seconds(40),
    about: 'A warm summer night. Choose a few crickets or a whole chorus, and how much breeze moves through the trees.',
    controls: [ctl('Crickets', 'A few', 'Chorus', 0.5), ctl('Breeze', 'Still', 'Breezy', 0.5)],
    mix: (a, b) => ({ layers: { chorus: { gain: 2 * a }, air: { gain: lerp(0.15, 1.85, b) } } }),
  },
]

/** Everything playable: ambient sounds, then lullabies. */
export const SOUNDS: SoundDef[] = [...AMBIENT, ...SONGS]

export type Tab = 'sound' | 'song'
export const kindOf = (def: SoundDef): Tab => def.kind ?? 'sound'

export const SOUNDS_BY_ID = Object.fromEntries(SOUNDS.map((s) => [s.id, s])) as Record<
  SoundId,
  SoundDef
>

export const defaultTweaks = (id: SoundId): TweakValues => {
  const [a, b] = SOUNDS_BY_ID[id].controls
  return [a.initial, b.initial]
}
