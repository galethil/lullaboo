/**
 * Background-playback keep-alive.
 *
 * Mobile browsers (Chrome on Android in particular) only keep a backgrounded
 * page running when it plays "real" media through an <audio>/<video> element:
 * that is what creates the media notification and keeps the process alive.
 * Web Audio output alone doesn't count, so the page gets suspended a few
 * seconds after the screen locks.
 *
 * While a sound plays we therefore also play a looping, (virtually) silent
 * <audio> element. The OS then treats Lullaboo as a media player: playback
 * continues in the background and a media notification / lock-screen widget
 * appears (its buttons are wired up via the Media Session API in the engine).
 * On iOS it also puts the page in the "playback" audio session, so Web Audio
 * ignores the silent switch.
 *
 * The silent track is generated in code, so there is still no audio file.
 */

/** 16-bit mono WAV with a tiny dither (~ -90 dBFS, inaudible). */
function silentWav(seconds = 10, sampleRate = 8000): Blob {
  const samples = seconds * sampleRate
  const buffer = new ArrayBuffer(44 + samples * 2)
  const view = new DataView(buffer)
  const text = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
  }
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples * 2, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  text(36, 'data')
  view.setUint32(40, samples * 2, true)
  // A digitally perfect zero signal can be treated as "not audible" by some
  // platforms; ±1 LSB of dither is far below hearing but keeps it "media".
  for (let i = 0; i < samples; i++) view.setInt16(44 + i * 2, Math.random() < 0.5 ? -1 : 1, true)
  return new Blob([buffer], { type: 'audio/wav' })
}

class KeepAlive {
  private el: HTMLAudioElement | null = null
  private url: string | null = null
  /** What the app wants; used to tell our own play/pause from the system's. */
  private wanted = false

  /** The OS/browser paused the media (e.g. widget button without a handler, call). */
  onExternalPause: (() => void) | null = null
  /** The OS/browser resumed the media (e.g. widget play button). */
  onExternalPlay: (() => void) | null = null

  private ensure() {
    if (!this.el) {
      const el = new Audio()
      el.loop = true
      el.preload = 'auto'
      el.setAttribute('playsinline', '')
      el.addEventListener('pause', () => {
        if (this.wanted) this.onExternalPause?.()
      })
      el.addEventListener('play', () => {
        if (!this.wanted) this.onExternalPlay?.()
      })
      this.el = el
    }
    if (!this.el.getAttribute('src')) {
      this.url ??= URL.createObjectURL(silentWav())
      this.el.src = this.url
    }
    return this.el
  }

  /** Call synchronously from a user gesture the first time (autoplay policy). */
  start() {
    const el = this.ensure()
    this.wanted = true
    if (el.paused) void el.play().catch(() => {})
  }

  /** Pause but keep the media loaded: the OS widget stays, showing "play". */
  pause() {
    this.wanted = false
    this.el?.pause()
  }

  /** Pause and unload the media so the OS removes the widget. */
  release() {
    this.wanted = false
    if (!this.el) return
    this.el.pause()
    this.el.removeAttribute('src')
    this.el.load()
  }

  get playing() {
    return Boolean(this.el && !this.el.paused)
  }
}

export const keepAlive = new KeepAlive()
