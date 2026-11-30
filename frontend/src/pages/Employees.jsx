import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { P } from '../utils/permissions.js'
import api, { errorMessage } from '../api/client.js'
import Modal from '../components/Modal.jsx'
import { Alert, Badge, Button, Field, PageHeader, inputClass, money } from '../components/ui.jsx'

const today = () => new Date().toISOString().slice(0, 10)
const empty = {
  id: 0, firstName: '', lastName: '', email: '', phone: '', designation: '',
  dateOfJoining: today(), basicSalary: 0, status: 'Active', departmentId: '',
}

export default function Employees() {
  const { can } = useAuth()
  const [items, setItems] = useState([])
  const [departments, setDepartments] = useState([])
  const [search, setSearch] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')

  // Load the department list once (for the filter and the form dropdown).
  useEffect(() => {
    api.get('/departments').then((res) => setDepartments(res.data)).catch((e) => setError(errorMessage(e)))
  }, [])

  // "Add employee" quick action in the side menu links to /employees?action=new:
  // open the empty form as soon as the departments are loaded, then clean the URL.
  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    if (searchParams.get('action') === 'new' && departments.length > 0 && can(P.EMPLOYEES_CREATE)) {
      openForm(null)
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, departments])

  // Reload employees whenever the search text or department filter changes.
  useEffect(() => {
    load()
  }, [search, departmentId])

  async function load() {
    try {
      const { data } = await api.get('/employees', { params: { search, departmentId: departmentId || undefined } })
      setItems(data)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  function openForm(emp) {
    setFormError('')
    setForm(emp ? { ...emp, dateOfJoining: emp.dateOfJoining.slice(0, 10), phone: emp.phone || '' } : { ...empty, departmentId: departments[0]?.id || '' })
  }

  async function save(e) {
    e.preventDefault()
    setFormError('')
    const body = { ...form, departmentId: Number(form.departmentId), basicSalary: canSalary ? Number(form.basicSalary) : null }
    try {
      if (form.id) await api.put(`/employees/${form.id}`, body)
      else await api.post('/employees', body)
      setForm(null)
      load()
    } catch (err) {
      setFormError(errorMessage(err))
    }
  }

  async function remove(emp) {
    if (!window.confirm(`Delete ${emp.firstName} ${emp.lastName}? Their attendance and salary records will be deleted too.`)) return
    try {
      await api.delete(`/employees/${emp.id}`)
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value })

  // What may this user do here? (The API checks these rights again.)
  const canAdd = can(P.EMPLOYEES_CREATE)
  const canEdit = can(P.EMPLOYEES_EDIT)
  const canDelete = can(P.EMPLOYEES_DELETE)
  const canSalary = can(P.EMPLOYEES_SALARY) // see & edit basic salary

  // Edit/Delete buttons, used in both the table and the phone cards.
  const actions = (e) => (
    <>
      {canEdit && <Button variant="secondary" onClick={() => openForm(e)}>Edit</Button>}
      {canDelete && <Button variant="danger" onClick={() => remove(e)}>Delete</Button>}
    </>
  )

  return (
    <>
      <PageHeader title="Employees">
        {canAdd && <Button onClick={() => openForm(null)} disabled={departments.length === 0}>+ Add Employee</Button>}
        {!canAdd && !canEdit && !canDelete && <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-medium text-slate-600">👁 View only</span>}
      </PageHeader>
      <Alert message={error} />

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <input className={`${inputClass} sm:max-w-xs`} placeholder="Search name, email, designation..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className={`${inputClass} sm:max-w-xs`} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
          <option value="">All departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>

      {/* Desktop/tablet: a table. Hidden on phones ("hidden md:block"). */}
      <div className="hidden overflow-x-auto rounded-xl bg-white shadow-sm md:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3">Name</th><th className="px-4 py-3">Department</th><th className="px-4 py-3">Designation</th>
              {canSalary && <th className="px-4 py-3">Salary</th>}
              <th className="px-4 py-3">Status</th>{(canEdit || canDelete) && <th className="px-4 py-3" />}
            </tr>
          </thead>
          <tbody className="divide-y">
            {items.map((e) => (
              <tr key={e.id}>
                <td className="px-4 py-3"><div className="font-medium">{e.firstName} {e.lastName}</div><div className="text-xs text-slate-500">{e.email}</div></td>
                <td className="px-4 py-3">{e.departmentName}</td>
                <td className="px-4 py-3">{e.designation}</td>
                {canSalary && <td className="px-4 py-3">{money(e.basicSalary)}</td>}
                <td className="px-4 py-3"><Badge text={e.status} /></td>
                {(canEdit || canDelete) && (
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <span className="inline-flex gap-2">{actions(e)}</span>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phones: stacked cards. Hidden from md and up ("md:hidden"). */}
      <div className="space-y-3 md:hidden">
        {items.map((e) => (
          <div key={e.id} className="card-hover rounded-xl bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-semibold">{e.firstName} {e.lastName}</div>
                <div className="text-xs text-slate-500">{e.email}</div>
              </div>
              <Badge text={e.status} />
            </div>
            <div className="mt-2 text-sm text-slate-600">{e.designation} · {e.departmentName}</div>
            {canSalary && <div className="text-sm font-medium">{money(e.basicSalary)}</div>}
            {(canEdit || canDelete) && <div className="mt-3 flex gap-2">{actions(e)}</div>}
          </div>
        ))}
      </div>
      {items.length === 0 && !error && <p className="text-slate-500">No employees found.</p>}

      <Modal open={!!form} title={form?.id ? 'Edit Employee' : 'Add Employee'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-3">
            <Alert message={formError} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="First name"><input className={inputClass} value={form.firstName} onChange={set('firstName')} required /></Field>
              <Field label="Last name"><input className={inputClass} value={form.lastName} onChange={set('lastName')} required /></Field>
              <Field label="Email"><input type="email" className={inputClass} value={form.email} onChange={set('email')} required /></Field>
              <Field label="Phone"><input className={inputClass} value={form.phone} onChange={set('phone')} /></Field>
              <Field label="Designation"><input className={inputClass} value={form.designation} onChange={set('designation')} required /></Field>
              <Field label="Department">
                <select className={inputClass} value={form.departmentId} onChange={set('departmentId')} required>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </Field>
              <Field label="Date of joining"><input type="date" className={inputClass} value={form.dateOfJoining} onChange={set('dateOfJoining')} required /></Field>
              {/* Only users with the salary right see this field. Without it, the API keeps the old salary. */}
              {canSalary && (
                <Field label="Basic salary (monthly)"><input type="number" min="0" step="0.01" className={inputClass} value={form.basicSalary ?? 0} onChange={set('basicSalary')} required /></Field>
              )}
              <Field label="Status">
                <select className={inputClass} value={form.status} onChange={set('status')}>
                  <option>Active</option><option>Inactive</option>
                </select>
              </Field>
            </div>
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
