import {
  AudioLines,
  AudioWaveform,
  Baby,
  CloudRain,
  Fan,
  Flame,
  HeartPulse,
  Mountain,
  Shell,
  TreePalm,
  Waves,
  Wind,
  type LucideIcon,
} from 'lucide-react'
import * as gen from './generators'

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

export interface SoundDef {
  id: SoundId
  name: string
  hint: string
  icon: LucideIcon
  /** Two-stop pastel gradient used for the tile, glow and background tint. */
  colors: [string, string]
  generator: gen.Generator
  /** Loop length in samples for a given sample rate. */
  loopSamples: (sr: number) => number
}

const seconds = (s: number) => (sr: number) => Math.round(sr * s)
const wholeCycles = (period: (sr: number) => number, approxSeconds: number) => (sr: number) => {
  const p = period(sr)
  return p * Math.max(1, Math.round((sr * approxSeconds) / p))
}

// Grid order (3 per row): noises · oceans · weather & home · comfort
export const SOUNDS: SoundDef[] = [
  {
    id: 'white',
    name: 'White',
    hint: 'Classic static',
    icon: AudioLines,
    colors: ['#c7d2fe', '#a5f3fc'],
    generator: gen.whiteNoise,
    loopSamples: seconds(12),
  },
  {
    id: 'pink',
    name: 'Pink',
    hint: 'Soft & balanced',
    icon: AudioWaveform,
    colors: ['#fbcfe8', '#f9a8d4'],
    generator: gen.pinkNoise,
    loopSamples: seconds(12),
  },
  {
    id: 'brown',
    name: 'Brown',
    hint: 'Deep & warm',
    icon: Mountain,
    colors: ['#fde68a', '#fdba74'],
    generator: gen.brownNoise,
    loopSamples: seconds(12),
  },
  {
    id: 'ocean',
    name: 'Ocean',
    hint: 'Rolling waves',
    icon: Waves,
    colors: ['#a5f3fc', '#5eead4'],
    generator: gen.ocean,
    loopSamples: seconds(48),
  },
  {
    id: 'murmur',
    name: 'Murmur',
    hint: 'Waves & rustle',
    icon: Shell,
    colors: ['#c4b5fd', '#7dd3fc'],
    generator: gen.oceanMurmur,
    loopSamples: seconds(44),
  },
  {
    id: 'shore',
    name: 'Shore',
    hint: 'Splashes on sand',
    icon: TreePalm,
    colors: ['#fef3c7', '#67e8f9'],
    generator: gen.shoreline,
    loopSamples: seconds(32),
  },
  {
    id: 'rain',
    name: 'Rain',
    hint: 'Gentle shower',
    icon: CloudRain,
    colors: ['#bae6fd', '#93c5fd'],
    generator: gen.rain,
    loopSamples: seconds(20),
  },
  {
    id: 'wind',
    name: 'Wind',
    hint: 'Breezy night',
    icon: Wind,
    colors: ['#bbf7d0', '#99f6e4'],
    generator: gen.wind,
    loopSamples: seconds(40),
  },
  {
    id: 'fan',
    name: 'Fan',
    hint: 'Steady hum',
    icon: Fan,
    colors: ['#ddd6fe', '#a5b4fc'],
    generator: gen.fan,
    loopSamples: seconds(15),
  },
  {
    id: 'heartbeat',
    name: 'Heartbeat',
    hint: 'Like in the womb',
    icon: HeartPulse,
    colors: ['#fecdd3', '#fda4af'],
    generator: gen.heartbeat,
    loopSamples: wholeCycles(gen.heartbeatPeriod, 20),
  },
  {
    id: 'shush',
    name: 'Shush',
    hint: 'Shhh… shhh…',
    icon: Baby,
    colors: ['#f5d0fe', '#d8b4fe'],
    generator: gen.shush,
    loopSamples: wholeCycles(gen.shushPeriod, 18),
  },
  {
    id: 'fire',
    name: 'Fireplace',
    hint: 'Cozy crackle',
    icon: Flame,
    colors: ['#fecaca', '#fb923c'],
    generator: gen.fireplace,
    loopSamples: seconds(30),
  },
]

export const SOUNDS_BY_ID = Object.fromEntries(SOUNDS.map((s) => [s.id, s])) as Record<
  SoundId,
  SoundDef
>
