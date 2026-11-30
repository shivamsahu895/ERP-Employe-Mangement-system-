import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api, { errorMessage } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useRealtime } from '../context/RealtimeContext.jsx'
import TypingText from '../components/TypingText.jsx'
import CountUp from '../components/CountUp.jsx'
import { Alert, money } from '../components/ui.jsx'
import { roleLabel, timeAgo, timeOfDay } from '../utils/format.js'
import { P } from '../utils/permissions.js'

// Sub-titles that rotate under the greeting every 3.5 seconds.
const taglines = [
  'Welcome back to your ERP control center.',
  "Here's what is happening in your company today.",
  'Manage people, attendance and payroll in one place.',
  "Let's make today productive! 🚀",
]

// to = page to open on click, or null when the user has no right to that page.
function StatCard({ label, value, icon, delay, to, format }) {
  const Tag = to ? Link : 'div'
  return (
    <Tag
      to={to || undefined}
      tabIndex={to ? undefined : -1}
      className="card-fx group block animate-fade-up rounded-xl bg-white p-5 shadow-sm"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-center justify-between">
        <div className="text-sm text-slate-500">{label}</div>
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-50 text-xl transition group-hover:scale-110 group-hover:bg-brand-100">{icon}</span>
      </div>
      <div className="mt-1 text-3xl font-bold text-brand-900">
        <CountUp value={value} format={format} />
      </div>
      {/* "View →" – the arrow slides right on hover (only when there is a page to open) */}
      {to && (
        <div className="mt-2 flex items-center gap-1 text-xs font-semibold text-brand-700 opacity-60 transition group-hover:opacity-100">
          View details
          <span className="inline-block transition-transform duration-300 group-hover:translate-x-1.5">→</span>
        </div>
      )}
    </Tag>
  )
}

export default function Dashboard() {
  const { user, can } = useAuth()
  const { notifications, onlineUsers } = useRealtime()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [typed, setTyped] = useState(false) // has the greeting finished typing?
  const [line, setLine] = useState(0)
  const canStats = can(P.DASHBOARD_VIEW) // the greeting is for everyone, the numbers need this right

  useEffect(() => {
    if (!canStats) return
    api.get('/dashboard/summary')
      .then((res) => setData(res.data))
      .catch((err) => setError(errorMessage(err)))
  }, [canStats])

  // A stat card only links to a page the user may open.
  const linkIf = (perm, to) => (can(perm) ? to : null)

  // Rotate the tagline.
  useEffect(() => {
    const timer = setInterval(() => setLine((l) => (l + 1) % taglines.length), 3500)
    return () => clearInterval(timer)
  }, [])

  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const max = Math.max(1, ...(data?.employeesByDepartment.map((d) => d.count) || [1]))

  return (
    <>
      {/* ===== Animated welcome banner ===== */}
      <section className="relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-r from-brand-950 via-brand-800 to-brand-600 p-6 text-white shadow-lg sm:p-10">
        {/* Floating decorative circles */}
        <div className="absolute -right-10 -top-10 h-48 w-48 animate-float rounded-full bg-white/10" />
        <div className="absolute -bottom-16 right-24 h-40 w-40 animate-float rounded-full bg-white/5" style={{ animationDelay: '1.5s' }} />

        <p className="relative animate-fade-up text-sm text-brand-200">
          {timeOfDay()} · {today}
        </p>

        <h1 className="relative mt-2 text-2xl font-extrabold leading-tight sm:text-4xl">
          <span className="mr-2 inline-block origin-[70%_70%] animate-wave">👋</span>
          <TypingText text={`Hello ${user.fullName}`} onDone={() => setTyped(true)} />
        </h1>

        {/* "(System Master)" appears after the name has finished typing */}
        <div className={`relative mt-3 transition-all duration-700 ${typed ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'}`}>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1 text-sm font-bold tracking-wide text-brand-900 shadow">
            ★ ({roleLabel(user.role)})
          </span>
        </div>

        {/* key={line} restarts the fade animation every time the text changes */}
        <p key={line} className="relative mt-4 h-6 animate-fade-up text-brand-100 sm:text-lg">
          {taglines[line]}
        </p>
      </section>

      <Alert message={error} />

      {/* No dashboard right: friendly message instead of the statistics */}
      {!canStats && (
        <div className="animate-fade-up rounded-xl bg-white p-6 text-center shadow-sm">
          <p className="text-lg font-semibold text-brand-900">Welcome to ERP.hub 👋</p>
          <p className="mt-1 text-sm text-slate-500">
            Your account does not have access to the dashboard statistics. Use the ☰ menu to open the screens you are allowed to use.
          </p>
        </div>
      )}

      {canStats && !data && !error && <p className="text-slate-500">Loading...</p>}

      {canStats && data && (
        <>
          {/* 1 column on phones, 2 on tablets, 4 on desktop */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Total Employees" value={data.totalEmployees} icon="👥" delay={0} to={linkIf(P.EMPLOYEES_VIEW, '/employees')} />
            <StatCard label="Departments" value={data.totalDepartments} icon="🏢" delay={100} to={linkIf(P.DEPARTMENTS_VIEW, '/departments')} />
            <StatCard label="Present Today" value={data.presentToday} icon="✅" delay={200} to={linkIf(P.ATTENDANCE_VIEW, '/attendance')} />
            <StatCard label="Absent Today" value={data.absentToday} icon="❌" delay={300} to={linkIf(P.ATTENDANCE_VIEW, '/attendance')} />
          </div>

          {/* ===== "Needs your attention" strip (each item only with the matching right) ===== */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { show: true, icon: '🌴', label: 'On leave today', value: data.onLeaveToday, to: linkIf(P.LEAVE_VIEW, '/leave?tab=calendar') },
              { show: data.pendingLeaveApprovals !== null, icon: '📝', label: 'Leave requests to approve', value: data.pendingLeaveApprovals, to: '/leave?tab=approvals', alert: data.pendingLeaveApprovals > 0 },
              { show: data.myOpenTasks !== null, icon: '📋', label: 'My open tasks', value: data.myOpenTasks, to: '/tasks' },
              { show: data.myOverdueTasks !== null, icon: '⏰', label: 'My overdue tasks', value: data.myOverdueTasks, to: '/tasks', alert: data.myOverdueTasks > 0 },
            ].filter((w) => w.show).map((w, i) => {
              const Tag = w.to ? Link : 'div'
              return (
                <Tag key={w.label} to={w.to || undefined}
                  className={`card-hover flex animate-fade-up items-center gap-3 rounded-xl p-4 shadow-sm ${w.alert ? 'bg-amber-50 ring-1 ring-amber-200' : 'bg-white'}`}
                  style={{ animationDelay: `${350 + i * 60}ms` }}>
                  <span className="text-2xl">{w.icon}</span>
                  <span className="flex-1 text-sm text-slate-600">{w.label}</span>
                  <span className={`text-2xl font-bold ${w.alert ? 'text-amber-700' : 'text-brand-900'}`}>{w.value}</span>
                </Tag>
              )
            })}
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <div tabIndex={-1} className="card-fx card-fx-dark animate-fade-up rounded-xl bg-brand-900 p-5 text-white shadow-sm" style={{ animationDelay: '400ms' }}>
              <h2 className="mb-3 font-semibold text-brand-200">Payroll this month</h2>
              {/* payrollThisMonth is null when the user has no salary right */}
              {data.payrollThisMonth === null ? (
                <p className="text-sm text-brand-200">🔒 Hidden – you don't have access to salary data.</p>
              ) : (
                <>
                  <div className="text-3xl font-bold">
                    <CountUp value={data.payrollThisMonth} format={money} />
                  </div>
                  <p className="mt-1 text-sm text-brand-300">Total net salary generated for the current month.</p>
                </>
              )}
              <h3 className="mt-5 mb-2 text-sm font-semibold text-brand-200">Online now ({onlineUsers.length})</h3>
              <div className="flex flex-wrap gap-2">
                {onlineUsers.map((u) => (
                  <span key={u.id} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" /> {u.fullName}
                  </span>
                ))}
              </div>
            </div>

            <div tabIndex={-1} className="card-fx animate-fade-up rounded-xl bg-white p-5 shadow-sm" style={{ animationDelay: '500ms' }}>
              <h2 className="mb-3 font-semibold text-brand-900">Employees by department</h2>
              <div className="space-y-3">
                {data.employeesByDepartment.map((d) => (
                  <div key={d.department}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span>{d.department}</span>
                      <span className="font-medium">{d.count}</span>
                    </div>
                    <div className="h-2 rounded bg-brand-50">
                      <div className="h-2 rounded bg-brand-700 transition-all duration-1000" style={{ width: `${(d.count / max) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div tabIndex={-1} className="card-fx animate-fade-up rounded-xl bg-white p-5 shadow-sm" style={{ animationDelay: '600ms' }}>
              <h2 className="mb-3 font-semibold text-brand-900">Recent activity</h2>
              {notifications.length === 0 && <p className="text-sm text-slate-500">No activity yet.</p>}
              <ul className="space-y-3">
                {notifications.slice(0, 5).map((n) => (
                  <li key={n.id} className="flex gap-3 text-sm">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" />
                    <div>
                      <div className="font-medium text-brand-900">{n.title}</div>
                      <div className="text-slate-500">{n.message}</div>
                      <div className="text-xs text-slate-400">{timeAgo(n.createdAt)}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </>
  )
}
