import { useEffect, useState } from 'react'

/** Re-renders on an interval while `active`, returning the current time in ms. */
export function useNow(active: boolean, intervalMs = 250) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const tick = () => setNow(Date.now())
    const frame = requestAnimationFrame(tick)
    const id = setInterval(tick, intervalMs)
    return () => {
      cancelAnimationFrame(frame)
      clearInterval(id)
    }
  }, [active, intervalMs])
  return now
}
