import { engine } from './engine'

/** Autostart only kicks in when the app was away at least this long. */
export const AUTOSTART_AFTER_MS = 10 * 60 * 1000

const LAST_ACTIVE_KEY = 'lullaboo:lastActive'
const HEARTBEAT_MS = 30_000

/** Elements marked with this attribute don't trigger a pending autostart. */
export const NO_AUTOSTART_ATTR = 'data-no-autostart'

function readLastActive(): number | null {
  try {
    const n = Number(localStorage.getItem(LAST_ACTIVE_KEY))
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

function touch() {
  try {
    localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()))
  } catch {
    /* ignore */
  }
}

const isVisible = () => document.visibilityState === 'visible'

/**
 * Track when the app was last in use (visible or playing) and, when autostart
 * is on, start the last sound if the app is opened, or brought back to the
 * foreground, after more than AUTOSTART_AFTER_MS of not being used.
 */
export function initAutostart() {
  const maybeAutoplay = () => {
    const last = readLastActive()
    const awayLongEnough = last == null || Date.now() - last >= AUTOSTART_AFTER_MS
    const { autostart, status, pendingStart } = engine.getState()
    if (autostart && awayLongEnough && status === 'idle' && !pendingStart) {
      void engine.autoplay()
    }
  }

  // App start: check against the previous session before recording this one.
  if (isVisible()) {
    maybeAutoplay()
    touch()
  }

  // The app counts as "in use" while it's on screen or while sound is playing.
  setInterval(() => {
    if (isVisible() || engine.getState().status !== 'idle') touch()
  }, HEARTBEAT_MS)

  document.addEventListener('visibilitychange', () => {
    if (isVisible()) maybeAutoplay()
    touch()
  })
  window.addEventListener('pagehide', touch)

  // Any tap counts as activity, and unlocks audio if autostart was blocked by
  // the browser's autoplay policy. pointerup/keydown carry user activation.
  const onGesture = (e: Event) => {
    touch()
    const pending = engine.getState().pendingStart
    const target = e.target instanceof Element ? e.target : null
    if (pending && !target?.closest(`[${NO_AUTOSTART_ATTR}]`)) void engine.play(pending)
  }
  window.addEventListener('pointerup', onGesture, { capture: true, passive: true })
  window.addEventListener('keydown', onGesture, { capture: true, passive: true })
}
