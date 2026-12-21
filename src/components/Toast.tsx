import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NO_AUTOSTART_ATTR } from '../audio/autostart'

export interface ToastMessage {
  /** Changes for every new toast, so repeating the same text shows it again. */
  id: number
  title: string
  body?: string
  Icon?: LucideIcon
}

const SHOW_MS = 4500

/** A short message that slides up at the bottom of the screen, then hides. */
export function Toast({ message }: { message: ToastMessage | null }) {
  // The id of the toast that has been hidden (timed out or tapped away).
  const [closedId, setClosedId] = useState<number | null>(null)
  const open = message != null && message.id !== closedId
  const close = () => message && setClosedId(message.id)

  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => setClosedId(message.id), SHOW_MS)
    return () => clearTimeout(t)
  }, [message])

  const Icon = message?.Icon

  return (
    <div
      role="status"
      aria-live="polite"
      {...{ [NO_AUTOSTART_ATTR]: '' }}
      className={`fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] transition-all duration-500 ease-out ${
        open ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-6 opacity-0'
      }`}
    >
      {message && (
        <button
          type="button"
          onClick={close}
          aria-label={`${message.title}. ${message.body ?? ''} Tap to dismiss.`}
          className="flex w-full max-w-md items-start gap-3 rounded-2xl border border-ink/15 bg-surface px-4 py-3 text-left shadow-[0_14px_36px_-10px_rgb(0_0_0/0.55)] sm:max-w-lg"
        >
          {Icon && (
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-pink-200 to-sky-200">
              <Icon className="h-3.5 w-3.5 text-night-900" strokeWidth={2.6} />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-extrabold text-ink">{message.title}</span>
            {message.body && (
              <span className="mt-0.5 block text-xs leading-snug font-semibold text-ink/60">{message.body}</span>
            )}
          </span>
        </button>
      )}
    </div>
  )
}
