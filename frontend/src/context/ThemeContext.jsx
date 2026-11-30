import { createContext, useContext, useEffect, useState } from 'react'

// The available themes. "id" must match the [data-theme='...'] selector in index.css
// (the navy theme is the default, so it needs no selector).
export const themes = [
  { id: 'navy', name: 'Navy & White', swatch: ['#0f1d42', '#ffffff'] },
  { id: 'gold', name: 'Gold & Cream', swatch: ['#b08321', '#fffaf0'] },
]

const ThemeContext = createContext(null)

function savedTheme() {
  try {
    const t = localStorage.getItem('theme')
    return themes.some((x) => x.id === t) ? t : 'navy'
  } catch {
    return 'navy'
  }
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(savedTheme)

  // Whenever the theme changes: put it on <html data-theme="..."> and remember it.
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('theme', theme)
    } catch {
      /* private window: just don't remember */
    }
  }, [theme])

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>
}

export const useTheme = () => useContext(ThemeContext)
