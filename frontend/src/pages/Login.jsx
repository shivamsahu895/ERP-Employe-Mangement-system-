import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { errorMessage } from '../api/client.js'
import ThemeSwitcher from '../components/ThemeSwitcher.jsx'

// Words that rotate in the brand panel headline.
const words = ['Employees', 'Departments', 'Attendance', 'Payroll', 'Teamwork']

const features = [
  { icon: '👥', title: 'Employee management', text: 'Profiles, departments and roles in one place' },
  { icon: '🗓️', title: 'Attendance tracking', text: 'Mark daily attendance in a single click' },
  { icon: '💰', title: 'Payroll', text: 'Monthly salaries with automatic deductions' },
  { icon: '💬', title: 'Live chat & alerts', text: 'Real-time team chat and notifications' },
]

// Small inline SVG icons (no icon library needed).
const Icon = {
  user: (
    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.5 20.1a7.5 7.5 0 0 1 15 0A17.9 17.9 0 0 1 12 21.75c-2.7 0-5.2-.6-7.5-1.65Z" />
  ),
  lock: (
    <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
  ),
  eye: (
    <>
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.04 12.32a1 1 0 0 1 0-.64C3.42 7.51 7.36 4.5 12 4.5c4.64 0 8.57 3 9.96 7.18.07.2.07.43 0 .64C20.58 16.49 16.64 19.5 12 19.5c-4.64 0-8.57-3-9.96-7.18Z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
    </>
  ),
  eyeOff: (
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.22A10.48 10.48 0 0 0 1.93 12C3.23 16.34 7.24 19.5 12 19.5c.99 0 1.95-.14 2.86-.4M6.23 6.23A10.45 10.45 0 0 1 12 4.5c4.76 0 8.77 3.16 10.07 7.5a10.52 10.52 0 0 1-4.29 5.77M6.23 6.23 3 3m3.23 3.23 3.65 3.65m7.89 7.89L21 21m-3.23-3.23-3.65-3.65m0 0a3 3 0 1 0-4.24-4.24m4.24 4.24L9.88 9.88" />
  ),
}

function SvgIcon({ name, className = 'h-5 w-5' }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" className={className} aria-hidden="true">
      {Icon[name]}
    </svg>
  )
}

// Read/write localStorage safely (it can be blocked in private windows).
const storage = {
  get: (key) => {
    try { return localStorage.getItem(key) } catch { return null }
  },
  set: (key, value) => {
    try {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
    } catch { /* ignore */ }
  },
}

export default function Login() {
  const { user, login } = useAuth()
  const navigate = useNavigate()

  const savedName = storage.get('rememberedUsername')
  const [username, setUsername] = useState(savedName || '')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(!!savedName)
  const [showPassword, setShowPassword] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const [error, setError] = useState('')
  const [shakeKey, setShakeKey] = useState(0) // changing this replays the shake animation
  const [loading, setLoading] = useState(false)
  const [word, setWord] = useState(0)

  // Rotate the headline word every 2.5 seconds.
  useEffect(() => {
    const timer = setInterval(() => setWord((w) => (w + 1) % words.length), 2500)
    return () => clearInterval(timer)
  }, [])

  // Already logged in? Skip the login page.
  if (user) return <Navigate to="/" replace />

  async function handleSubmit(e) {
    e.preventDefault() // stop the browser from reloading the page
    setError('')
    setLoading(true)
    try {
      await login(username.trim(), password)
      storage.set('rememberedUsername', remember ? username.trim() : null)
      navigate('/')
    } catch (err) {
      setError(errorMessage(err))
      setShakeKey((k) => k + 1)
      setPassword('')
    } finally {
      setLoading(false)
    }
  }

  // Show a warning when Caps Lock is on while typing the password.
  const checkCaps = (e) => setCapsLock(e.getModifierState?.('CapsLock') ?? false)

  const inputBase =
    'h-11 w-full rounded-lg border bg-white pl-10 text-[15px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-brand-600 focus:ring-4 focus:ring-brand-100'

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[1.1fr_1fr]">
      {/* ===== Left: animated brand panel (desktop only) ===== */}
      <aside className="relative hidden overflow-hidden bg-linear-to-br from-brand-950 via-brand-800 to-brand-600 bg-size-[200%_200%] p-12 text-white animate-gradient lg:flex lg:flex-col">
        {/* Floating shapes */}
        <div className="absolute -left-20 -top-20 h-72 w-72 animate-float rounded-full bg-white/10" />
        <div className="absolute -bottom-24 right-10 h-80 w-80 animate-float rounded-full bg-white/5" style={{ animationDelay: '2s' }} />
        <div className="absolute right-1/3 top-1/3 h-24 w-24 animate-float rounded-2xl bg-white/10 rotate-12" style={{ animationDelay: '1s' }} />

        <div className="relative animate-fade-up text-3xl font-extrabold tracking-tight">
          ERP<span className="font-light text-brand-300">.hub</span>
        </div>

        <div className="relative my-auto max-w-lg">
          <h2 className="animate-fade-up text-4xl font-bold leading-tight xl:text-5xl" style={{ animationDelay: '150ms' }}>
            The smart way to manage
            <br />
            <span key={word} className="inline-block animate-fade-up text-brand-200">
              {words[word]}.
            </span>
          </h2>
          <p className="mt-4 animate-fade-up text-lg text-brand-100" style={{ animationDelay: '300ms' }}>
            One dashboard for your people, attendance, payroll and team communication.
          </p>

          <ul className="mt-10 space-y-4">
            {features.map((f, i) => (
              <li key={f.title} className="flex animate-fade-up items-start gap-4" style={{ animationDelay: `${450 + i * 120}ms` }}>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-xl ring-1 ring-white/20 backdrop-blur">
                  {f.icon}
                </span>
                <div>
                  <div className="font-semibold">{f.title}</div>
                  <div className="text-sm text-brand-200">{f.text}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-sm text-brand-300">© {new Date().getFullYear()} ERP.hub · All rights reserved</p>
      </aside>

      {/* ===== Right: login form ===== */}
      <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-linear-to-br from-brand-950 via-brand-800 to-brand-600 bg-size-[200%_200%] px-4 py-10 animate-gradient lg:bg-none lg:bg-white">
        {/* Floating shapes on phones/tablets only */}
        <div className="absolute -right-16 -top-16 h-56 w-56 animate-float rounded-full bg-white/10 lg:hidden" />
        <div className="absolute -bottom-20 -left-10 h-64 w-64 animate-float rounded-full bg-white/5 lg:hidden" style={{ animationDelay: '2s' }} />

        {/* Theme picker in the top-right corner */}
        <ThemeSwitcher className="absolute right-3 top-3 z-10 text-white lg:text-brand-900" />

        <div className="relative w-full max-w-100 animate-fade-up rounded-2xl bg-white p-7 shadow-2xl sm:p-9 lg:p-0 lg:shadow-none">
          {/* Logo shown on phones/tablets (desktop shows it in the left panel) */}
          <div className="mb-6 text-center text-3xl font-extrabold tracking-tight text-brand-900 lg:hidden">
            ERP<span className="font-light text-brand-500">.hub</span>
          </div>

          <div className="mb-7">
            <h1 className="text-2xl font-bold text-brand-950">Welcome back 👋</h1>
            <p className="mt-1 text-sm text-slate-500">Sign in to your account to continue</p>
          </div>

          {error && (
            <div key={shakeKey} role="alert" className="mb-5 flex animate-shake items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
              <span>⚠️</span> {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Username */}
            <div className="animate-fade-up" style={{ animationDelay: '100ms' }}>
              <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-slate-700">
                Username
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">
                  <SvgIcon name="user" />
                </span>
                <input
                  id="username"
                  className={`${inputBase} border-slate-300 pr-3`}
                  placeholder="Enter your username"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoFocus={!savedName}
                />
              </div>
            </div>

            {/* Password with show / hide button */}
            <div className="animate-fade-up" style={{ animationDelay: '200ms' }}>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-700">
                Password
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">
                  <SvgIcon name="lock" />
                </span>
                <input
                  id="password"
                  // The only difference between hidden and visible: type="password" vs type="text"
                  type={showPassword ? 'text' : 'password'}
                  className={`${inputBase} border-slate-300 pr-11`}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyUp={checkCaps}
                  onKeyDown={checkCaps}
                  onBlur={() => setCapsLock(false)}
                  required
                  autoFocus={!!savedName}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-slate-500 transition hover:text-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  <SvgIcon name={showPassword ? 'eyeOff' : 'eye'} />
                </button>
              </div>
              {capsLock && <p className="mt-1.5 animate-fade-up text-xs font-medium text-amber-600">⇪ Caps Lock is on</p>}
            </div>

            <div className="flex animate-fade-up items-center justify-between text-sm" style={{ animationDelay: '300ms' }}>
              <label className="flex cursor-pointer items-center gap-2 text-slate-600">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-brand-700"
                />
                Remember username
              </label>
              <span className="cursor-help text-brand-700 hover:underline" title="Ask your administrator to reset it in the Admin Panel">
                Forgot password?
              </span>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex h-11 w-full animate-fade-up items-center justify-center gap-2 rounded-lg bg-brand-800 text-[15px] font-semibold text-white shadow-lg shadow-brand-800/25 transition hover:-translate-y-0.5 hover:bg-brand-900 hover:shadow-xl active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:translate-y-0"
              style={{ animationDelay: '400ms' }}
            >
              {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <p className="mt-8 animate-fade-up text-center text-xs text-slate-400" style={{ animationDelay: '500ms' }}>
            🔒 Protected with encrypted passwords and secure tokens
          </p>
        </div>
      </main>
    </div>
  )
}
