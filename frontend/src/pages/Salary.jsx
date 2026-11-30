import { useEffect, useState } from 'react'
import api, { errorMessage } from '../api/client.js'
import Modal from '../components/Modal.jsx'
import { Alert, Badge, Button, Field, PageHeader, inputClass, money, fieldClass } from '../components/ui.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { P } from '../utils/permissions.js'

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export default function Salary() {
  // What may this user do here? (The API checks these rights again.)
  const { can } = useAuth()
  const canGenerate = can(P.SALARY_GENERATE)
  const canEdit = can(P.SALARY_EDIT)
  const canPay = can(P.SALARY_PAY)
  const now = new Date()
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(now.getFullYear())
  const [rows, setRows] = useState([])
  const [edit, setEdit] = useState(null)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  async function load() {
    try {
      const { data } = await api.get('/salaries', { params: { month, year } })
      setRows(data)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  useEffect(() => {
    load()
  }, [month, year])

  async function generate() {
    setError('')
    setInfo('')
    try {
      const { data } = await api.post('/salaries/generate', { month, year })
      setInfo(`${data.created} salary record(s) created.`)
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function pay(row) {
    try {
      await api.post(`/salaries/${row.id}/pay`)
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function saveEdit(e) {
    e.preventDefault()
    try {
      await api.put(`/salaries/${edit.id}`, { ...edit, allowances: Number(edit.allowances), deductions: Number(edit.deductions) })
      setEdit(null)
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const total = rows.reduce((sum, r) => sum + r.netSalary, 0)

  return (
    <>
      <PageHeader title="Salary">
        <select className={`${fieldClass}`} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
          {months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <input type="number" className={`${fieldClass} w-24`} value={year} onChange={(e) => setYear(Number(e.target.value))} />
        {canGenerate && <Button onClick={generate}>Generate salaries</Button>}
        {!canGenerate && !canEdit && !canPay && <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-medium text-slate-600">👁 View only</span>}
      </PageHeader>
      <Alert message={error} />
      {info && <div className="mb-4 rounded-lg bg-emerald-50 px-4 py-2 text-sm text-emerald-700">{info}</div>}

      <p className="mb-3 text-sm text-slate-500">
        Deduction = basic salary ÷ 30 × (absent days + ½ × half days), calculated from the Attendance page. Total net: <b>{money(total)}</b>
      </p>

      {/* Table on tablet/desktop */}
      <div className="hidden overflow-x-auto rounded-xl bg-white shadow-sm md:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3">Employee</th><th className="px-4 py-3">Basic</th><th className="px-4 py-3">Allowances</th>
              <th className="px-4 py-3">Deductions</th><th className="px-4 py-3">Net</th><th className="px-4 py-3">Status</th><th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-medium">{r.employeeName}</td>
                <td className="px-4 py-3">{money(r.basicSalary)}</td>
                <td className="px-4 py-3">{money(r.allowances)}</td>
                <td className="px-4 py-3">{money(r.deductions)}</td>
                <td className="px-4 py-3 font-semibold">{money(r.netSalary)}</td>
                <td className="px-4 py-3"><Badge text={r.paymentStatus} /></td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  {r.paymentStatus === 'Pending' && (
                    <span className="inline-flex gap-2">
                      {canEdit && <Button variant="secondary" onClick={() => setEdit(r)}>Edit</Button>}
                      {canPay && <Button variant="success" onClick={() => pay(r)}>Mark paid</Button>}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cards on phones */}
      <div className="space-y-3 md:hidden">
        {rows.map((r) => (
          <div key={r.id} className="card-hover rounded-xl bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="font-semibold">{r.employeeName}</div>
              <Badge text={r.paymentStatus} />
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-1 text-sm">
              <dt className="text-slate-500">Basic</dt><dd className="text-right">{money(r.basicSalary)}</dd>
              <dt className="text-slate-500">Allowances</dt><dd className="text-right">{money(r.allowances)}</dd>
              <dt className="text-slate-500">Deductions</dt><dd className="text-right">{money(r.deductions)}</dd>
              <dt className="font-medium">Net</dt><dd className="text-right font-semibold">{money(r.netSalary)}</dd>
            </dl>
            {r.paymentStatus === 'Pending' && (canEdit || canPay) && (
              <div className="mt-3 flex gap-2">
                {canEdit && <Button variant="secondary" onClick={() => setEdit(r)}>Edit</Button>}
                {canPay && <Button variant="success" onClick={() => pay(r)}>Mark paid</Button>}
              </div>
            )}
          </div>
        ))}
      </div>
      {rows.length === 0 && !error && <p className="text-slate-500">No salary records for this month.{canGenerate && ' Click “Generate salaries”.'}</p>}

      <Modal open={!!edit} title={`Edit salary – ${edit?.employeeName}`} onClose={() => setEdit(null)}>
        {edit && (
          <form onSubmit={saveEdit} className="space-y-3">
            <Field label="Allowances">
              <input type="number" min="0" step="0.01" className={inputClass} value={edit.allowances} onChange={(e) => setEdit({ ...edit, allowances: e.target.value })} />
            </Field>
            <Field label="Deductions">
              <input type="number" min="0" step="0.01" className={inputClass} value={edit.deductions} onChange={(e) => setEdit({ ...edit, deductions: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEdit(null)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  )
}
