import { useCallback, useEffect, useState } from 'react'
import api, { errorMessage } from '../../api/client.js'
import { useAuth } from '../../context/AuthContext.jsx'
import { useRealtime } from '../../context/RealtimeContext.jsx'
import { Alert, Badge, Button, Empty, inputClass } from '../../components/ui.jsx'
import { P } from '../../utils/permissions.js'
import { timeAgo } from '../../utils/format.js'
import ApplyLeaveModal from './ApplyLeaveModal.jsx'
import { dateRange, days } from './leaveUtils.js'

const filters = ['Pending', 'Approved', 'Rejected', 'Cancelled', '']

// "Approvals" tab: everyone's requests; approve / reject (and cancel approved leave for managers).
export default function LeaveApprovals({ onChanged }) {
  const { can } = useAuth()
  const { showToast } = useRealtime()
  const [status, setStatus] = useState('Pending')
  const [rows, setRows] = useState(null)
  const [comments, setComments] = useState({}) // review comment per request id
  const [busy, setBusy] = useState(0)
  const [error, setError] = useState('')
  const [applying, setApplying] = useState(false)
  const canManage = can(P.LEAVE_MANAGE)
  const canApprove = can(P.LEAVE_APPROVE)

  const load = useCallback(() => {
    api.get('/leave/requests', { params: { status: status || undefined, year: new Date().getFullYear() } })
      .then(({ data }) => setRows(data))
      .catch((err) => setError(errorMessage(err)))
  }, [status])
  useEffect(load, [load])

  async function act(r, action) {
    if (action === 'cancel' && !window.confirm('Cancel this APPROVED leave? The attendance marks will be removed.')) return
    setBusy(r.id)
    setError('')
    try {
      await api.post(`/leave/requests/${r.id}/${action}`, action === 'cancel' ? undefined : { comment: comments[r.id] || '' })
      showToast(`Leave ${action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'cancelled'}`, `${r.employeeName} – ${days(r.days)}`, action === 'approve' ? 'success' : 'info')
      load()
      onChanged?.()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(0)
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1">
          {filters.map((f) => (
            <button key={f || 'all'} onClick={() => setStatus(f)}
              className={`rounded-full px-3 py-1 text-sm ${status === f ? 'bg-brand-700 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>
              {f || 'All'}
            </button>
          ))}
        </div>
        {canManage && <Button onClick={() => setApplying(true)}>+ Apply for an employee</Button>}
      </div>
      <Alert message={error} />

      {!rows ? <p className="text-slate-500">Loading...</p> : rows.length === 0 ? (
        <Empty icon="✅" title={status === 'Pending' ? 'Nothing waiting for approval' : 'No requests'} text="New requests appear here instantly." />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map((r) => (
            <div key={r.id} className="card-hover rounded-xl bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-800">{r.employeeName}</div>
                  <div className="text-xs text-slate-500">{r.department} · applied {timeAgo(r.appliedAt)}{r.appliedByName && ` by ${r.appliedByName}`}</div>
                </div>
                <Badge text={r.status} />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium text-brand-900">{r.leaveType}</span>
                {!r.isPaid && <Badge text="Unpaid" />}
                <span className="text-slate-600">{dateRange(r)} · <b>{days(r.days)}</b></span>
              </div>
              {r.reason && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">“{r.reason}”</p>}
              {r.reviewedByName && r.status !== 'Pending' && (
                <p className="mt-2 text-xs text-slate-500">{r.status} by {r.reviewedByName}{r.reviewComment && ` – “${r.reviewComment}”`}</p>
              )}

              {r.status === 'Pending' && canApprove && (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input className={`${inputClass} flex-1`} placeholder="Comment (optional)" maxLength={500}
                    value={comments[r.id] || ''} onChange={(e) => setComments({ ...comments, [r.id]: e.target.value })} />
                  <div className="flex gap-2">
                    <Button variant="success" disabled={busy === r.id} onClick={() => act(r, 'approve')}>Approve</Button>
                    <Button variant="danger" disabled={busy === r.id} onClick={() => act(r, 'reject')}>Reject</Button>
                  </div>
                </div>
              )}
              {r.status === 'Approved' && canManage && (
                <div className="mt-3 text-right">
                  <Button variant="secondary" disabled={busy === r.id} onClick={() => act(r, 'cancel')}>Cancel leave</Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <ApplyLeaveModal
        open={applying}
        forOthers
        onClose={() => setApplying(false)}
        onSaved={() => {
          setApplying(false)
          showToast('Leave created', 'The request is now pending approval', 'success')
          load()
          onChanged?.()
        }}
      />
    </>
  )
}
