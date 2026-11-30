import { useEffect, useState } from 'react'
import api, { errorMessage } from '../api/client.js'
import { Alert, Button } from './ui.jsx'
import PermissionMatrix from './PermissionMatrix.jsx'
import { roleLabel } from '../utils/format.js'

// Rights of ONE user = rights of their ROLE (grey, locked) + EXTRA rights ticked here.
//   GET /api/users/permission-catalog   -> every screen + its actions
//   GET /api/users/{id}/permissions     -> { rolePermissions, extraPermissions }
//   PUT /api/users/{id}/permissions     -> save the extra rights
export default function RightsEditor({ user, onClose, onSaved }) {
  const [catalog, setCatalog] = useState(null)
  const [fromRole, setFromRole] = useState(new Set())
  const [extra, setExtra] = useState(new Set())
  const [isAdmin, setIsAdmin] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    Promise.all([api.get('/users/permission-catalog'), api.get(`/users/${user.id}/permissions`)])
      .then(([c, p]) => {
        setCatalog(c.data)
        setFromRole(new Set(p.data.rolePermissions))
        setExtra(new Set(p.data.extraPermissions))
        setIsAdmin(p.data.isAdmin)
      })
      .catch((err) => setError(errorMessage(err)))
  }, [user.id])

  async function save() {
    setSaving(true)
    setError('')
    try {
      await api.put(`/users/${user.id}/permissions`, { permissions: [...extra] })
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  if (!catalog) return error ? <Alert message={error} /> : <p className="py-6 text-center text-sm text-slate-500">Loading rights...</p>

  const total = catalog.modules.reduce((n, m) => n + m.actions.length, 0)
  const effective = new Set([...fromRole, ...extra]).size

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-50 px-4 py-3">
        <div>
          <div className="font-semibold text-brand-900">{user.fullName}</div>
          <div className="text-xs text-slate-500">@{user.username} · role: <b>{roleLabel(user.role)}</b></div>
        </div>
        <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand-800 ring-1 ring-brand-200">
          {isAdmin ? 'Full access' : `${effective} of ${total} rights · ${extra.size} extra`}
        </span>
      </div>

      {isAdmin ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <b>Admins always have full access</b> to every screen and action, including the Admin Panel. To limit this user,
          first change their role (Edit button), then adjust their rights here.
        </div>
      ) : (
        <>
          <p className="mb-3 text-sm text-slate-600">
            <span className="mr-1 inline-block h-3 w-3 rounded-sm bg-slate-400 align-middle" /> Grey rights come from the <b>{user.role}</b> role
            (change them in the <b>Roles</b> tab). Tick extra rights for <b>this user only</b>.
          </p>
          <div className="mb-3 flex justify-end">
            <button onClick={() => setExtra(new Set())} className="rounded-full border border-slate-300 px-3 py-1 text-sm hover:border-red-300 hover:bg-red-50 hover:text-red-700">
              Remove all extra rights
            </button>
          </div>
          <PermissionMatrix catalog={catalog} selected={extra} locked={fromRole} onChange={setExtra} />
          <p className="mt-3 text-xs text-slate-500">Changes apply immediately after saving – the user's menu and buttons update live.</p>
        </>
      )}

      {error && <div className="mt-3"><Alert message={error} /></div>}
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>{isAdmin ? 'Close' : 'Cancel'}</Button>
        {!isAdmin && <Button onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save rights'}</Button>}
      </div>
    </div>
  )
}
