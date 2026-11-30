import { useEffect, useRef, useState } from 'react'
import { themes, useTheme } from '../context/ThemeContext.jsx'

// Two coloured circles showing a theme's colours.
function Swatch({ colors, size = 'h-5 w-5' }) {
  return (
    <span className={`relative inline-flex ${size} shrink-0 overflow-hidden rounded-full ring-2 ring-white/70`}>
      <span className="h-full w-1/2" style={{ background: colors[0] }} />
      <span className="h-full w-1/2" style={{ background: colors[1] }} />
    </span>
  )
}

// variant="menu": a button that opens a small drop-down (used in the header and on the login page).
// variant="list": both options shown as rows (used inside the side panel).
export default function ThemeSwitcher({ variant = 'menu', className = '' }) {
  const { theme, setTheme } = useTheme()
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)
  const current = themes.find((t) => t.id === theme)

  useEffect(() => {
    if (!open) return
    const onClick = (e) => !boxRef.current?.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  if (variant === 'list') {
    return (
      <div className={className}>
        {themes.map((t) => (
          <button
            key={t.id}
            onClick={() => setTheme(t.id)}
            className={`flex w-full items-center gap-3 px-5 py-2.5 text-left text-sm ${theme === t.id ? 'bg-brand-50 font-semibold text-brand-800' : 'text-slate-700 hover:bg-slate-100'}`}
            aria-pressed={theme === t.id}
          >
            <Swatch colors={t.swatch} />
            <span className="flex-1">{t.name}</span>
            {theme === t.id && <span className="text-brand-700">✓</span>}
          </button>
        ))}
      </div>
    )
  }

  return (
    <div ref={boxRef} className={`relative ${className}`}>
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 rounded-md p-2 hover:outline hover:outline-1 hover:outline-current"
        aria-label={`Theme: ${current.name}. Change theme`}
        title="Change theme"
      >
        <Swatch colors={current.swatch} />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-52 animate-fade-up overflow-hidden rounded-xl bg-white py-1 text-slate-800 shadow-2xl">
          <div className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Theme</div>
          {themes.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setTheme(t.id)
                setOpen(false)
              }}
              className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-brand-50 ${theme === t.id ? 'font-semibold text-brand-800' : ''}`}
              aria-pressed={theme === t.id}
            >
              <Swatch colors={t.swatch} />
              <span className="flex-1">{t.name}</span>
              {theme === t.id && <span className="text-brand-700">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
