import { useEffect, useState } from 'react'

const KEY = 'unapply-theme'

/** Light or dark, kept between visits; sets the .dark class that src/theme.css reads. */
export function useDarkMode() {
  const [dark, setDark] = useState(() => localStorage.getItem(KEY) === 'dark')
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem(KEY, dark ? 'dark' : 'light')
  }, [dark])
  return [dark, setDark] as const
}
