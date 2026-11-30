import { useEffect, useState } from 'react'
import api, { errorMessage } from '../api/client.js'
import { Alert, Badge, Button, PageHeader, fieldClass } from '../components/ui.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { P } from '../utils/permissions.js'

const statuses = ['Present', 'Absent', 'Leave', 'HalfDay']
const todayStr = () => new Date().toLocaleDateString('en-CA') // yyyy-mm-dd in local time

export default function Attendance() {
  const { can } = useAuth()
  const canMark = can(P.ATTENDANCE_MARK) // without it the page is read-only
  const [date, setDate] = useState(todayStr())
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')

  async function load() {
    try {
      const { data } = await api.get('/attendance', { params: { date } })
      setRows(data)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  useEffect(() => {
    load()
  }, [date])

  // Save one employee's status, then reload the list.
  async function mark(row, status) {
    setError('')
    try {
      await api.post('/attendance', { employeeId: row.employeeId, date, status })
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  // Mark everyone who is still unmarked as Present.
  async function markAllPresent() {
    setError('')
    try {
      await Promise.all(
        rows.filter((r) => r.status === 'Not Marked').map((r) => api.post('/attendance', { employeeId: r.employeeId, date, status: 'Present' })),
      )
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <>
      <PageHeader title="Attendance">
        <input type="date" className={`${fieldClass}`} value={date} onChange={(e) => setDate(e.target.value)} />
        {canMark ? (
          <Button variant="success" onClick={markAllPresent}>Mark all present</Button>
        ) : (
          <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-medium text-slate-600">👁 View only</span>
        )}
      </PageHeader>
      <Alert message={error} />

      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.employeeId} className="card-hover flex flex-col gap-3 rounded-xl bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="font-medium">{r.employeeName}</div>
              <Badge text={r.status} />
            </div>
            {canMark && (
            <div className="grid grid-cols-4 gap-2 sm:flex">
              {statuses.map((s) => (
                <button
                  key={s}
                  onClick={() => mark(r, s)}
                  className={`rounded-lg px-2 py-1.5 text-xs font-medium sm:px-3 ${
                    r.status === s ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            )}
          </div>
        ))}
      </div>
      {rows.length === 0 && !error && <p className="text-slate-500">No active employees.</p>}
    </>
  )
}
