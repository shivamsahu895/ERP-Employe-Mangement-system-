import { useCallback, useEffect, useState } from 'react'
import api, { errorMessage } from '../../api/client.js'
import Modal from '../../components/Modal.jsx'
import { Alert, Badge, Button, Field, inputClass } from '../../components/ui.jsx'

const empty = { id: 0, name: '', daysPerYear: 12, isPaid: true, isActive: true }

// "Leave types" tab (leave.manage): allowances per type.
export default function LeaveTypes() {
  const [types, setTypes] = useState([])
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')

  const load = useCallback(() => {
    api.get('/leave/types', { params: { includeInactive: true } }).then(({ data }) => setTypes(data)).catch((e) => setError(errorMessage(e)))
  }, [])
  useEffect(load, [load])

  async function save(e) {
    e.preventDefault()
    setFormError('')
    const body = { ...form, daysPerYear: form.isPaid ? Number(form.daysPerYear) : 0 }
    try {
      if (form.id) await api.put(`/leave/types/${form.id}`, body)
      else await api.post('/leave/types', body)
      setForm(null)
      load()
    } catch (err) {
      setFormError(errorMessage(err))
    }
  }

  async function remove(t) {
    if (!window.confirm(`Delete "${t.name}"?`)) return
    try {
      await api.delete(`/leave/types/${t.id}`)
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-slate-500">Yearly allowance per leave type. Unpaid leave has no limit and is deducted from salary.</p>
        <Button onClick={() => { setFormError(''); setForm(empty) }}>+ Add type</Button>
      </div>
      <Alert message={error} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {types.map((t) => (
          <div key={t.id} className={`card-hover rounded-xl bg-white p-4 shadow-sm ${t.isActive ? '' : 'opacity-60'}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="font-semibold text-slate-800">{t.name}</div>
              <div className="flex gap-1">
                {!t.isPaid && <Badge text="Unpaid" />}
                {!t.isActive && <Badge text="Inactive" />}
              </div>
            </div>
            <div className="mt-1 text-sm text-slate-500">{t.isPaid ? `${Number(t.daysPerYear)} days per year` : 'No limit'}</div>
            <div className="mt-3 flex gap-2">
              <Button variant="secondary" onClick={() => { setFormError(''); setForm(t) }}>Edit</Button>
              <Button variant="danger" onClick={() => remove(t)}>Delete</Button>
            </div>
          </div>
        ))}
      </div>

      <Modal open={!!form} title={form?.id ? 'Edit leave type' : 'Add leave type'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-3">
            <Alert message={formError} />
            <Field label="Name"><input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={50} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand-700" checked={form.isPaid} onChange={(e) => setForm({ ...form, isPaid: e.target.checked })} /> Paid leave (counts against a yearly allowance)</label>
            {form.isPaid && (
              <Field label="Days per year"><input type="number" min="0" max="365" step="0.5" className={inputClass} value={form.daysPerYear} onChange={(e) => setForm({ ...form, daysPerYear: e.target.value })} required /></Field>
            )}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand-700" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Active (employees can choose it)</label>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  )
}
