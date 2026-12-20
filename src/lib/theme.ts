import { useEffect, useState } from 'react'

export type Theme = 'night' | 'contrast' | 'light'

export const THEMES: Theme[] = ['night', 'contrast', 'light']

const THEME_KEY = 'lullaboo:theme'

/** Browser UI colour (status bar, task switcher) per theme. */
const THEME_COLOR: Record<Theme, string> = {
  night: '#0d0830',
  contrast: '#000000',
  light: '#f5f3ff',
}

const asTheme = (v: unknown): Theme => (THEMES.includes(v as Theme) ? (v as Theme) : 'night')

export function loadTheme(): Theme {
  try {
    return asTheme(localStorage.getItem(THEME_KEY))
  } catch {
    return 'night'
  }
}

/**
 * Put the theme on <html> (CSS in index.css keys off data-theme) and match
 * the browser chrome. index.html applies the saved theme before first paint.
 */
export function applyTheme(theme: Theme) {
  const root = document.documentElement
  if (theme === 'night') delete root.dataset.theme
  else root.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme === 'light' ? 'light' : 'dark')
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(loadTheme)
  useEffect(() => {
    applyTheme(theme)
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      /* private mode etc. */
    }
  }, [theme])
  return [theme, setTheme] as const
}
