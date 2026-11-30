import { useEffect, useRef, useState } from 'react'
import api, { errorMessage } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useRealtime } from '../context/RealtimeContext.jsx'
import Avatar from '../components/Avatar.jsx'
import Icon from '../components/Icon.jsx'
import { Alert, Button, Field, PageHeader, inputClass, money } from '../components/ui.jsx'
import { roleLabel, toDate } from '../utils/format.js'

// How strong is a password? 0-4 (shown as a coloured bar).
function strength(pw) {
  let s = 0
  if (pw.length >= 8) s++
  if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) s++
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) s++
  return s
}
const strengthText = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong']
const strengthColor = ['bg-red-500', 'bg-red-500', 'bg-amber-500', 'bg-emerald-500', 'bg-emerald-600']

// "My Profile": my details, phone number, photo and password.
export default function Profile() {
  const { user, refreshUser } = useAuth()
  const { showToast } = useRealtime()
  const [p, setP] = useState(null)
  const [error, setError] = useState('')
  const [phone, setPhone] = useState('')
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' })
  const [pwError, setPwError] = useState('')
  const [busy, setBusy] = useState('')
  const fileRef = useRef(null)

  const load = () =>
    api.get('/profile').then(({ data }) => { setP(data); setPhone(data.phone || '') }).catch((err) => setError(errorMessage(err)))
  useEffect(() => { load() }, [])

  async function savePhone(e) {
    e.preventDefault()
    setBusy('phone')
    try {
      await api.put('/profile', { phone })
      showToast('Saved', 'Your phone number was updated', 'success')
      load()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy('')
    }
  }

  async function changePassword(e) {
    e.preventDefault()
    setPwError('')
    if (pw.next !== pw.confirm) return setPwError('The new passwords do not match')
    setBusy('pw')
    try {
      await api.post('/profile/password', { currentPassword: pw.current, newPassword: pw.next })
      setPw({ current: '', next: '', confirm: '' })
      showToast('Password changed', 'Use your new password next time you sign in', 'success')
    } catch (err) {
      setPwError(errorMessage(err))
    } finally {
      setBusy('')
    }
  }

  async function uploadPhoto(file) {
    if (!file) return
    const fd = new FormData()
    fd.append('file', file)
    setBusy('photo')
    try {
      await api.post('/profile/photo', fd)
      await refreshUser() // header & menu pick up the new photo
      load()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function removePhoto() {
    await api.delete('/profile/photo')
    await refreshUser()
    load()
  }

  if (!p) return error ? <Alert message={error} /> : <p className="text-slate-500">Loading...</p>
  const s = strength(pw.next)

  return (
    <>
      <PageHeader title="👤 My profile" />
      <Alert message={error} />
      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        {/* ===== Photo + identity ===== */}
        <section className="rounded-xl bg-white p-6 text-center shadow-sm">
          <Avatar userId={user.id} name={p.fullName} hasAvatar={p.hasAvatar} version={user.avatarVersion} size="h-28 w-28" className="mx-auto text-2xl ring-4 ring-brand-100" />
          <h2 className="mt-3 text-xl font-bold text-slate-900">{p.fullName}</h2>
          <p className="text-sm text-slate-500">@{p.username} · {roleLabel(p.role)}</p>
          {p.teamSize > 0 && <p className="mt-1 text-xs font-medium text-brand-700">Manager of {p.teamSize} {p.teamSize === 1 ? 'person' : 'people'}</p>}
          <div className="mt-4 flex justify-center gap-2">
            <Button variant="secondary" disabled={busy === 'photo'} onClick={() => fileRef.current?.click()}>
              <Icon name="upload" className="mr-1 inline h-4 w-4" />{busy === 'photo' ? 'Uploading...' : 'Change photo'}
            </Button>
            {p.hasAvatar && <Button variant="secondary" onClick={removePhoto}>Remove</Button>}
          </div>
          <input ref={fileRef} type="file" accept=".png,.jpg,.jpeg,.webp" className="hidden" onChange={(e) => uploadPhoto(e.target.files[0])} />
          <p className="mt-2 text-xs text-slate-400">PNG, JPG or WEBP · max 2 MB</p>
          <p className="mt-4 text-xs text-slate-400">Member since {toDate(p.createdAt).toLocaleDateString()}</p>
        </section>

        <div className="space-y-6">
          {/* ===== Employee details ===== */}
          <section className="rounded-xl bg-white p-6 shadow-sm">
            <h2 className="mb-4 font-semibold text-slate-900">Employee details</h2>
            {p.employeeId == null ? (
              <p className="text-sm text-slate-500">Your login is not linked to an employee record. An administrator can link it in Admin Panel → Users → Edit.</p>
            ) : (
              <>
                <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                  {[
                    ['Employee ID', `EMP-${String(p.employeeId).padStart(4, '0')}`],
                    ['Email', p.email],
                    ['Designation', p.designation],
                    ['Department', p.department],
                    ['Reports to', p.managerName || '—'],
                    ['Joined', p.dateOfJoining ? new Date(p.dateOfJoining).toLocaleDateString() : '—'],
                    ['Basic salary', p.basicSalary != null ? money(p.basicSalary) + ' / month' : '—'],
                  ].map(([k, v]) => (
                    <div key={k}><dt className="text-xs text-slate-400">{k}</dt><dd className="font-medium text-slate-800">{v}</dd></div>
                  ))}
                </dl>
                <form onSubmit={savePhone} className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-end">
                  <Field label="Phone number"><input className={`${inputClass} sm:w-64`} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} /></Field>
                  <Button type="submit" disabled={busy === 'phone'}>Save</Button>
                </form>
              </>
            )}
          </section>

          {/* ===== Password ===== */}
          <section className="rounded-xl bg-white p-6 shadow-sm">
            <h2 className="mb-4 font-semibold text-slate-900">Change password</h2>
            <form onSubmit={changePassword} className="max-w-md space-y-3">
              <Alert message={pwError} />
              <Field label="Current password"><input type="password" autoComplete="current-password" className={inputClass} value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required /></Field>
              <Field label="New password"><input type="password" autoComplete="new-password" className={inputClass} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required minLength={8} /></Field>
              {pw.next && (
                <div>
                  <div className="flex h-1.5 gap-1">{[0, 1, 2, 3].map((i) => <span key={i} className={`flex-1 rounded-full ${i < s ? strengthColor[s] : 'bg-slate-200'}`} />)}</div>
                  <p className="mt-1 text-xs text-slate-500">{strengthText[s]} – use 8+ characters with letters and numbers</p>
                </div>
              )}
              <Field label="Repeat new password"><input type="password" autoComplete="new-password" className={inputClass} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required /></Field>
              <Button type="submit" disabled={busy === 'pw' || s < 2}>{busy === 'pw' ? 'Saving...' : 'Change password'}</Button>
            </form>
          </section>
        </div>
      </div>
    </>
  )
}
