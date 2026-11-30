import { useEffect, useRef, useState } from 'react'
import { Link, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useRealtime } from '../context/RealtimeContext.jsx'
import NotificationBell from '../components/NotificationBell.jsx'
import Toasts from '../components/Toasts.jsx'
import ThemeSwitcher from '../components/ThemeSwitcher.jsx'
import SideMenu from '../components/SideMenu.jsx'
import Icon from '../components/Icon.jsx'
import AiAssistant from '../components/ai/AiAssistant.jsx'
import { useAi } from '../context/AiContext.jsx'
import { firstName, roleLabel } from '../utils/format.js'
import { P } from '../utils/permissions.js'

export default function MainLayout() {
  const { user, can } = useAuth()
  const { unreadChat } = useRealtime()
  const ai = useAi()
  const [open, setOpen] = useState(false) // is the side menu open?
  const menuButtonRef = useRef(null)
  const wasOpen = useRef(false)

  // While the menu is open: Escape closes it, and the page behind cannot scroll.
  // When it closes, put keyboard focus back on the ☰ button.
  useEffect(() => {
    if (open) {
      wasOpen.current = true
      const onKey = (e) => e.key === 'Escape' && setOpen(false)
      document.addEventListener('keydown', onKey)
      // Hiding the scrollbar makes the page wider and everything jumps sideways,
      // so fill its space with padding of the same width.
      const scrollbar = window.innerWidth - document.documentElement.clientWidth
      document.body.style.overflow = 'hidden'
      document.body.style.paddingRight = `${scrollbar}px`
      return () => {
        document.removeEventListener('keydown', onKey)
        document.body.style.overflow = ''
        document.body.style.paddingRight = ''
      }
    }
    if (wasOpen.current) menuButtonRef.current?.focus()
  }, [open])

  return (
    <div className="flex min-h-screen flex-col">
      {/* ===== Header: ☰ hamburger, logo, theme, bell, chat, account ===== */}
      <header className="sticky top-0 z-30 text-white shadow-md">
        <div className="flex items-center gap-1 bg-brand-950 px-2 py-2 sm:gap-3 sm:px-4">
          {/* Amazon-style hamburger: the only way to open the menu */}
          <button
            ref={menuButtonRef}
            onClick={() => setOpen(true)}
            className="rounded-md p-2 hover:outline hover:outline-1 hover:outline-white"
            aria-label="Open menu"
            aria-expanded={open}
          >
            <Icon name="menu" className="h-7 w-7" strokeWidth={2} />
          </button>

          <Link to="/" className="rounded-md px-2 py-1 hover:outline hover:outline-1 hover:outline-white">
            <span className="text-xl font-extrabold tracking-tight">ERP</span>
            <span className="text-xl font-light text-brand-300">.hub</span>
          </Link>

          <div className="flex-1" />

          {/* ✨ AI assistant (only with the "ai.use" right) */}
          {can(P.AI_USE) && (
            <button
              onClick={() => ai.setOpen(!ai.open)}
              className="flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1.5 text-sm font-medium ring-1 ring-white/25 transition hover:bg-white/20"
              aria-label="Open AI assistant"
              aria-expanded={ai.open}
            >
              <Icon name="sparkles" className="h-5 w-5" />
              <span className="hidden md:inline">Ask AI</span>
            </button>
          )}
          <ThemeSwitcher />
          <NotificationBell />

          {/* Chat icon only for users with the chat right */}
          {can(P.CHAT_USE) && (
            <Link to="/chat" className="relative rounded-md p-2 text-xl hover:outline hover:outline-1 hover:outline-white" aria-label="Team chat">
              💬
              {unreadChat > 0 && (
                <span key={unreadChat} className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 animate-pop items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">
                  {unreadChat}
                </span>
              )}
            </Link>
          )}

          {/* "Hello, Shivam / System Master" – like Amazon's "Hello, name / Account & Lists" */}
          <button onClick={() => setOpen(true)} className="hidden rounded-md px-2 py-1 text-left leading-tight hover:outline hover:outline-1 hover:outline-white sm:block">
            <span className="block text-xs text-brand-200">Hello, {firstName(user.fullName)}</span>
            <span className="block text-sm font-bold">{roleLabel(user.role)} ▾</span>
          </button>
        </div>
      </header>

      {/* ===== Side menu (slides in from the left) ===== */}
      <SideMenu open={open} onClose={() => setOpen(false)} onOpenAi={() => { setOpen(false); ai.setOpen(true) }} />
      {can(P.AI_USE) && <AiAssistant />}

      <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
        <Outlet />
      </main>

      <Toasts />
    </div>
  )
}
