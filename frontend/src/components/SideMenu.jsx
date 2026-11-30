import { useEffect, useRef, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useRealtime } from '../context/RealtimeContext.jsx'
import { themes, useTheme } from '../context/ThemeContext.jsx'
import Icon from './Icon.jsx'
import { initials, roleLabel } from '../utils/format.js'
import { P } from '../utils/permissions.js'

// Menu structure. "keywords" make the menu search smarter (e.g. "payroll" finds Salary).
// "perm" = the right needed to SEE the item. Items without perm are shown to everyone.
const sections = [
  {
    id: 'main',
    title: 'Main',
    items: [{ to: '/', label: 'Dashboard', icon: 'home', hint: 'Overview & insights', keywords: 'home overview stats' }],
  },
  {
    id: 'people',
    title: 'People Management',
    items: [
      { to: '/employees', label: 'Employees', icon: 'users', hint: 'Profiles, salaries, status', keywords: 'staff people workers', perm: P.EMPLOYEES_VIEW },
      { to: '/departments', label: 'Departments', icon: 'building', hint: 'Teams & structure', keywords: 'teams units', perm: P.DEPARTMENTS_VIEW },
    ],
  },
  {
    id: 'ops',
    title: 'Operations',
    items: [
      { to: '/attendance', label: 'Attendance', icon: 'calendar', hint: 'Daily presence tracking', keywords: 'present absent leave', perm: P.ATTENDANCE_VIEW },
      { to: '/salary', label: 'Salary & Payroll', icon: 'money', hint: 'Monthly payroll', keywords: 'payroll pay wages', perm: P.SALARY_VIEW },
    ],
  },
  {
    id: 'work',
    title: 'Work',
    items: [
      { to: '/leave', label: 'Leave', icon: 'leave', hint: 'Balance, requests, approvals', keywords: 'holiday vacation absence time off', perm: P.LEAVE_VIEW },
      { to: '/tasks', label: 'Tasks', icon: 'tasks', hint: 'Board, assignments, due dates', keywords: 'todo kanban work assignment', perm: P.TASKS_VIEW },
      { to: '/documents', label: 'Documents', icon: 'document', hint: 'Policies, contracts, my files', keywords: 'files pdf upload policy contract payslip certificate', perm: [P.DOCUMENTS_VIEW, P.DOCUMENTS_MANAGE] },
    ],
  },
  {
    id: 'insights',
    title: 'Insights',
    items: [
      { to: '/reports', label: 'Reports & Analytics', icon: 'chart', hint: 'Charts, KPIs, exports', keywords: 'analytics charts statistics export csv', perm: P.REPORTS_VIEW },
      { action: 'ai', to: '#ai', label: 'AI Assistant', icon: 'sparkles', hint: 'Ask questions about your data', keywords: 'ai claude chatbot help question assistant', perm: P.AI_USE },
    ],
  },
  {
    id: 'comm',
    title: 'Communication',
    items: [
      { to: '/notifications', label: 'Notifications', icon: 'bell', hint: 'All your alerts', keywords: 'alerts inbox messages', badge: 'notifications' },
      { to: '/chat', label: 'Team Chat', icon: 'chat', hint: 'Live company chat', keywords: 'message talk', badge: 'chat', perm: P.CHAT_USE },
    ],
  },
  {
    id: 'admin',
    title: 'Administration',
    items: [
      { to: '/admin', label: 'Admin Panel', icon: 'shield', hint: 'Users, roles, rights, announcements', keywords: 'users roles rights permissions settings rbac', tag: 'Admin', perm: P.ADMIN_PANEL },
    ],
  },
]

// Shortcut buttons at the top, like "Deals / Orders / Wishlist" in a shopping app.
// Only the first 4 the user is allowed to use are shown.
const quickActions = [
  { action: 'ai', label: 'Ask AI', icon: 'sparkles', perm: P.AI_USE },
  { to: '/leave?action=apply', label: 'Apply leave', icon: 'leave', perm: P.LEAVE_APPLY },
  { to: '/tasks?action=new', label: 'New task', icon: 'plus', perm: P.TASKS_CREATE },
  { to: '/employees?action=new', label: 'Add employee', icon: 'users', perm: P.EMPLOYEES_CREATE },
  { to: '/attendance', label: 'Attendance', icon: 'calendar', perm: P.ATTENDANCE_VIEW },
  { to: '/tasks', label: 'My tasks', icon: 'tasks', perm: P.TASKS_VIEW },
  { to: '/reports', label: 'Reports', icon: 'chart', perm: P.REPORTS_VIEW },
  { to: '/chat', label: 'Chat', icon: 'chat', perm: P.CHAT_USE },
]

export default function SideMenu({ open, onClose, onOpenAi }) {
  const { user, logout, can } = useAuth()
  const { unreadChat, unread, status } = useRealtime()
  const { theme, setTheme } = useTheme()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState({}) // { people: true } = that section is folded
  const searchRef = useRef(null)

  // When the menu opens: clear the search and put the cursor in it (after the slide animation).
  useEffect(() => {
    if (!open) return
    setQuery('')
    const t = setTimeout(() => searchRef.current?.focus({ preventScroll: true }), 300)
    return () => clearTimeout(t)
  }, [open])

  // Keep only the items this user has rights for, and drop sections that end up empty.
  const allowed = (item) => !item.perm || can(...[].concat(item.perm)) // perm may be one right or a list
  const visibleSections = sections
    .map((s) => ({ ...s, items: s.items.filter(allowed) }))
    .filter((s) => s.items.length > 0)
  const visibleActions = quickActions.filter(allowed).slice(0, 4)

  // Search: show matching items from every section in one flat list.
  const q = query.trim().toLowerCase()
  const results = q
    ? visibleSections.flatMap((s) => s.items).filter((i) => `${i.label} ${i.hint} ${i.keywords}`.toLowerCase().includes(q))
    : null

  const toggle = (id) => setCollapsed((c) => ({ ...c, [id]: !c[id] }))

  function handleLogout() {
    onClose()
    logout()
    navigate('/login')
  }

  // One menu row: icon, label + hint, badge, chevron. The active page gets a coloured bar on the left.
  const renderItem = (item) => item.action === 'ai' ? (
    // Not a page: opens the AI assistant panel.
    <button key="ai" onClick={onOpenAi} className="group relative flex w-full items-center gap-3 rounded-lg py-2.5 pl-4 pr-3 text-left text-slate-700 transition-colors hover:bg-slate-100">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-brand-700 to-brand-500 text-white">
        <Icon name="sparkles" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{item.label}</span>
        <span className="block truncate text-xs text-slate-500">{item.hint}</span>
      </span>
      <span className="rounded border border-brand-200 bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-700">New</span>
    </button>
  ) : (
    <NavLink
      key={item.to}
      to={item.to}
      end={item.to === '/'}
      onClick={onClose}
      className={({ isActive }) =>
        `group relative flex items-center gap-3 rounded-lg py-2.5 pl-4 pr-3 transition-colors ${
          isActive ? 'bg-brand-50 text-brand-900' : 'text-slate-700 hover:bg-slate-100'
        }`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-brand-700" />}
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
              isActive ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600 group-hover:bg-white group-hover:text-brand-700'
            }`}
          >
            <Icon name={item.icon} />
          </span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-sm ${isActive ? 'font-semibold' : 'font-medium'}`}>{item.label}</span>
            <span className="block truncate text-xs text-slate-500">{item.hint}</span>
          </span>
          {item.badge === 'chat' && unreadChat > 0 && (
            <span className="rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white">{unreadChat}</span>
          )}
          {item.badge === 'notifications' && unread > 0 && (
            <span className="rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white">{unread}</span>
          )}
          {item.tag && (
            <span className="rounded border border-brand-200 bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-700">
              {item.tag}
            </span>
          )}
          <Icon name="chevronRight" className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" />
        </>
      )}
    </NavLink>
  )

  return (
    <>
      {/* Dark overlay; clicking it closes the menu */}
      <div
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] transition-opacity duration-300 ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Main menu"
        aria-hidden={!open}
        inert={!open}
        className={`fixed inset-y-0 left-0 z-50 flex w-[22rem] max-w-[88vw] flex-col bg-white shadow-2xl transition-transform duration-300 ease-out ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* ===== Profile header ===== */}
        <div className="relative bg-linear-to-br from-brand-950 via-brand-900 to-brand-700 px-5 pb-5 pt-4 text-white">
          <button
            onClick={onClose}
            className="absolute right-3 top-3 rounded-full p-1.5 text-white/80 transition hover:bg-white/10 hover:text-white"
            aria-label="Close menu"
          >
            <Icon name="close" className="h-5 w-5" strokeWidth={2} />
          </button>

          <div className="flex items-center gap-3">
            <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-base font-bold text-brand-900 ring-2 ring-white/40">
              {initials(user.fullName)}
              <span
                className={`absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-brand-900 ${status === 'connected' ? 'bg-emerald-400' : 'bg-slate-400'}`}
                title={status === 'connected' ? 'Online' : 'Offline'}
              />
            </span>
            <div className="min-w-0 pr-6">
              <div className="text-xs text-brand-200">Hello,</div>
              <div className="truncate text-lg font-bold leading-tight">{user.fullName}</div>
              <span className="mt-1 inline-block rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ring-1 ring-white/25">
                {roleLabel(user.role)}
              </span>
            </div>
          </div>

          {/* Menu search */}
          <label className="relative mt-4 block">
            <span className="sr-only">Search the menu</span>
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search menu..."
              className="h-10 w-full rounded-lg bg-white pl-9 pr-3 text-sm text-slate-800 outline-none ring-brand-300 placeholder:text-slate-400 focus:ring-4"
            />
          </label>
        </div>

        {/* ===== Scrollable body ===== */}
        {/* key restarts the entrance animation each time the menu opens */}
        <div key={String(open)} className="flex-1 overflow-y-auto px-3 py-3">
          {results ? (
            // ---- Search results ----
            <div>
              <div className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                {results.length} result{results.length === 1 ? '' : 's'}
              </div>
              {results.length === 0 ? (
                <p className="px-2 py-6 text-center text-sm text-slate-500">No menu item matches “{query}”.</p>
              ) : (
                <div className="space-y-0.5">{results.map(renderItem)}</div>
              )}
            </div>
          ) : (
            <>
              {/* ---- Quick actions ---- */}
              {visibleActions.length > 0 && (
              <div className="mb-3 grid animate-fade-up grid-cols-4 gap-2">
                {visibleActions.map((a) => {
                  // a.action = 'ai' opens the AI panel; everything else is a link.
                  const Tag = a.action ? 'button' : NavLink
                  return (
                    <Tag
                      key={a.label}
                      {...(a.action ? { onClick: onOpenAi } : { to: a.to, onClick: onClose })}
                      className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200 px-1 py-2.5 text-center text-[11px] font-medium text-slate-600 transition hover:-translate-y-0.5 hover:border-brand-300 hover:text-brand-800 hover:shadow-md"
                    >
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                        <Icon name={a.icon} className="h-4 w-4" strokeWidth={2} />
                      </span>
                      {a.label}
                    </Tag>
                  )
                })}
              </div>
              )}

              {/* ---- Collapsible sections ---- */}
              {visibleSections.map((s, i) => (
                <section key={s.id} className="animate-fade-up border-t border-slate-100 py-2" style={{ animationDelay: `${60 + i * 50}ms` }}>
                  <button
                    onClick={() => toggle(s.id)}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-600"
                    aria-expanded={!collapsed[s.id]}
                  >
                    {s.title}
                    <Icon name="chevronDown" className={`h-4 w-4 transition-transform duration-200 ${collapsed[s.id] ? '-rotate-90' : ''}`} />
                  </button>
                  {/* grid-rows 1fr <-> 0fr animates the height smoothly */}
                  <div className={`grid transition-[grid-template-rows] duration-300 ${collapsed[s.id] ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'}`}>
                    <div className="space-y-0.5 overflow-hidden">{s.items.map(renderItem)}</div>
                  </div>
                </section>
              ))}

              {/* ---- Appearance (theme) ---- */}
              <section className="animate-fade-up border-t border-slate-100 py-2" style={{ animationDelay: '320ms' }}>
                <div className="flex items-center gap-2 px-2 py-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <Icon name="palette" className="h-4 w-4" /> Appearance
                </div>
                <div className="grid grid-cols-2 gap-2 px-1 pt-1">
                  {themes.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setTheme(t.id)}
                      aria-pressed={theme === t.id}
                      className={`relative overflow-hidden rounded-xl border-2 p-2 text-left text-xs font-medium transition ${
                        theme === t.id ? 'border-brand-700 text-brand-900' : 'border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {/* mini preview of the theme */}
                      <span className="mb-1.5 flex h-8 overflow-hidden rounded-md ring-1 ring-black/10">
                        <span className="w-2/5" style={{ background: t.swatch[0] }} />
                        <span className="flex-1" style={{ background: t.swatch[1] }} />
                      </span>
                      {t.name}
                      {theme === t.id && (
                        <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-brand-700 text-white">
                          <Icon name="check" className="h-3 w-3" strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>

        {/* ===== Fixed footer ===== */}
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">
          <button
            onClick={handleLogout}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700"
          >
            <Icon name="logout" className="h-4 w-4" strokeWidth={2} /> Sign out
          </button>
          <p className="mt-2 text-center text-[11px] text-slate-400">
            Signed in as <span className="font-medium">@{user.username}</span> · ERP.hub v1.0
          </p>
        </div>
      </aside>
    </>
  )
}
