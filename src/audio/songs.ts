import { Bell, Cloud, Crown, Flower2, Moon, Sailboat, Snowflake, Star, Sunrise, type LucideIcon } from 'lucide-react'
import * as m from './music'
import type { SoundDef, SoundId } from './sounds'

/**
 * Lullabies: traditional, public-domain melodies, synthesised on the device.
 * Melodies are written in plain text, see `parseMelody` in music.ts.
 */

/** Songs render at this rate: plenty for these instruments, and it keeps long loops light. */
const SONG_SAMPLE_RATE = 32000
const SONG_LEVEL = 0.1

interface SongDef {
  id: SoundId
  name: string
  hint: string
  icon: LucideIcon
  colors: [string, string]
  about: string
  spec: m.SongSpec
  a: [label: string, voice: m.Voice]
  b: [label: string, voice: m.Voice]
  extra: { label: string; low: string; high: string; part: m.Part; level: number }
}

const v = (instrument: m.Instrument, transpose = 0): m.Voice => ({ instrument, transpose })
const { repeat, shiftOctaves } = m

const JACOB = `C4 D4 E4 C4 | C4 D4 E4 C4 | E4 F4 G4-2 | E4 F4 G4-2 |
  G4-.5 A4-.5 G4-.5 F4-.5 E4 C4 | G4-.5 A4-.5 G4-.5 F4-.5 E4 C4 | C4 G3 C4-2 | C4 G3 C4-2`

// Short songs get a second verse, an octave lower.
const LAMB = `E4 D4 C4 D4 | E4 E4 E4-2 | D4 D4 D4-2 | E4 G4 G4-2 |
  E4 D4 C4 D4 | E4 E4 E4 E4 | D4 D4 E4 D4 | C4-4`
const LAMB_CHORDS = 'C-4 | C-4 | G-4 | C-4 | C-4 | C-4 | G-4 | C-4'

const BOAT = `C4-1.5 C4-1.5 | C4 D4-.5 E4-1.5 | E4 D4-.5 E4 F4-.5 | G4-3 |
  C5-.5 C5-.5 C5-.5 G4-.5 G4-.5 G4-.5 | E4-.5 E4-.5 E4-.5 C4-.5 C4-.5 C4-.5 | G4 F4-.5 E4 D4-.5 | C4-3`
const BOAT_CHORDS = 'C-3 | C-3 | C-3 | C-3 | C-3 | C-3 | G7-3 | C-3'

function song(d: SongDef): SoundDef {
  return {
    id: d.id,
    kind: 'song',
    name: d.name,
    hint: d.hint,
    icon: d.icon,
    colors: d.colors,
    about: d.about,
    generator: m.songGenerator(d.spec, d.a[1], d.b[1], d.extra.part, d.extra.level),
    loopSamples: m.songLoopSamples(d.spec),
    loop: 'wrap',
    renderRate: SONG_SAMPLE_RATE,
    level: SONG_LEVEL,
    controls: [
      { label: 'Instrument', low: d.a[0], high: d.b[0], initial: 0 },
      { label: d.extra.label, low: d.extra.low, high: d.extra.high, initial: 0.5 },
    ],
    // Equal-power blend between the two instruments keeps the melody's loudness steady.
    mix: (a, b) => ({
      layers: {
        a: { gain: Math.cos((a * Math.PI) / 2) },
        b: { gain: Math.sin((a * Math.PI) / 2) },
        extra: { gain: 2 * b },
      },
    }),
  }
}

export const SONGS: SoundDef[] = [
  song({
    id: 'brother-jacob',
    name: 'Brother Jacob',
    hint: 'Are you sleeping?',
    icon: Bell,
    colors: ['#fde68a', '#fca5a5'],
    about: 'Pick the instrument, and let other voices join in one by one to sing it as a round.',
    spec: {
      bpm: 84,
      // The lead sings the whole song four times (what one singer sings in a round), then breathes.
      melody: `${repeat(JACOB, 4)} | r-4`,
      chords: 'C-132',
    },
    a: ['Music box', v(m.musicBox, 12)],
    b: ['Flute', v(m.flute, 12)],
    extra: {
      label: 'Round',
      low: 'Solo',
      high: 'Full round',
      // Voices join every two bars and finish in turn: 1, 2, 3, 4 voices, then 3, 2, 1.
      part: m.round(JACOB, [
        { voice: v(m.harp), pan: -0.6, enter: 8, times: 3 },
        { voice: v(m.marimba, 12), pan: 0.6, enter: 16, times: 2 },
        { voice: v(m.piano), pan: 0, enter: 24, times: 1 },
      ]),
      level: 0.85,
    },
  }),
  song({
    id: 'twinkle',
    name: 'Twinkle',
    hint: 'Little star',
    icon: Star,
    colors: ['#fef08a', '#c4b5fd'],
    about: 'Pick the instrument, and scatter little twinkling stars around the melody.',
    spec: {
      bpm: 80,
      melody: `C4 C4 G4 G4 | A4 A4 G4-2 | F4 F4 E4 E4 | D4 D4 C4-2 |
        G4 G4 F4 F4 | E4 E4 D4-2 | G4 G4 F4 F4 | E4 E4 D4-2 |
        C4 C4 G4 G4 | A4 A4 G4-2 | F4 F4 E4 E4 | D4 D4 C4-2 | r-4`,
      chords: `C-4 | F-2 C-2 | F-2 C-2 | G-2 C-2 | C-2 G7-2 | C-2 G-2 | C-2 G7-2 | C-2 G-2 |
        C-4 | F-2 C-2 | F-2 C-2 | G-2 C-2 | C-4`,
    },
    a: ['Music box', v(m.musicBox, 12)],
    b: ['Piano', v(m.piano, 12)],
    extra: { label: 'Stars', low: 'None', high: 'Twinkly', part: m.sparkles, level: 0.35 },
  }),
  song({
    id: 'brahms',
    name: 'Brahms',
    hint: 'Classic lullaby',
    icon: Flower2,
    colors: ['#fbcfe8', '#c4b5fd'],
    about: "Brahms' Lullaby. Pick the instrument, and wrap it in soft strings.",
    spec: {
      bpm: 96,
      melody: `E4-.5 E4-.5 | G4-2 E4-.5 E4-.5 | G4-2 E4-.5 G4-.5 | C5 B4 A4-.5 A4-.5 | G4-2 D4-.5 E4-.5 |
        F4-2 D4-.5 E4-.5 | F4-2 D4-.5 F4-.5 | B4 A4 G4-.5 B4-.5 | C5-2 C4-.5 C4-.5 |
        C5-2 A4-.5 F4-.5 | G4-2 E4-.5 C4-.5 | F4 G4 A4 | G4-2 C4-.5 C4-.5 |
        C5-2 A4-.5 F4-.5 | G4-2 E4-.5 C4-.5 | F4 E4 D4 | C4-2 r-3`,
      chords: `C-1 | C-3 | C-3 | F-3 | C-3 | G7-3 | G7-3 | G7-3 | C-3 |
        F-3 | C-3 | F-3 | C-3 | F-3 | C-3 | G7-3 | C-2 C-3`,
    },
    a: ['Music box', v(m.musicBox, 12)],
    b: ['Harp', v(m.harp)],
    extra: { label: 'Strings', low: 'Off', high: 'Full', part: m.strings, level: 0.6 },
  }),
  song({
    id: 'moonlight',
    name: 'Moonlight',
    hint: 'Au clair de la lune',
    icon: Moon,
    colors: ['#e0e7ff', '#a5b4fc'],
    about: 'Au clair de la lune. Pick the instrument, and let the melody echo softly through the night.',
    spec: {
      bpm: 88,
      melody: `C4 C4 C4 D4 | E4-2 D4-2 | C4 E4 D4 D4 | C4-4 |
        C4 C4 C4 D4 | E4-2 D4-2 | C4 E4 D4 D4 | C4-4 |
        D4 D4 D4 D4 | A3-2 A3-2 | D4 C4 B3 A3 | G3-4 |
        C4 C4 C4 D4 | E4-2 D4-2 | C4 E4 D4 D4 | C4-4 | r-4`,
      chords: `C-4 | C-2 G-2 | C-2 G-2 | C-4 | C-4 | C-2 G-2 | C-2 G-2 | C-4 |
        G-4 | Dm-4 | D7-4 | G-4 | C-4 | C-2 G-2 | C-2 G-2 | C-4 | C-4`,
    },
    a: ['Harp', v(m.harp, 12)],
    b: ['Flute', v(m.flute, 12)],
    extra: { label: 'Echo', low: 'Dry', high: 'Dreamy', part: m.echo(v(m.musicBox, 12)), level: 0.55 },
  }),
  song({
    id: 'silent-night',
    name: 'Silent Night',
    hint: 'Sleep in peace',
    icon: Snowflake,
    colors: ['#bae6fd', '#e0e7ff'],
    about: 'Pick the instrument, and add a soft choir humming the harmony.',
    spec: {
      bpm: 100,
      melody: `G4-1.5 A4-.5 G4 | E4-3 | G4-1.5 A4-.5 G4 | E4-3 | D5-2 D5 | B4-3 | C5-2 C5 | G4-3 |
        A4-2 A4 | C5-1.5 B4-.5 A4 | G4-1.5 A4-.5 G4 | E4-3 | A4-2 A4 | C5-1.5 B4-.5 A4 | G4-1.5 A4-.5 G4 | E4-3 |
        D5-2 D5 | F5-1.5 D5-.5 B4 | C5-3 | E5-3 | C5-1.5 G4-.5 E4 | G4-1.5 F4-.5 D4 | C4-3 | r-3`,
      chords: `C-3 | C-3 | C-3 | C-3 | G-3 | G-3 | C-3 | C-3 | F-3 | F-3 | C-3 | C-3 |
        F-3 | F-3 | C-3 | C-3 | G-3 | G7-3 | C-3 | C-3 | C-3 | G7-3 | C-3 | C-3`,
    },
    a: ['Piano', v(m.piano)],
    b: ['Music box', v(m.musicBox, 12)],
    extra: { label: 'Choir', low: 'Off', high: 'Full', part: m.choir, level: 0.6 },
  }),
  song({
    id: 'greensleeves',
    name: 'Greensleeves',
    hint: 'Old English air',
    icon: Crown,
    colors: ['#bbf7d0', '#86efac'],
    about: 'Pick the instrument, and add a lute gently playing broken chords.',
    spec: {
      bpm: 108,
      melody: `A4 | C5-2 D5 | E5-1.5 F5-.5 E5 | D5-2 B4 | G4-1.5 A4-.5 B4 | C5-2 A4 | A4-1.5 G#4-.5 A4 | B4-2 G#4 | E4-2 A4 |
        C5-2 D5 | E5-1.5 F5-.5 E5 | D5-2 B4 | G4-1.5 A4-.5 B4 | C5-1.5 B4-.5 A4 | G#4-1.5 F#4-.5 G#4 | A4-3 | A4-2 r |
        G5-3 | G5-1.5 F#5-.5 E5 | D5-2 B4 | G4-1.5 A4-.5 B4 | C5-2 A4 | A4-1.5 G#4-.5 A4 | B4-2 G#4 | E4-3 |
        G5-3 | G5-1.5 F#5-.5 E5 | D5-2 B4 | G4-1.5 A4-.5 B4 | C5-1.5 B4-.5 A4 | G#4-1.5 F#4-.5 G#4 | A4-3 | A4-2`,
      chords: `Am-1 | Am-3 | C-3 | G-3 | Em-3 | Am-3 | F-3 | E-3 | E-3 |
        Am-3 | C-3 | G-3 | Em-3 | Am-1.5 E-1.5 | E-3 | Am-3 | Am-3 |
        C-3 | C-3 | G-3 | Em-3 | Am-3 | F-3 | E-3 | E-3 |
        C-3 | C-3 | G-3 | Em-3 | Am-1.5 E-1.5 | E-3 | Am-3 | Am-2`,
    },
    a: ['Flute', v(m.flute)],
    b: ['Music box', v(m.musicBox, 12)],
    extra: { label: 'Lute', low: 'Off', high: 'Full', part: m.lute, level: 0.6 },
  }),
  song({
    id: 'little-lamb',
    name: 'Little Lamb',
    hint: 'Mary had a…',
    icon: Cloud,
    colors: ['#f5f5f4', '#fbcfe8'],
    about: 'Mary Had a Little Lamb. Pick the instrument, and add a soft plucked bass.',
    spec: {
      bpm: 88,
      melody: `${LAMB} | ${shiftOctaves(LAMB, -1)} | r-4`,
      chords: `${LAMB_CHORDS} | ${LAMB_CHORDS} | C-4`,
    },
    a: ['Marimba', v(m.marimba, 12)],
    b: ['Music box', v(m.musicBox, 12)],
    extra: { label: 'Bass', low: 'Off', high: 'Full', part: m.bass(4), level: 0.6 },
  }),
  song({
    id: 'row-boat',
    name: 'Row Your Boat',
    hint: 'Down the stream',
    icon: Sailboat,
    colors: ['#a5f3fc', '#93c5fd'],
    about: 'Pick the instrument, and float along on the sound of a gentle river.',
    spec: {
      bpm: 80,
      melody: `${BOAT} | ${shiftOctaves(BOAT, -1)} | r-3`,
      chords: `${BOAT_CHORDS} | ${BOAT_CHORDS} | C-3`,
    },
    a: ['Harp', v(m.harp, 12)],
    b: ['Marimba', v(m.marimba, 12)],
    extra: { label: 'River', low: 'Off', high: 'Flowing', part: m.river, level: 0.5 },
  }),
  song({
    id: 'amazing-grace',
    name: 'Amazing Grace',
    hint: 'Gentle hymn',
    icon: Sunrise,
    colors: ['#fed7aa', '#fbcfe8'],
    about: 'Pick the instrument, and add a warm cello holding the low notes.',
    spec: {
      bpm: 80,
      melody: `G3 | C4-2 E4-.5 C4-.5 | E4-2 D4 | C4-2 A3 | G3-2 G3 | C4-2 E4-.5 C4-.5 | E4-2 D4-.5 E4-.5 | G4-3 | G4-2 E4 |
        G4-2 E4-.5 C4-.5 | E4-2 D4 | C4-2 A3 | G3-2 G3 | C4-2 E4-.5 C4-.5 | E4-2 D4 | C4-3 | C4-2 r-3`,
      chords: `C-1 | C-3 | C7-3 | F-3 | C-3 | C-3 | G-3 | G-3 | G7-3 |
        C-3 | C7-3 | F-3 | C-3 | Am-3 | G-3 | C-3 | C-2 C-3`,
    },
    a: ['Piano', v(m.piano)],
    b: ['Harp', v(m.harp, 12)],
    extra: { label: 'Cello', low: 'Off', high: 'Full', part: m.cello, level: 0.55 },
  }),
]
