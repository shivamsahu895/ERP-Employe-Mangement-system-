// Small reusable pieces so pages stay short.

// fieldClass = look of an input WITHOUT a width (for compact filters next to each other).
// inputClass = the same, full width (for forms).
export const fieldClass =
  'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200'
export const inputClass = `w-full ${fieldClass}`

export function Field({ label, children }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-600">{label}</span>
      {children}
    </label>
  )
}

export function Button({ variant = 'primary', className = '', ...props }) {
  const styles = {
    primary: 'bg-brand-700 text-white hover:bg-brand-800',
    secondary: 'bg-slate-200 text-slate-700 hover:bg-slate-300',
    danger: 'bg-red-600 text-white hover:bg-red-700',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700',
  }
  return (
    <button
      className={`rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50 ${styles[variant]} ${className}`}
      {...props}
    />
  )
}

export function PageHeader({ title, children }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">{title}</h1>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

export function Alert({ message }) {
  if (!message) return null
  return <div className="mb-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{message}</div>
}

// `text` picks the colour, `label` (optional) is what is shown.
export function Badge({ text, label }) {
  const colors = {
    Admin: 'bg-brand-900 text-white',
    HR: 'bg-brand-100 text-brand-800',
    Employee: 'bg-slate-100 text-slate-600',
    Active: 'bg-emerald-100 text-emerald-700',
    Paid: 'bg-emerald-100 text-emerald-700',
    Present: 'bg-emerald-100 text-emerald-700',
    Inactive: 'bg-slate-200 text-slate-600',
    Pending: 'bg-amber-100 text-amber-700',
    HalfDay: 'bg-amber-100 text-amber-700',
    Leave: 'bg-sky-100 text-sky-700',
    Absent: 'bg-red-100 text-red-700',
    // leave requests
    Approved: 'bg-emerald-100 text-emerald-700',
    Rejected: 'bg-red-100 text-red-700',
    Cancelled: 'bg-slate-200 text-slate-500',
    // task priorities
    Low: 'bg-slate-100 text-slate-600',
    Medium: 'bg-sky-100 text-sky-700',
    High: 'bg-amber-100 text-amber-800',
    Urgent: 'bg-red-100 text-red-700',
    Overdue: 'bg-red-600 text-white',
  }
  return (
    <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${colors[text] || 'bg-slate-100 text-slate-500'}`}>
      {label || text}
    </span>
  )
}

export const money = (n) => Number(n).toLocaleString('en-IN', { style: 'currency', currency: 'INR' })

// Tab bar used by Leave and Admin pages. tabs = [{ id, label, count? }]
export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={active === t.id}
          onClick={() => onChange(t.id)}
          className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
            active === t.id ? 'border-brand-700 text-brand-900' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          {t.label}
          {t.count > 0 && <span className="rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

// Grey box shown when a list is empty.
export function Empty({ icon = '📭', title, text }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white/60 px-6 py-10 text-center">
      <div className="text-3xl">{icon}</div>
      <div className="mt-2 font-semibold text-slate-700">{title}</div>
      {text && <div className="mt-1 text-sm text-slate-500">{text}</div>}
    </div>
  )
}
