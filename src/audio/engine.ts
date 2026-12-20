import { renderLayers } from './generators'
import { keepAlive } from './keepAlive'
import { defaultTweaks, kindOf, SOUNDS_BY_ID, type Mix, type SoundId, type TweakValues } from './sounds'

/** Length of the "Fade out" button's fade. */
export const MANUAL_FADE_SECONDS = 15
/** When the sleep timer runs out, the sound fades away over this long. */
export const TIMER_FADE_SECONDS = 120
/** Crossfade when switching between sounds. */
const SWITCH_SECONDS = 1.5
/** Short ramp used by "Stop now" so it doesn't click. */
const STOP_NOW_SECONDS = 0.2
/** Pause from the phone's media widget / lock screen: quick but soft. */
const MEDIA_PAUSE_SECONDS = 0.8
/** Moving a slider while nothing plays previews the sound for this long. */
export const PREVIEW_SECONDS = 5
/** The preview fades away over this long once it ends. */
const PREVIEW_FADE_SECONDS = 1
/** Smoothing time constant for slider changes, so they never click or zip. */
const TWEAK_SMOOTHING = 0.08
/** Rendered sounds kept in memory; older ones are re-synthesised when played again. */
const MAX_CACHED_SOUNDS = 3
/** Cutoff used for "fully open" lowpass filters. */
const OPEN_CUTOFF = 20000

const AUTOSTART_KEY = 'lullaboo:autostart'
/** Last-used settings: sound and timer, stored as one JSON record. */
const LAST_USED_KEY = 'lullaboo:lastUsed'
/** Pre-1.x individual keys, migrated into LAST_USED_KEY on first load. */
const LEGACY_KEYS = { volume: 'lullaboo:volume', timer: 'lullaboo:timer', sound: 'lullaboo:lastSound' }
/** Sound-control slider positions per sound: { [soundId]: [a, b] }. */
const TWEAKS_KEY = 'lullaboo:tweaks'
/** Favorite sounds, most recently added first: SoundId[]. */
const FAVORITES_KEY = 'lullaboo:favorites'

export interface LastUsed {
  soundId: SoundId | null
  timerMinutes: number
}

export type Tweaks = Partial<Record<SoundId, TweakValues>>

export type Status = 'idle' | 'playing' | 'fading'

export interface EngineState {
  soundId: SoundId | null
  status: Status
  /** Sound currently being synthesised (first play of each sound takes a moment). */
  loadingId: SoundId | null
  /** Wall-clock ms when the current fade-out completes. */
  fadeEndsAt: number | null
  /** Duration of the current fade in seconds. */
  fadeSeconds: number | null
  /** True when the current fade was started by the sleep timer. */
  fadeFromTimer: boolean
  /** Wall-clock ms when the sleep timer will have fully stopped playback. */
  timerEndsAt: number | null
  /** Selected sleep-timer length (0 = off). Persisted. */
  timerMinutes: number
  /** Sound-control slider positions, per sound. Persisted. */
  tweaks: Tweaks
  /** Favorite sounds, shown first in the grid, most recently added first. Persisted. */
  favorites: SoundId[]
  /** Start the last sound automatically when the app opens. Persisted. */
  autostart: boolean
  /** Most recently played sound, used by autostart. Persisted. */
  lastSoundId: SoundId | null
  /**
   * Autostart wanted to play this sound but the browser blocked audio
   * without a user gesture; the next tap anywhere starts it.
   */
  pendingStart: SoundId | null
  /**
   * The sound is only playing as a short preview of a slider change (it
   * started from idle). No sleep timer, no media widget; it stops by itself
   * PREVIEW_SECONDS after the last change, unless Play promotes it.
   */
  previewing: boolean
}

interface LayerNodes {
  source: AudioBufferSourceNode
  filter: BiquadFilterNode
  gain: GainNode
}

/**
 * One playing sound:
 *   each layer: source → lowpass → gain ─┐
 *   bus → low shelf → high shelf → lowpass → swell (LFO) → gain (crossfades) → fader
 */
interface Voice {
  id: SoundId
  layers: Record<string, LayerNodes>
  lowShelf: BiquadFilterNode
  highShelf: BiquadFilterNode
  lowpass: BiquadFilterNode
  swell: GainNode
  lfo: OscillatorNode
  lfoDepth: GainNode
  gain: GainNode
}

type AudioCtor = typeof AudioContext

function readNumber(key: string, fallback: number) {
  try {
    const raw = localStorage.getItem(key)
    const n = raw == null ? NaN : Number(raw)
    return Number.isFinite(n) ? n : fallback
  } catch {
    return fallback
  }
}

function writeValue(key: string, value: string | number) {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    /* private mode etc. */
  }
}

const asSoundId = (v: unknown): SoundId | null =>
  typeof v === 'string' && v in SOUNDS_BY_ID ? (v as SoundId) : null

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

const asMinutes = (v: unknown, fallback = 45) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback

function loadLastUsed(): LastUsed {
  try {
    const raw = localStorage.getItem(LAST_USED_KEY)
    if (raw) {
      const o = JSON.parse(raw) as Partial<LastUsed>
      return { soundId: asSoundId(o.soundId), timerMinutes: asMinutes(o.timerMinutes) }
    }
    return {
      soundId: asSoundId(localStorage.getItem(LEGACY_KEYS.sound)),
      timerMinutes: readNumber(LEGACY_KEYS.timer, 45),
    }
  } catch {
    return { soundId: null, timerMinutes: 45 }
  }
}

function loadTweaks(): Tweaks {
  const out: Tweaks = {}
  try {
    const o = JSON.parse(localStorage.getItem(TWEAKS_KEY) ?? '{}') as Record<string, unknown>
    for (const [key, value] of Object.entries(o)) {
      const id = asSoundId(key)
      if (
        id &&
        Array.isArray(value) &&
        value.length === 2 &&
        value.every((n) => typeof n === 'number' && Number.isFinite(n))
      ) {
        out[id] = [clamp01(value[0]), clamp01(value[1])]
      }
    }
  } catch {
    /* corrupt or unavailable: use defaults */
  }
  return out
}

function loadFavorites(): SoundId[] {
  try {
    const list = JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? '[]') as unknown
    if (!Array.isArray(list)) return []
    return [...new Set(list.map(asSoundId).filter((id): id is SoundId => id !== null))]
  } catch {
    return []
  }
}

/** Slider positions for a sound: saved ones, or the sound's defaults. */
export const tweaksFor = (tweaks: Tweaks, id: SoundId): TweakValues => tweaks[id] ?? defaultTweaks(id)

function saveLastUsed(value: LastUsed) {
  try {
    localStorage.setItem(LAST_USED_KEY, JSON.stringify(value))
    Object.values(LEGACY_KEYS).forEach((k) => localStorage.removeItem(k))
  } catch {
    /* private mode etc. */
  }
}

const lastUsed = loadLastUsed()

/** Freeze an AudioParam at its current value, discarding any scheduled automation. */
function hold(param: AudioParam, at: number) {
  const value = param.value
  param.cancelScheduledValues(at)
  param.setValueAtTime(value, at)
  return value
}

/**
 * Smooth fade curve: raised-cosine squared. Starts and ends with zero slope
 * so the fade is never perceived as a sudden drop; loudness falls steadily.
 */
function fadeCurve(from: number, points = 512) {
  const curve = new Float32Array(points)
  for (let i = 0; i < points; i++) {
    const t = i / (points - 1)
    const c = (1 + Math.cos(Math.PI * t)) / 2
    curve[i] = from * c * c
  }
  return curve
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))

class SleepEngine {
  private ctx: AudioContext | null = null
  private fader: GainNode | null = null // fade-outs (manual + timer)
  private voice: Voice | null = null
  /** Rendered layers per sound, least recently used first. */
  private buffers = new Map<SoundId, Record<string, AudioBuffer>>()
  private handles: ReturnType<typeof setTimeout>[] = []
  private playToken = 0
  private listeners = new Set<() => void>()
  private timerFadeStartsAt: number | null = null

  private state: EngineState = {
    soundId: null,
    status: 'idle',
    loadingId: null,
    fadeEndsAt: null,
    fadeSeconds: null,
    fadeFromTimer: false,
    timerEndsAt: null,
    timerMinutes: lastUsed.timerMinutes,
    tweaks: loadTweaks(),
    favorites: loadFavorites(),
    autostart: readNumber(AUTOSTART_KEY, 0) === 1,
    lastSoundId: lastUsed.soundId,
    pendingStart: null,
    previewing: false,
  }

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') this.reconcile()
      })
    }
    this.initMediaControls()
  }

  /**
   * The phone's media widget / lock-screen controls. Registered once, so the
   * buttons keep working after playback stops.
   */
  private initMediaControls() {
    // If the OS pauses/resumes the keep-alive track itself (no handler used,
    // audio focus lost to a call, ...), follow it.
    keepAlive.onExternalPause = () => this.pauseFromMediaControls()
    keepAlive.onExternalPlay = () => {
      if (this.state.status === 'idle') this.replay()
    }
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => this.replay()],
      ['pause', () => this.pauseFromMediaControls()],
      ['stop', () => this.stopNow()],
    ]
    for (const [action, handler] of handlers) {
      try {
        ms.setActionHandler(action, handler)
      } catch {
        /* action not supported */
      }
    }
  }

  // ----- store API (for useSyncExternalStore) -----

  getState = () => this.state

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private set(patch: Partial<EngineState>) {
    const prev = this.state
    this.state = { ...prev, ...patch }
    const { lastSoundId, timerMinutes, tweaks } = this.state
    if (lastSoundId !== prev.lastSoundId || timerMinutes !== prev.timerMinutes) {
      saveLastUsed({ soundId: lastSoundId, timerMinutes })
    }
    if (tweaks !== prev.tweaks) writeValue(TWEAKS_KEY, JSON.stringify(tweaks))
    if (this.state.favorites !== prev.favorites) writeValue(FAVORITES_KEY, JSON.stringify(this.state.favorites))
    this.listeners.forEach((l) => l())
  }

  // ----- audio graph -----

  /** Must be called synchronously from a user gesture (iOS unlock). */
  private ensureContext(): AudioContext {
    if (!this.ctx) {
      // iOS 17+: play even with the silent switch on, and keep playing in background.
      const nav = navigator as Navigator & { audioSession?: { type: string } }
      try {
        if (nav.audioSession) nav.audioSession.type = 'playback'
      } catch {
        /* ignore */
      }
      const Ctor: AudioCtor =
        window.AudioContext ?? (window as unknown as { webkitAudioContext: AudioCtor }).webkitAudioContext
      const ctx = new Ctor({ latencyHint: 'playback' })
      // Sounds play at a fixed, normal level (the device volume sets loudness).
      // A transparent peak limiter catches the rare peak when sliders push
      // several layers up at once.
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -3
      limiter.knee.value = 0
      limiter.ratio.value = 20
      limiter.attack.value = 0.002
      limiter.release.value = 0.2
      this.fader = ctx.createGain()
      this.fader.connect(limiter).connect(ctx.destination)
      this.ctx = ctx
    }
    const ctx = this.ctx
    if (ctx.state !== 'running') {
      // Unlock trick for older iOS: play a single silent sample inside the gesture.
      const unlock = ctx.createBufferSource()
      unlock.buffer = ctx.createBuffer(1, 1, ctx.sampleRate)
      unlock.connect(ctx.destination)
      unlock.start()
      void ctx.resume().catch(() => {})
    }
    return ctx
  }

  private getBuffers(ctx: AudioContext, id: SoundId) {
    let buffers = this.buffers.get(id)
    if (buffers) {
      this.buffers.delete(id) // re-insert as most recently used
    } else {
      const def = SOUNDS_BY_ID[id]
      // Normalise loudness on the mix at the sound's default slider positions.
      const [a, b] = defaultTweaks(id)
      const weights = Object.fromEntries(
        Object.entries(def.mix(a, b).layers ?? {}).map(([name, l]) => [name, l.gain ?? 1]),
      )
      const sampleRate = def.renderRate ?? ctx.sampleRate
      buffers = renderLayers(ctx, def.generator, def.loopSamples(sampleRate), {
        weights,
        mode: def.loop,
        sampleRate,
        targetRms: def.level,
      })
    }
    this.buffers.set(id, buffers)
    // Bound memory: each rendered sound is several MB per layer.
    for (const key of this.buffers.keys()) {
      if (this.buffers.size <= MAX_CACHED_SOUNDS) break
      this.buffers.delete(key)
    }
    return buffers
  }

  /** Build the node graph for a sound, set to its current slider positions. */
  private createVoice(ctx: AudioContext, id: SoundId, buffers: Record<string, AudioBuffer>): Voice {
    const filter = (type: BiquadFilterType, frequency: number) => {
      const f = ctx.createBiquadFilter()
      f.type = type
      f.frequency.value = frequency
      return f
    }
    const lowShelf = filter('lowshelf', 250)
    const highShelf = filter('highshelf', 3000)
    const lowpass = filter('lowpass', OPEN_CUTOFF)
    lowpass.Q.value = 0 // no resonant bump
    const swell = ctx.createGain()
    const gain = ctx.createGain()
    lowShelf.connect(highShelf).connect(lowpass).connect(swell).connect(gain)

    const lfo = ctx.createOscillator()
    const lfoDepth = ctx.createGain()
    lfoDepth.gain.value = 0
    lfo.connect(lfoDepth).connect(swell.gain)

    const layers: Record<string, LayerNodes> = {}
    for (const [name, buffer] of Object.entries(buffers)) {
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      const f = filter('lowpass', OPEN_CUTOFF)
      f.Q.value = 0
      const g = ctx.createGain()
      source.connect(f).connect(g).connect(lowShelf)
      layers[name] = { source, filter: f, gain: g }
    }

    const voice: Voice = { id, layers, lowShelf, highShelf, lowpass, swell, lfo, lfoDepth, gain }
    const [a, b] = tweaksFor(this.state.tweaks, id)
    this.applyMix(voice, SOUNDS_BY_ID[id].mix(a, b), true)
    return voice
  }

  /** Point every node of a voice at the given mix, smoothly unless `immediate`. */
  private applyMix(voice: Voice, mix: Mix, immediate = false) {
    const ctx = this.ctx!
    const now = ctx.currentTime
    const maxCutoff = Math.min(OPEN_CUTOFF, ctx.sampleRate / 2 - 100)
    const to = (param: AudioParam, value: number) => {
      if (immediate) param.value = value
      else param.setTargetAtTime(value, now, TWEAK_SMOOTHING)
    }
    const cutoff = (hz: number | undefined) => Math.min(hz ?? maxCutoff, maxCutoff)

    for (const [name, nodes] of Object.entries(voice.layers)) {
      const l = mix.layers?.[name] ?? {}
      to(nodes.gain.gain, l.gain ?? 1)
      to(nodes.source.playbackRate, l.rate ?? 1)
      to(nodes.filter.frequency, cutoff(l.cutoff))
    }
    const tilt = mix.tilt ?? 0
    to(voice.lowShelf.gain, -tilt)
    to(voice.highShelf.gain, tilt)
    to(voice.lowpass.frequency, cutoff(mix.cutoff))
    // The swell moves the level between 1 - depth and 1.
    const depth = mix.swell?.depth ?? 0
    to(voice.swell.gain, 1 - depth / 2)
    to(voice.lfoDepth.gain, depth / 2)
    to(voice.lfo.frequency, mix.swell?.rate ?? 0.1)
  }

  private startVoice(voice: Voice, at: number) {
    for (const { source } of Object.values(voice.layers)) source.start(at)
    voice.lfo.start(at)
  }

  private stopVoice(voice: Voice, at?: number) {
    const stop = (node: AudioScheduledSourceNode) => {
      try {
        node.stop(at)
      } catch {
        /* already stopped */
      }
    }
    Object.values(voice.layers).forEach((l) => stop(l.source))
    stop(voice.lfo)
  }

  private disconnectVoice(voice: Voice) {
    for (const l of Object.values(voice.layers)) {
      l.source.disconnect()
      l.filter.disconnect()
      l.gain.disconnect()
    }
    ;[voice.lowShelf, voice.highShelf, voice.lowpass, voice.swell, voice.lfo, voice.lfoDepth, voice.gain].forEach(
      (n) => n.disconnect(),
    )
  }

  /** Bring the fader back to full volume, cancelling any fade in progress. */
  private restoreFader(seconds = 0.8) {
    const ctx = this.ctx!
    const g = this.fader!.gain
    const now = ctx.currentTime
    const current = hold(g, now)
    if (current < 0.999) g.linearRampToValueAtTime(1, now + seconds)
    return now + seconds
  }

  private releaseVoice(voice: Voice, seconds: number) {
    const now = this.ctx!.currentTime
    hold(voice.gain.gain, now)
    voice.gain.gain.linearRampToValueAtTime(0, now + seconds)
    this.stopVoice(voice, now + seconds + 0.05)
    voice.lfo.onended = () => this.disconnectVoice(voice)
  }

  private clearHandles() {
    this.handles.forEach(clearTimeout)
    this.handles = []
    this.timerFadeStartsAt = null
  }

  private after(ms: number, fn: () => void) {
    this.handles.push(setTimeout(fn, Math.max(0, ms)))
  }

  // ----- public controls -----

  /** Start (or keep) playing a sound for real: sleep timer, media widget, background playback. */
  play(id: SoundId) {
    return this.start(id, false)
  }

  /**
   * A tap on a sound tile: tapping the sound that is playing stops it (like
   * "Stop now"); any other tile starts that sound. A tile that is only
   * previewing starts playing for real.
   */
  toggle(id: SoundId) {
    const { status, soundId, previewing } = this.state
    if (status !== 'idle' && soundId === id && !previewing) this.stopNow()
    else void this.play(id)
  }

  /**
   * Create/resume the audio context from inside a user gesture (e.g. touching
   * a slider), so a preview that starts a moment later is allowed to sound.
   */
  unlock() {
    if (this.state.status === 'idle') this.ensureContext()
  }

  private async start(id: SoundId, preview: boolean) {
    const ctx = this.ensureContext()
    // Keeps playback alive in the background (see keepAlive.ts). A short preview doesn't need it.
    if (!preview) keepAlive.start()
    const { status, previewing } = this.state
    // Coming from silence or from a preview: (re)arm the timer and restore the fader.
    const resuming = status !== 'playing' || previewing
    if (this.state.pendingStart && !preview) this.set({ pendingStart: null })

    if (this.voice?.id === id && status !== 'idle') {
      if (preview) {
        this.armPreviewEnd()
      } else if (previewing) {
        // Play pressed (or the tile tapped) during a preview: keep the sound going for real.
        this.clearHandles()
        this.restoreFader()
        this.set({ previewing: false, lastSoundId: id })
        this.armTimer()
        this.updateMediaSession()
      } else if (status === 'fading') {
        // Play (or the media widget) while the sound is fading brings it back.
        this.clearHandles()
        this.restoreFader()
        this.set({ status: 'playing', fadeEndsAt: null, fadeSeconds: null, fadeFromTimer: false })
        this.armTimer()
      }
      return
    }

    const token = ++this.playToken
    if (!this.buffers.has(id)) {
      this.set({ loadingId: id })
      await nextFrame() // let the spinner paint before the synthesis work
    }
    const buffers = this.getBuffers(ctx, id)
    if (token !== this.playToken) return // superseded by another tap / stop

    if (resuming) {
      this.clearHandles()
      this.restoreFader()
    }

    const now = ctx.currentTime
    const voice = this.createVoice(ctx, id, buffers)
    voice.gain.gain.setValueAtTime(0, now)
    voice.gain.gain.linearRampToValueAtTime(1, now + SWITCH_SECONDS)
    voice.gain.connect(this.fader!)
    this.startVoice(voice, now)

    if (this.voice) this.releaseVoice(this.voice, SWITCH_SECONDS)
    this.voice = voice

    this.set({
      soundId: id,
      ...(preview ? {} : { lastSoundId: id }),
      status: 'playing',
      previewing: preview,
      loadingId: null,
      fadeEndsAt: null,
      fadeSeconds: null,
      fadeFromTimer: false,
    })
    if (preview) {
      this.armPreviewEnd()
    } else {
      if (resuming) this.armTimer()
      this.updateMediaSession()
    }
  }

  /** (Re)start the preview countdown: it ends PREVIEW_SECONDS after the last slider change. */
  private armPreviewEnd() {
    this.clearHandles()
    this.after(PREVIEW_SECONDS * 1000, () => this.endPreview())
  }

  private endPreview() {
    if (!this.state.previewing) return
    this.playToken++
    this.clearHandles()
    if (this.voice) this.releaseVoice(this.voice, PREVIEW_FADE_SECONDS)
    this.voice = null
    this.toIdle()
  }

  /**
   * Start the last-used sound without a user gesture (autostart). If the
   * browser's autoplay policy blocks audio, remember it as `pendingStart`
   * so the next tap anywhere starts it.
   */
  async autoplay() {
    const id = this.state.lastSoundId
    if (!id || this.state.status !== 'idle' || this.state.pendingStart) return
    const ctx = this.ensureContext()
    keepAlive.start() // may be refused without a gesture; play() retries on tap
    if (ctx.state !== 'running') {
      await Promise.race([ctx.resume().catch(() => {}), sleep(700)])
    }
    if (this.state.status !== 'idle') return // user got there first
    if (ctx.state === 'running') {
      await this.play(id)
    } else {
      keepAlive.release()
      this.set({ pendingStart: id })
    }
  }

  /** Play the last-used sound again (with the saved timer and sound settings). */
  replay() {
    const id = this.state.pendingStart ?? this.state.lastSoundId
    if (id) void this.play(id)
  }

  setAutostart(on: boolean) {
    writeValue(AUTOSTART_KEY, on ? 1 : 0)
    this.set({ autostart: on, ...(on ? {} : { pendingStart: null }) })
  }

  /** Stop immediately (with a tiny de-click ramp). */
  stopNow() {
    this.playToken++
    this.clearHandles()
    if (this.voice) this.releaseVoice(this.voice, STOP_NOW_SECONDS)
    this.voice = null
    this.toIdle()
  }

  /**
   * Pause button in the phone's media widget: stop quickly (soft ramp) and
   * keep the widget, now showing "play", so the sound can be restarted from it.
   */
  pauseFromMediaControls() {
    this.playToken++
    this.clearHandles()
    if (this.voice) this.releaseVoice(this.voice, MEDIA_PAUSE_SECONDS)
    this.voice = null
    this.toIdle('keep')
  }

  /** Continuously lower the volume to silence, then stop. */
  fadeOut(seconds = MANUAL_FADE_SECONDS) {
    if (!this.ctx || !this.voice || this.state.status === 'idle') return
    this.playToken++
    this.clearHandles()
    this.startFade(seconds, this.ctx.currentTime + 0.02)
    this.after(seconds * 1000 + 150, () => this.finish())
    this.set({
      status: 'fading',
      fadeEndsAt: Date.now() + seconds * 1000,
      fadeSeconds: seconds,
      fadeFromTimer: false,
      timerEndsAt: null,
    })
  }

  /**
   * Move one of a sound's two control sliders (0..1). Applies live if that
   * sound is playing; when nothing plays, the sound plays for PREVIEW_SECONDS
   * so the change can be heard.
   */
  setTweak(id: SoundId, index: 0 | 1, value: number) {
    const values: TweakValues = [...tweaksFor(this.state.tweaks, id)]
    values[index] = clamp01(value)
    this.updateTweaks(id, values)
  }

  /** Heart a sound (it moves to the top of the grid) or un-heart it (back to its usual place). */
  toggleFavorite(id: SoundId) {
    const { favorites } = this.state
    this.set({ favorites: favorites.includes(id) ? favorites.filter((f) => f !== id) : [id, ...favorites] })
  }

  /** Put a sound's controls back to their defaults (previewed like a slider change). */
  resetTweaks(id: SoundId) {
    this.updateTweaks(id, defaultTweaks(id))
  }

  private updateTweaks(id: SoundId, values: TweakValues) {
    if (this.voice?.id === id && this.ctx) this.applyMix(this.voice, SOUNDS_BY_ID[id].mix(...values))
    this.set({ tweaks: { ...this.state.tweaks, [id]: values } })
    const { status, previewing, loadingId } = this.state
    // Not while a sound is still being synthesised: that start (preview or a tile tap) wins.
    if ((status === 'idle' && loadingId === null) || previewing) void this.start(id, true)
  }

  setTimerMinutes(minutes: number) {
    this.set({ timerMinutes: minutes })
    if (!this.ctx || !this.voice || this.state.previewing) return
    if (this.state.status === 'playing') {
      this.clearHandles()
      this.armTimer()
    } else if (this.state.status === 'fading' && this.state.fadeFromTimer) {
      // Little one still awake? Changing the timer mid-fade restarts it.
      this.clearHandles()
      this.restoreFader()
      this.set({ status: 'playing', fadeEndsAt: null, fadeSeconds: null, fadeFromTimer: false })
      this.armTimer()
    }
  }

  // ----- internals -----

  private startFade(seconds: number, at: number) {
    const g = this.fader!.gain
    const from = hold(g, this.ctx!.currentTime)
    g.setValueCurveAtTime(fadeCurve(Math.max(from, 0.0001)), at, seconds)
  }

  /**
   * Schedule the sleep-timer fade directly on the audio clock. This keeps it
   * accurate even when the browser throttles JS timers in the background.
   */
  private armTimer() {
    const minutes = this.state.timerMinutes
    if (!minutes || !this.ctx || !this.voice) {
      this.set({ timerEndsAt: null })
      return
    }
    const total = minutes * 60
    const fadeLen = Math.min(TIMER_FADE_SECONDS, total / 2)
    const rampEnd = this.restoreFader()
    const fadeAt = Math.max(rampEnd + 0.05, this.ctx.currentTime + total - fadeLen)
    const g = this.fader!.gain
    g.setValueAtTime(1, fadeAt)
    g.setValueCurveAtTime(fadeCurve(1), fadeAt + 0.01, fadeLen)

    const startsInMs = (fadeAt - this.ctx.currentTime) * 1000
    const endsAt = Date.now() + startsInMs + fadeLen * 1000
    this.timerFadeStartsAt = Date.now() + startsInMs
    this.after(startsInMs, () => this.enterTimerFade())
    this.after(startsInMs + fadeLen * 1000 + 150, () => this.finish())
    this.set({ timerEndsAt: endsAt })
  }

  private enterTimerFade() {
    const { timerEndsAt } = this.state
    if (this.state.status !== 'playing' || timerEndsAt == null) return
    this.set({
      status: 'fading',
      fadeEndsAt: timerEndsAt,
      fadeSeconds: Math.min(TIMER_FADE_SECONDS, (this.state.timerMinutes * 60) / 2),
      fadeFromTimer: true,
    })
  }

  /** Catch up after the tab was hidden and timers were throttled. */
  private reconcile() {
    const now = Date.now()
    const { status, timerEndsAt, fadeEndsAt } = this.state
    if (status === 'idle') return
    if ((fadeEndsAt && now >= fadeEndsAt) || (timerEndsAt && now >= timerEndsAt)) {
      this.finish()
    } else if (status === 'playing' && this.timerFadeStartsAt && now >= this.timerFadeStartsAt) {
      this.enterTimerFade()
    }
  }

  private finish() {
    this.clearHandles()
    if (this.voice) {
      this.stopVoice(this.voice)
      this.disconnectVoice(this.voice)
    }
    this.voice = null
    this.toIdle()
  }

  /**
   * @param widget 'remove' (stopped in the app or by the timer) unloads the
   *   keep-alive track so the OS removes the media widget; 'keep' leaves the
   *   widget showing "play" (paused from the widget itself).
   */
  private toIdle(widget: 'keep' | 'remove' = 'remove') {
    this.set({
      pendingStart: null,
      previewing: false,
      soundId: null,
      status: 'idle',
      loadingId: null,
      fadeEndsAt: null,
      fadeSeconds: null,
      fadeFromTimer: false,
      timerEndsAt: null,
    })
    if (widget === 'keep') keepAlive.pause()
    else keepAlive.release()
    if ('mediaSession' in navigator) {
      const ms = navigator.mediaSession
      ms.playbackState = widget === 'keep' ? 'paused' : 'none'
      if (widget === 'remove') ms.metadata = null
    }
  }

  private updateMediaSession() {
    if (!('mediaSession' in navigator) || !this.voice) return
    const ms = navigator.mediaSession
    const id = this.voice.id
    try {
      ms.metadata = new MediaMetadata({
        title: kindOf(SOUNDS_BY_ID[id]) === 'song' ? SOUNDS_BY_ID[id].name : `${SOUNDS_BY_ID[id].name} sounds`,
        artist: 'Lullaboo',
        artwork: [{ src: new URL('pwa-512x512.png', document.baseURI).href, sizes: '512x512', type: 'image/png' }],
      })
      ms.playbackState = 'playing'
    } catch {
      /* not supported */
    }
  }
}

export const engine = new SleepEngine()
