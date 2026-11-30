import { useEffect, useState } from 'react'
import api, { errorMessage } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useRealtime } from '../context/RealtimeContext.jsx'
import Modal from '../components/Modal.jsx'
import RightsEditor from '../components/RightsEditor.jsx'
import RolesManager from './admin/RolesManager.jsx'
import { Alert, Badge, Button, Field, PageHeader, Tabs, inputClass } from '../components/ui.jsx'
import { roleLabel, toDate } from '../utils/format.js'

const emptyUser = { username: '', fullName: '', password: '', role: 'Employee', employeeId: '' }

export default function AdminPanel() {
  const { user: me } = useAuth()
  const { onlineUsers, showToast } = useRealtime()
  const [tab, setTab] = useState('users')
  const [users, setUsers] = useState([])
  const [roles, setRoles] = useState([])         // from the Roles table
  const [employees, setEmployees] = useState([]) // to link a login to an employee record
  const [stats, setStats] = useState(null)
  const [error, setError] = useState('')

  const [createForm, setCreateForm] = useState(null)
  const [editForm, setEditForm] = useState(null)
  const [resetFor, setResetFor] = useState(null)
  const [rightsFor, setRightsFor] = useState(null) // user whose menu rights are being edited
  const [newPassword, setNewPassword] = useState('')
  const [formError, setFormError] = useState('')

  const [announcement, setAnnouncement] = useState({ title: '', message: '' })
  const [sending, setSending] = useState(false)

  async function load() {
    try {
      const [u, s, r, e] = await Promise.all([api.get('/users'), api.get('/users/stats'), api.get('/roles'), api.get('/employees')])
      setUsers(u.data)
      setStats(s.data)
      setRoles(r.data)
      setEmployees(e.data)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  useEffect(() => {
    load()
  }, [])

  // Runs a save action; shows the error inside the modal if it fails.
  async function submit(e, action, close) {
    e.preventDefault()
    setFormError('')
    try {
      await action()
      close()
      load()
    } catch (err) {
      setFormError(errorMessage(err))
    }
  }

  async function remove(u) {
    if (!window.confirm(`Delete user "${u.fullName}"? Their chat messages and notifications will be deleted too.`)) return
    try {
      await api.delete(`/users/${u.id}`)
      showToast('User deleted', u.fullName, 'warning')
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function sendAnnouncement(e) {
    e.preventDefault()
    setSending(true)
    try {
      await api.post('/notifications/announce', announcement)
      setAnnouncement({ title: '', message: '' })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSending(false)
    }
  }

  const isOnline = (id) => onlineUsers.some((o) => o.id === id)
  const rightsLabel = (u) =>
    u.role === 'Admin' ? '★ Full access' : `${u.permissionCount} right${u.permissionCount === 1 ? '' : 's'}${u.extraPermissionCount ? ` (+${u.extraPermissionCount} extra)` : ''}`
  const openModal = (setter, value) => {
    setFormError('')
    setter(value)
  }
  // Employees not linked to another login (plus the one already linked to this user).
  const freeEmployees = (userId) => employees.filter((e) => !users.some((u) => u.employeeId === e.id && u.id !== userId))
  const toBody = (f) => ({ ...f, employeeId: f.employeeId ? Number(f.employeeId) : null })

  // Role + linked employee fields, shared by the Add and Edit forms.
  const roleAndLink = (form, setForm, userId) => (
    <>
      <Field label="Role">
        <select className={inputClass} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          {roles.map((r) => <option key={r.id} value={r.name}>{r.name}{r.name !== roleLabel(r.name) ? ` – ${roleLabel(r.name)}` : ''} ({r.isSystem ? 'all' : r.permissions.length} rights)</option>)}
        </select>
      </Field>
      <Field label="Linked employee record (needed for “My leave”)">
        <select className={inputClass} value={form.employeeId || ''} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}>
          <option value="">— Not linked —</option>
          {freeEmployees(userId).map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName} – {e.designation}</option>)}
        </select>
      </Field>
    </>
  )

  return (
    <>
      <PageHeader title="🛡️ Admin Panel">
        {tab === 'users' && <Button onClick={() => openModal(setCreateForm, emptyUser)}>+ Add User</Button>}
      </PageHeader>
      <Alert message={error} />

      {/* ===== Stat cards ===== */}
      {stats && (
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            ['Total users', stats.totalUsers, '👤'],
            ['Active users', stats.activeUsers, '✅'],
            ['Online now', onlineUsers.length, '🟢'],
            ['Roles', stats.roles, '🔑'],
          ].map(([label, value, icon], i) => (
            <div key={label} className="card-hover animate-fade-up rounded-xl bg-brand-900 p-4 text-white shadow-sm" style={{ animationDelay: `${i * 80}ms` }}>
              <div className="flex items-center justify-between text-sm text-brand-200">
                {label} <span>{icon}</span>
              </div>
              <div className="mt-1 text-2xl font-bold">{value}</div>
            </div>
          ))}
        </div>
      )}

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'users', label: '👤 Users' },
          { id: 'roles', label: '🔑 Roles & permissions' },
          { id: 'broadcast', label: '📢 Broadcast' },
        ]}
      />

      {tab === 'roles' && <RolesManager onChanged={load} />}

      {tab === 'users' && (
        <section>
          <p className="mb-3 text-sm text-slate-500">
            Each user gets the rights of their <b>role</b>. Click <b>Rights</b> to add extra rights for one person.
          </p>

          {/* Table on tablet/desktop */}
          <div className="hidden overflow-x-auto rounded-xl bg-white shadow-sm md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-brand-900 text-brand-100">
                <tr>
                  <th className="px-4 py-3">User</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Rights</th>
                  <th className="px-4 py-3">Employee record</th><th className="px-4 py-3">Status</th><th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-brand-50/50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 font-medium">
                        {u.fullName}
                        {isOnline(u.id) && <span className="h-2 w-2 rounded-full bg-emerald-500" title="Online" />}
                      </div>
                      <div className="text-xs text-slate-500">@{u.username}</div>
                    </td>
                    <td className="px-4 py-3"><Badge text={u.role} label={roleLabel(u.role)} /></td>
                    <td className="px-4 py-3 text-xs text-slate-600">{rightsLabel(u)}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{u.employeeName || <span className="text-slate-400">— not linked</span>}</td>
                    <td className="px-4 py-3"><Badge text={u.isActive ? 'Active' : 'Inactive'} /><div className="mt-0.5 text-[11px] text-slate-400">since {toDate(u.createdAt).toLocaleDateString()}</div></td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <Button onClick={() => setRightsFor(u)}>Rights</Button>{' '}
                      <Button variant="secondary" onClick={() => openModal(setEditForm, u)}>Edit</Button>{' '}
                      <Button variant="secondary" onClick={() => { setNewPassword(''); openModal(setResetFor, u) }}>Password</Button>{' '}
                      <Button variant="danger" disabled={u.id === me.id} onClick={() => remove(u)}>Delete</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cards on phones */}
          <div className="space-y-3 md:hidden">
            {users.map((u) => (
              <div key={u.id} className="card-hover rounded-xl bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2 font-semibold">
                      {u.fullName} {isOnline(u.id) && <span className="h-2 w-2 rounded-full bg-emerald-500" />}
                    </div>
                    <div className="text-xs text-slate-500">@{u.username}</div>
                  </div>
                  <Badge text={u.isActive ? 'Active' : 'Inactive'} />
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <Badge text={u.role} label={roleLabel(u.role)} />
                  <span className="text-xs text-slate-500">{rightsLabel(u)}</span>
                </div>
                {u.employeeName && <div className="mt-1 text-xs text-slate-500">🔗 {u.employeeName}</div>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button onClick={() => setRightsFor(u)}>Rights</Button>
                  <Button variant="secondary" onClick={() => openModal(setEditForm, u)}>Edit</Button>
                  <Button variant="secondary" onClick={() => { setNewPassword(''); openModal(setResetFor, u) }}>Password</Button>
                  <Button variant="danger" disabled={u.id === me.id} onClick={() => remove(u)}>Delete</Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'broadcast' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card-hover rounded-xl bg-white p-5 shadow-sm">
            <h2 className="mb-1 text-lg font-semibold text-brand-900">📢 Send announcement</h2>
            <p className="mb-4 text-sm text-slate-500">Every user gets it instantly in their notification bell.</p>
            <form onSubmit={sendAnnouncement} className="space-y-3">
              <Field label="Title">
                <input className={inputClass} maxLength={100} value={announcement.title} onChange={(e) => setAnnouncement({ ...announcement, title: e.target.value })} required />
              </Field>
              <Field label="Message">
                <textarea className={inputClass} rows={3} maxLength={500} value={announcement.message} onChange={(e) => setAnnouncement({ ...announcement, message: e.target.value })} required />
              </Field>
              <Button type="submit" disabled={sending} className="w-full">{sending ? 'Sending...' : 'Send to everyone'}</Button>
            </form>
          </section>

          <section className="card-hover rounded-xl bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-lg font-semibold text-brand-900">🟢 Online now</h2>
            {onlineUsers.length === 0 && <p className="text-sm text-slate-500">Nobody is connected.</p>}
            <ul className="space-y-2 text-sm">
              {onlineUsers.map((u) => (
                <li key={u.id} className="flex justify-between">
                  <span>{u.fullName}</span>
                  <span className="text-slate-500">{roleLabel(u.role)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {/* ===== Add user ===== */}
      <Modal open={!!createForm} title="Add user" onClose={() => setCreateForm(null)}>
        {createForm && (
          <form onSubmit={(e) => submit(e, () => api.post('/users', toBody(createForm)), () => setCreateForm(null))} className="space-y-3">
            <Alert message={formError} />
            <Field label="Full name"><input className={inputClass} value={createForm.fullName} onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })} required /></Field>
            <Field label="Username"><input className={inputClass} minLength={3} value={createForm.username} onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })} required /></Field>
            <Field label="Password (min 6 characters)"><input type="password" minLength={6} className={inputClass} value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} required /></Field>
            {roleAndLink(createForm, setCreateForm, 0)}
            <p className="rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-800">
              {createForm.role === 'Admin'
                ? 'Admins get full access to everything, including this Admin Panel.'
                : 'The user gets the rights of this role. You can add extra rights afterwards with the "Rights" button.'}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setCreateForm(null)}>Cancel</Button>
              <Button type="submit">Create</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ===== Edit user ===== */}
      <Modal open={!!editForm} title={`Edit ${editForm?.fullName}`} onClose={() => setEditForm(null)}>
        {editForm && (
          <form onSubmit={(e) => submit(e, () => api.put(`/users/${editForm.id}`, toBody(editForm)), () => setEditForm(null))} className="space-y-3">
            <Alert message={formError} />
            <Field label="Full name"><input className={inputClass} value={editForm.fullName} onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })} required /></Field>
            {roleAndLink(editForm, setEditForm, editForm.id)}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={editForm.isActive} onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })} />
              Account active (can log in)
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditForm(null)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ===== User rights (which screens / actions) ===== */}
      <Modal open={!!rightsFor} size="lg" title="User rights" onClose={() => setRightsFor(null)}>
        {rightsFor && (
          <RightsEditor
            user={rightsFor}
            onClose={() => setRightsFor(null)}
            onSaved={() => {
              showToast('Rights saved', `${rightsFor.fullName}'s access was updated`, 'success')
              setRightsFor(null)
              load()
            }}
          />
        )}
      </Modal>

      {/* ===== Reset password ===== */}
      <Modal open={!!resetFor} title={`New password for ${resetFor?.fullName}`} onClose={() => setResetFor(null)}>
        {resetFor && (
          <form
            onSubmit={(e) => submit(e, () => api.post(`/users/${resetFor.id}/reset-password`, { newPassword }), () => {
              showToast('Password changed', resetFor.fullName, 'success')
              setResetFor(null)
            })}
            className="space-y-3"
          >
            <Alert message={formError} />
            <Field label="New password (min 6 characters)">
              <input type="password" minLength={6} className={inputClass} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required autoFocus />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setResetFor(null)}>Cancel</Button>
              <Button type="submit">Change password</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  )
}
