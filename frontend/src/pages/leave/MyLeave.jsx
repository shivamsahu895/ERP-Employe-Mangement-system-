import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api, { errorMessage } from '../../api/client.js'
import { useAuth } from '../../context/AuthContext.jsx'
import { useRealtime } from '../../context/RealtimeContext.jsx'
import { Alert, Badge, Button, Empty } from '../../components/ui.jsx'
import { P } from '../../utils/permissions.js'
import ApplyLeaveModal from './ApplyLeaveModal.jsx'
import { dateRange, days } from './leaveUtils.js'

// "My leave" tab: balance per leave type + my requests.
export default function MyLeave() {
  const { can } = useAuth()
  const { showToast } = useRealtime()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [applying, setApplying] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()

  const load = useCallback(() => {
    api.get('/leave/my').then(({ data }) => setData(data)).catch((err) => setError(errorMessage(err)))
  }, [])
  useEffect(load, [load])

  // Side-menu quick action "Apply leave" opens /leave?action=apply
  useEffect(() => {
    if (searchParams.get('action') === 'apply' && data?.linked && can(P.LEAVE_APPLY)) {
      setApplying(true)
      searchParams.delete('action')
      setSearchParams(searchParams, { replace: true })
    }
  }, [searchParams, data, can, setSearchParams])

  async function cancel(r) {
    if (!window.confirm('Cancel this leave request?')) return
    try {
      await api.post(`/leave/requests/${r.id}/cancel`)
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  if (error) return <Alert message={error} />
  if (!data) return <p className="text-slate-500">Loading...</p>
  if (!data.linked)
    return <Empty icon="🔗" title="Your login is not linked to an employee record" text="Ask the administrator to link your account (Admin Panel → Users → Edit) to see your leave balance and apply for leave." />

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          Leave balance of <b className="text-slate-700">{data.employeeName}</b> for {data.year}
        </p>
        {can(P.LEAVE_APPLY) && <Button onClick={() => setApplying(true)}>+ Apply for leave</Button>}
      </div>

      {/* ===== Balance cards ===== */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data.balances.map((b) => {
          const usedPct = b.allowed > 0 ? Math.min(100, (b.used / b.allowed) * 100) : 0
          const pendingPct = b.allowed > 0 ? Math.min(100 - usedPct, (b.pending / b.allowed) * 100) : 0
          return (
            <div key={b.leaveTypeId} className="card-hover rounded-xl bg-white p-5 shadow-sm">
              <div className="text-sm text-slate-500">{b.leaveType}</div>
              <div className="mt-1 text-3xl font-bold text-brand-900">
                {b.isPaid ? Number(b.remaining) : '∞'}
                <span className="ml-1 text-sm font-medium text-slate-500">{b.isPaid ? 'days left' : 'unpaid'}</span>
              </div>
              {b.isPaid && (
                // Meter: used (dark) + pending (light) on a light track of the same colour
                <div className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full bg-brand-100" title={`${b.used} used, ${b.pending} pending of ${b.allowed}`}>
                  <div className="h-full rounded-l-full bg-brand-700" style={{ width: `${usedPct}%` }} />
                  <div className="h-full bg-brand-400" style={{ width: `${pendingPct}%` }} />
                </div>
              )}
              <div className="mt-2 text-xs text-slate-500">
                {Number(b.used)} used · {Number(b.pending)} pending{b.isPaid && ` · ${Number(b.allowed)} per year`}
              </div>
            </div>
          )
        })}
      </div>

      {/* ===== My requests ===== */}
      <h2 className="mb-3 text-lg font-semibold text-brand-900">My requests</h2>
      {data.requests.length === 0 ? (
        <Empty icon="🌴" title="No leave requests yet" text={can(P.LEAVE_APPLY) ? 'Click “Apply for leave” to request time off.' : undefined} />
      ) : (
        <div className="space-y-3">
          {data.requests.map((r) => (
            <div key={r.id} className="card-hover flex flex-col gap-2 rounded-xl bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-800">{r.leaveType}</span>
                  <Badge text={r.status} />
                  {!r.isPaid && <Badge text="Unpaid" />}
                </div>
                <div className="mt-0.5 text-sm text-slate-600">{dateRange(r)} · {days(r.days)}</div>
                {r.reason && <div className="text-xs text-slate-500">“{r.reason}”</div>}
                {r.reviewedByName && r.status !== 'Pending' && (
                  <div className="mt-1 text-xs text-slate-500">
                    {r.status} by {r.reviewedByName}{r.reviewComment && <> – “{r.reviewComment}”</>}
                  </div>
                )}
              </div>
              {r.status === 'Pending' && can(P.LEAVE_APPLY) && (
                <Button variant="secondary" onClick={() => cancel(r)}>Cancel request</Button>
              )}
            </div>
          ))}
        </div>
      )}

      <ApplyLeaveModal
        open={applying}
        balances={data.balances}
        onClose={() => setApplying(false)}
        onSaved={() => {
          setApplying(false)
          showToast('Leave requested', 'Your request was sent for approval', 'success')
          load()
        }}
      />
    </>
  )
}
