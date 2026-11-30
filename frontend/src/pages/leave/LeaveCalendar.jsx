import { useEffect, useState } from 'react'
import api, { errorMessage } from '../../api/client.js'
import { Alert, Button, Empty } from '../../components/ui.jsx'
import { initials } from '../../utils/format.js'
import { dateRange, days } from './leaveUtils.js'

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const key = (d) => d.toLocaleDateString('en-CA') // yyyy-mm-dd

// "Team calendar" tab: who is away on which day (approved = solid, pending = dashed outline).
export default function LeaveCalendar() {
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setRows(null)
    api.get('/leave/calendar', { params: { month: month.getMonth() + 1, year: month.getFullYear() } })
      .then(({ data }) => setRows(data))
      .catch((err) => setError(errorMessage(err)))
  }, [month])

  const move = (n) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1))

  // Build the grid: leading blanks so the 1st lands on its weekday (Monday first).
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const lead = (month.getDay() + 6) % 7
  const cells = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))]

  // Which requests cover a given day (leave is only on weekdays).
  const onDay = (d) => {
    const k = key(d)
    const weekend = d.getDay() === 0 || d.getDay() === 6
    return weekend ? [] : (rows || []).filter((r) => r.startDate.slice(0, 10) <= k && r.endDate.slice(0, 10) >= k)
  }
  const todayKey = key(new Date())

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <Button variant="secondary" onClick={() => move(-1)} aria-label="Previous month">‹ Prev</Button>
        <h2 className="text-lg font-semibold text-brand-900">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
        <Button variant="secondary" onClick={() => move(1)} aria-label="Next month">Next ›</Button>
      </div>
      <Alert message={error} />
      <div className="mb-3 flex gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-brand-700" /> Approved</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border-2 border-dashed border-brand-500" /> Pending</span>
      </div>

      {/* Desktop/tablet: month grid */}
      <div className="hidden overflow-hidden rounded-xl bg-white shadow-sm md:block">
        <div className="grid grid-cols-7 border-b bg-slate-50 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
          {weekdays.map((w) => <div key={w} className="py-2">{w}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((d, i) => {
            if (!d) return <div key={`b${i}`} className="min-h-24 border-b border-r bg-slate-50/50" />
            const list = onDay(d)
            const weekend = d.getDay() === 0 || d.getDay() === 6
            return (
              <div key={key(d)} className={`min-h-24 border-b border-r p-1.5 ${weekend ? 'bg-slate-50' : ''}`}>
                <div className={`mb-1 flex h-6 w-6 items-center justify-center rounded-full text-xs ${key(d) === todayKey ? 'bg-brand-700 font-bold text-white' : 'text-slate-500'}`}>
                  {d.getDate()}
                </div>
                <div className="space-y-1">
                  {list.slice(0, 3).map((r) => (
                    <div key={r.id} title={`${r.employeeName} – ${r.leaveType} (${r.status})`}
                      className={`truncate rounded px-1.5 py-0.5 text-[11px] font-medium ${r.status === 'Approved' ? 'bg-brand-700 text-white' : 'border border-dashed border-brand-500 text-brand-800'}`}>
                      {r.employeeName}
                    </div>
                  ))}
                  {list.length > 3 && <div className="text-[11px] text-slate-500">+{list.length - 3} more</div>}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Phones: simple list */}
      <div className="space-y-2 md:hidden">
        {rows && rows.length === 0 && <Empty icon="🗓️" title="Nobody is on leave this month" />}
        {(rows || []).map((r) => (
          <div key={r.id} className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-sm">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${r.status === 'Approved' ? 'bg-brand-700 text-white' : 'border-2 border-dashed border-brand-500 text-brand-800'}`}>
              {initials(r.employeeName)}
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{r.employeeName} <span className="font-normal text-slate-500">· {r.status}</span></div>
              <div className="text-xs text-slate-500">{r.leaveType} · {dateRange(r)} · {days(r.days)}</div>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
