import { useLayoutEffect, useRef, type RefObject } from 'react'

/**
 * FLIP animation: when `layoutKey` changes, children marked with
 * `data-flip="<id>"` glide from their previous position to the new one
 * instead of jumping (e.g. when a favorite moves to the top of the grid).
 * Positions are measured relative to the container, so page scrolling
 * between changes doesn't cause spurious movement.
 */
export function useFlip(container: RefObject<HTMLElement | null>, layoutKey: string) {
  const positions = useRef(new Map<string, { x: number; y: number }>())

  useLayoutEffect(() => {
    const root = container.current
    if (!root) return
    const origin = root.getBoundingClientRect()
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const next = new Map<string, { x: number; y: number }>()
    for (const el of root.querySelectorAll<HTMLElement>('[data-flip]')) {
      const id = el.dataset.flip!
      const r = el.getBoundingClientRect()
      const pos = { x: r.left - origin.left, y: r.top - origin.top }
      next.set(id, pos)
      const prev = positions.current.get(id)
      if (!prev || reduceMotion || typeof el.animate !== 'function') continue
      const dx = prev.x - pos.x
      const dy = prev.y - pos.y
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
      el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], {
        duration: 500,
        easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
      })
    }
    positions.current = next
  }, [container, layoutKey])
}
