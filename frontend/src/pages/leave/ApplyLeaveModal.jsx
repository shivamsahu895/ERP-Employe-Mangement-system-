import { useEffect, useState } from 'react'
import api, { errorMessage } from '../../api/client.js'
import Modal from '../../components/Modal.jsx'
import { Alert, Button, Field, inputClass } from '../../components/ui.jsx'
import { workingDays } from './leaveUtils.js'

const today = () => new Date().toLocaleDateString('en-CA')

// Form to apply for leave.
//  forOthers = false -> for myself (balances = my balances)
//  forOthers = true  -> HR applies for any employee (needs "leave.manage")
export default function ApplyLeaveModal({ open, onClose, onSaved, balances = [], forOthers = false }) {
  const [types, setTypes] = useState([])
  const [employees, setEmployees] = useState([])
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setError('')
    setForm({ employeeId: '', leaveTypeId: '', startDate: today(), endDate: today(), isHalfDay: false, reason: '' })
    api.get('/leave/types').then(({ data }) => {
      setTypes(data)
      setForm((f) => ({ ...f, leaveTypeId: data[0]?.id || '' }))
    })
    if (forOthers) api.get('/employees').then(({ data }) => setEmployees(data.filter((e) => e.status === 'Active')))
  }, [open, forOthers])

  if (!open || !form) return null

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const sameDay = form.startDate === form.endDate
  const count = form.isHalfDay && sameDay ? 0.5 : workingDays(form.startDate, form.endDate)
  const balance = balances.find((b) => b.leaveTypeId === Number(form.leaveTypeId))
  const tooMany = !forOthers && balance?.remaining != null && count > balance.remaining

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      await api.post('/leave/requests', {
        employeeId: forOthers ? Number(form.employeeId) : null,
        leaveTypeId: Number(form.leaveTypeId),
        startDate: form.startDate,
        endDate: form.endDate,
        isHalfDay: form.isHalfDay && sameDay,
        reason: form.reason,
      })
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open title={forOthers ? 'Apply leave for an employee' : 'Apply for leave'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Alert message={error} />
        {forOthers && (
          <Field label="Employee">
            <select className={inputClass} value={form.employeeId} onChange={set('employeeId')} required>
              <option value="">Choose employee...</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName} – {e.departmentName}</option>)}
            </select>
          </Field>
        )}
        <Field label="Leave type">
          <select className={inputClass} value={form.leaveTypeId} onChange={set('leaveTypeId')} required>
            {types.map((t) => {
              const b = balances.find((x) => x.leaveTypeId === t.id)
              const left = !t.isPaid ? 'unpaid' : b ? `${Number(b.remaining)} left` : `${Number(t.daysPerYear)} / year`
              return <option key={t.id} value={t.id}>{t.name} ({left})</option>
            })}
          </select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="From">
            <input type="date" className={inputClass} value={form.startDate} required
              onChange={(e) => setForm({ ...form, startDate: e.target.value, endDate: e.target.value > form.endDate ? e.target.value : form.endDate })} />
          </Field>
          <Field label="To">
            <input type="date" className={inputClass} value={form.endDate} min={form.startDate} onChange={set('endDate')} required />
          </Field>
        </div>
        {sameDay && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={form.isHalfDay} onChange={set('isHalfDay')} className="accent-brand-700" /> Half day only
          </label>
        )}
        <Field label="Reason (optional)">
          <textarea className={inputClass} rows={2} maxLength={500} value={form.reason} onChange={set('reason')} />
        </Field>

        {/* Live summary, using the same counting rule as the server */}
        <div className={`rounded-lg px-3 py-2 text-sm ${count === 0 || tooMany ? 'bg-red-50 text-red-700' : 'bg-brand-50 text-brand-900'}`}>
          {count === 0
            ? 'The selected dates are only weekend days.'
            : <>This request uses <b>{count} working day{count === 1 ? '' : 's'}</b> (Mon–Fri).{tooMany && ` Only ${Number(balance.remaining)} left.`}</>}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving || count === 0 || tooMany}>{saving ? 'Sending...' : 'Submit request'}</Button>
        </div>
      </form>
    </Modal>
  )
}
