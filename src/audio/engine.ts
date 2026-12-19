import { renderLoop } from './generators'
import { keepAlive } from './keepAlive'
import { SOUNDS_BY_ID, type SoundId } from './sounds'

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

const AUTOSTART_KEY = 'lullaboo:autostart'
/** Last-used settings: sound, timer and volume, stored as one JSON record. */
const LAST_USED_KEY = 'lullaboo:lastUsed'
/** Pre-1.x individual keys, migrated into LAST_USED_KEY on first load. */
const LEGACY_KEYS = { volume: 'lullaboo:volume', timer: 'lullaboo:timer', sound: 'lullaboo:lastSound' }

export interface LastUsed {
  soundId: SoundId | null
  timerMinutes: number
  volume: number
}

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
  /** 0..1, persisted. */
  volume: number
  /** Start the last sound automatically when the app opens. Persisted. */
  autostart: boolean
  /** Most recently played sound, used by autostart. Persisted. */
  lastSoundId: SoundId | null
  /**
   * Autostart wanted to play this sound but the browser blocked audio
   * without a user gesture; the next tap anywhere starts it.
   */
  pendingStart: SoundId | null
}

interface Voice {
  id: SoundId
  source: AudioBufferSourceNode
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

const clampVolume = (v: unknown, fallback = 0.6) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback

const asMinutes = (v: unknown, fallback = 45) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback

function loadLastUsed(): LastUsed {
  try {
    const raw = localStorage.getItem(LAST_USED_KEY)
    if (raw) {
      const o = JSON.parse(raw) as Partial<LastUsed>
      return { soundId: asSoundId(o.soundId), timerMinutes: asMinutes(o.timerMinutes), volume: clampVolume(o.volume) }
    }
    return {
      soundId: asSoundId(localStorage.getItem(LEGACY_KEYS.sound)),
      timerMinutes: readNumber(LEGACY_KEYS.timer, 45),
      volume: clampVolume(readNumber(LEGACY_KEYS.volume, 0.6)),
    }
  } catch {
    return { soundId: null, timerMinutes: 45, volume: 0.6 }
  }
}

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

const volumeToGain = (v: number) => v * v

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))

class SleepEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null // user volume
  private fader: GainNode | null = null // fade-outs (manual + timer)
  private voice: Voice | null = null
  private buffers = new Map<SoundId, AudioBuffer>()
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
    volume: lastUsed.volume,
    autostart: readNumber(AUTOSTART_KEY, 0) === 1,
    lastSoundId: lastUsed.soundId,
    pendingStart: null,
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
    const { lastSoundId, timerMinutes, volume } = this.state
    if (
      lastSoundId !== prev.lastSoundId ||
      timerMinutes !== prev.timerMinutes ||
      volume !== prev.volume
    ) {
      saveLastUsed({ soundId: lastSoundId, timerMinutes, volume })
    }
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
      this.master = ctx.createGain()
      this.master.gain.value = volumeToGain(this.state.volume)
      this.fader = ctx.createGain()
      this.fader.connect(this.master).connect(ctx.destination)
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

  private getBuffer(ctx: AudioContext, id: SoundId) {
    let buffer = this.buffers.get(id)
    if (!buffer) {
      const def = SOUNDS_BY_ID[id]
      buffer = renderLoop(ctx, def.generator, def.loopSamples(ctx.sampleRate))
      this.buffers.set(id, buffer)
    }
    return buffer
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
    try {
      voice.source.stop(now + seconds + 0.05)
    } catch {
      /* already stopped */
    }
    voice.source.onended = () => {
      voice.source.disconnect()
      voice.gain.disconnect()
    }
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

  async play(id: SoundId) {
    const ctx = this.ensureContext()
    keepAlive.start() // keeps playback alive in the background (see keepAlive.ts)
    const resuming = this.state.status !== 'playing'
    if (this.state.pendingStart) this.set({ pendingStart: null })

    if (this.voice?.id === id && this.state.status !== 'idle') {
      // Tapping the active sound while it is fading brings it back.
      if (this.state.status === 'fading') {
        this.clearHandles()
        this.restoreFader()
        this.set({ status: 'playing', fadeEndsAt: null, fadeSeconds: null, fadeFromTimer: false })
        this.armTimer()
      }
      return
    }

    const token = ++this.playToken
    let buffer = this.buffers.get(id)
    if (!buffer) {
      this.set({ loadingId: id })
      await nextFrame() // let the spinner paint before the synthesis work
      buffer = this.getBuffer(ctx, id)
    }
    if (token !== this.playToken) return // superseded by another tap / stop

    if (resuming) {
      this.clearHandles()
      this.restoreFader()
    }

    const now = ctx.currentTime
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(1, now + SWITCH_SECONDS)
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.connect(gain).connect(this.fader!)
    source.start(now)

    if (this.voice) this.releaseVoice(this.voice, SWITCH_SECONDS)
    this.voice = { id, source, gain }

    this.set({
      soundId: id,
      lastSoundId: id,
      status: 'playing',
      loadingId: null,
      fadeEndsAt: null,
      fadeSeconds: null,
      fadeFromTimer: false,
    })
    if (resuming) this.armTimer()
    this.updateMediaSession()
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

  /** Play the last-used sound again (with the saved timer and volume). */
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

  setVolume(volume: number) {
    const v = Math.min(1, Math.max(0, volume))
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(volumeToGain(v), this.ctx.currentTime, 0.05)
    }
    this.set({ volume: v })
  }

  setTimerMinutes(minutes: number) {
    this.set({ timerMinutes: minutes })
    if (!this.ctx || !this.voice) return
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
      try {
        this.voice.source.stop()
      } catch {
        /* ignore */
      }
      this.voice.source.disconnect()
      this.voice.gain.disconnect()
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
        title: `${SOUNDS_BY_ID[id].name} sounds`,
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
