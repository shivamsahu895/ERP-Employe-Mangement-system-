import { useCallback, useEffect, useState } from 'react'
import api, { errorMessage } from '../../api/client.js'
import { useRealtime } from '../../context/RealtimeContext.jsx'
import Modal from '../../components/Modal.jsx'
import PermissionMatrix from '../../components/PermissionMatrix.jsx'
import Icon from '../../components/Icon.jsx'
import { Alert, Button, Field, inputClass } from '../../components/ui.jsx'
import { roleLabel } from '../../utils/format.js'

// Admin Panel → Roles: create custom roles and decide what each role may do.
export default function RolesManager({ onChanged }) {
  const { showToast } = useRealtime()
  const [roles, setRoles] = useState([])
  const [catalog, setCatalog] = useState(null)
  const [form, setForm] = useState(null) // { id, name, description, permissions:Set }
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(() => {
    api.get('/roles').then(({ data }) => setRoles(data)).catch((err) => setError(errorMessage(err)))
  }, [])
  useEffect(() => {
    load()
    api.get('/users/permission-catalog').then(({ data }) => setCatalog(data))
  }, [load])

  const total = catalog ? catalog.modules.reduce((n, m) => n + m.actions.length, 0) : 0
  const open = (role) => {
    setFormError('')
    setForm(role
      ? { id: role.id, name: role.name, description: role.description || '', permissions: new Set(role.permissions) }
      : { id: 0, name: '', description: '', permissions: new Set(catalog?.templates.Employee || []) })
  }

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setFormError('')
    const body = { name: form.name, description: form.description, permissions: [...form.permissions] }
    try {
      if (form.id) await api.put(`/roles/${form.id}`, body)
      else await api.post('/roles', body)
      showToast('Role saved', `${form.name} – users in this role are updated live`, 'success')
      setForm(null)
      load()
      onChanged?.()
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function remove(role) {
    if (!window.confirm(`Delete the role "${role.name}"?`)) return
    try {
      await api.delete(`/roles/${role.id}`)
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-slate-500">
          A <b>role</b> is a set of rights (e.g. "Accountant", "Team Lead"). Every user has one role. You can also give a single user
          <b> extra</b> rights with the <b>Rights</b> button on the Users tab.
        </p>
        <Button onClick={() => open(null)} disabled={!catalog}>+ New role</Button>
      </div>
      <Alert message={error} />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {roles.map((r) => (
          <div key={r.id} className="card-hover flex flex-col rounded-xl bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${r.isSystem ? 'bg-brand-900 text-white' : 'bg-brand-50 text-brand-700'}`}>
                  <Icon name={r.isSystem ? 'shield' : 'key'} className="h-5 w-5" />
                </span>
                <div>
                  <div className="font-semibold text-slate-900">{r.name}</div>
                  <div className="text-xs text-slate-500">{roleLabel(r.name)}</div>
                </div>
              </div>
              {r.isSystem && <span className="rounded bg-brand-900 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">System</span>}
            </div>
            <p className="mt-2 min-h-10 flex-1 text-sm text-slate-500">{r.description}</p>
            {/* rights meter */}
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-brand-100">
              <div className="h-full rounded-full bg-brand-600" style={{ width: `${total ? (r.permissions.length / total) * 100 : 0}%` }} />
            </div>
            <div className="mt-1.5 flex justify-between text-xs text-slate-500">
              <span>{r.isSystem ? 'All rights' : `${r.permissions.length} of ${total} rights`}</span>
              <span>{r.userCount} user{r.userCount === 1 ? '' : 's'}</span>
            </div>
            {!r.isSystem && (
              <div className="mt-3 flex gap-2">
                <Button variant="secondary" onClick={() => open(r)}>Edit rights</Button>
                <Button variant="danger" disabled={r.userCount > 0} title={r.userCount > 0 ? 'Move its users to another role first' : undefined} onClick={() => remove(r)}>Delete</Button>
              </div>
            )}
          </div>
        ))}
      </div>

      <Modal open={!!form} size="lg" title={form?.id ? `Edit role – ${form.name}` : 'New role'} onClose={() => setForm(null)}>
        {form && catalog && (
          <form onSubmit={save} className="space-y-4">
            <Alert message={formError} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Role name"><input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} maxLength={50} placeholder="e.g. Accountant" /></Field>
              <Field label="Description"><input className={inputClass} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={200} /></Field>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-500">Start from:</span>
              {Object.keys(catalog.templates).map((t) => (
                <button type="button" key={t} onClick={() => setForm({ ...form, permissions: new Set(catalog.templates[t]) })}
                  className="rounded-full border border-slate-300 px-3 py-1 hover:border-brand-400 hover:bg-brand-50">{roleLabel(t)}</button>
              ))}
              <button type="button" onClick={() => setForm({ ...form, permissions: new Set(catalog.modules.flatMap((m) => m.actions.map((a) => a.key))) })}
                className="rounded-full border border-slate-300 px-3 py-1 hover:border-brand-400 hover:bg-brand-50">Everything</button>
              <button type="button" onClick={() => setForm({ ...form, permissions: new Set() })}
                className="rounded-full border border-slate-300 px-3 py-1 hover:border-red-300 hover:bg-red-50 hover:text-red-700">Clear all</button>
              <span className="ml-auto text-xs font-semibold text-brand-800">{form.permissions.size} of {total} rights</span>
            </div>
            <PermissionMatrix catalog={catalog} selected={form.permissions} onChange={(s) => setForm({ ...form, permissions: s })} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save role'}</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  )
}
