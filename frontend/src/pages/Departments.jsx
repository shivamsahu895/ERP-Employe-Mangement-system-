import { useEffect, useState } from 'react'
import api, { errorMessage } from '../api/client.js'
import Modal from '../components/Modal.jsx'
import { Alert, Button, Field, PageHeader, inputClass } from '../components/ui.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { P } from '../utils/permissions.js'

const empty = { id: 0, name: '', description: '' }

export default function Departments() {
  const { can } = useAuth()
  const [items, setItems] = useState([])
  const [form, setForm] = useState(null) // null = modal closed, object = modal open
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')

  async function load() {
    try {
      const { data } = await api.get('/departments')
      setItems(data)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  useEffect(() => {
    load()
  }, [])

  async function save(e) {
    e.preventDefault()
    setFormError('')
    try {
      if (form.id) await api.put(`/departments/${form.id}`, form) // edit
      else await api.post('/departments', form) // add
      setForm(null)
      load()
    } catch (err) {
      setFormError(errorMessage(err))
    }
  }

  async function remove(d) {
    if (!window.confirm(`Delete department "${d.name}"?`)) return
    setError('')
    try {
      await api.delete(`/departments/${d.id}`)
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  // What may this user do here? (The API checks these rights again.)
  const canAdd = can(P.DEPARTMENTS_CREATE)
  const canEdit = can(P.DEPARTMENTS_EDIT)
  const canDelete = can(P.DEPARTMENTS_DELETE)

  return (
    <>
      <PageHeader title="Departments">
        {canAdd && <Button onClick={() => { setFormError(''); setForm(empty) }}>+ Add Department</Button>}
        {!canAdd && !canEdit && !canDelete && <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-medium text-slate-600">👁 View only</span>}
      </PageHeader>
      <Alert message={error} />

      {/* Cards grid works well on every screen size */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((d) => (
          <div key={d.id} className="card-hover rounded-xl bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-semibold">{d.name}</h2>
              <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-medium text-brand-800">
                {d.employeeCount} employees
              </span>
            </div>
            <p className="mt-1 min-h-[1.25rem] text-sm text-slate-500">{d.description}</p>
            {(canEdit || canDelete) && (
              <div className="mt-4 flex gap-2">
                {canEdit && <Button variant="secondary" onClick={() => { setFormError(''); setForm(d) }}>Edit</Button>}
                {canDelete && <Button variant="danger" onClick={() => remove(d)}>Delete</Button>}
              </div>
            )}
          </div>
        ))}
      </div>
      {items.length === 0 && !error && <p className="text-slate-500">No departments yet.</p>}

      <Modal open={!!form} title={form?.id ? 'Edit Department' : 'Add Department'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-4">
            <Alert message={formError} />
            <Field label="Name">
              <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </Field>
            <Field label="Description">
              <textarea className={inputClass} rows={3} value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  )
}
