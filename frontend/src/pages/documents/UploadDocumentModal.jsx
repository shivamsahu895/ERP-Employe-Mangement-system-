import { useEffect, useRef, useState } from 'react'
import api, { errorMessage } from '../../api/client.js'
import { useAuth } from '../../context/AuthContext.jsx'
import Modal from '../../components/Modal.jsx'
import Icon from '../../components/Icon.jsx'
import { Alert, Button, Field, inputClass } from '../../components/ui.jsx'
import { P } from '../../utils/permissions.js'
import { formatSize } from '../../utils/files.js'

// Upload a new document, or a new VERSION of an existing one (when `doc` is given).
export default function UploadDocumentModal({ open, doc, meta, onClose, onSaved }) {
  const { can } = useAuth()
  const isManager = can(P.DOCUMENTS_MANAGE)
  const [employees, setEmployees] = useState([])
  const [form, setForm] = useState(null)
  const [file, setFile] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(null) // upload % while sending
  const inputRef = useRef(null)

  useEffect(() => {
    if (!open) return
    setError('')
    setFile(null)
    setProgress(null)
    setForm({ title: '', description: '', category: 'Other', scope: isManager ? 'Company' : 'Employee', employeeId: '', expiryDate: '', note: '' })
    if (isManager && !doc) api.get('/employees').then(({ data }) => setEmployees(data)).catch(() => {})
  }, [open, doc, isManager])

  if (!open || !form || !meta) return null
  const set = (f) => (e) => setForm({ ...form, [f]: e.target.value })

  function pick(f) {
    if (!f) return
    const ext = '.' + f.name.split('.').pop().toLowerCase()
    if (!meta.allowedExtensions.includes(ext)) return setError(`This file type is not allowed. Allowed: ${meta.allowedExtensions.join(', ')}`)
    if (f.size > meta.maxSizeMb * 1024 * 1024) return setError(`The file is too large (max ${meta.maxSizeMb} MB)`)
    setError('')
    setFile(f)
    if (!doc && !form.title) setForm((x) => ({ ...x, title: f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ') }))
  }

  async function submit(e) {
    e.preventDefault()
    if (!file) return setError('Please choose a file')
    // multipart/form-data: the file + text fields (names match the C# form classes)
    const fd = new FormData()
    fd.append('File', file)
    if (doc) {
      if (form.note) fd.append('Note', form.note)
    } else {
      fd.append('Title', form.title)
      fd.append('Category', form.category)
      fd.append('Scope', form.scope)
      if (form.description) fd.append('Description', form.description)
      if (form.scope === 'Employee' && form.employeeId) fd.append('EmployeeId', form.employeeId)
      if (form.expiryDate) fd.append('ExpiryDate', form.expiryDate)
    }
    try {
      setProgress(0)
      await api.post(doc ? `/documents/${doc.id}/versions` : '/documents', fd, {
        onUploadProgress: (p) => setProgress(Math.round((p.loaded / (p.total || 1)) * 100)),
      })
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
      setProgress(null)
    }
  }

  return (
    <Modal open title={doc ? `New version of “${doc.title}”` : 'Upload document'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Alert message={error} />

        {/* Drag & drop zone (also clickable) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files[0]) }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
            dragging ? 'border-brand-500 bg-brand-50' : file ? 'border-emerald-400 bg-emerald-50' : 'border-slate-300 hover:border-brand-400 hover:bg-slate-50'
          }`}
        >
          <Icon name="upload" className={`h-8 w-8 ${file ? 'text-emerald-600' : 'text-slate-400'}`} />
          {file ? (
            <div className="mt-2 text-sm"><b>{file.name}</b> <span className="text-slate-500">· {formatSize(file.size)}</span></div>
          ) : (
            <div className="mt-2 text-sm text-slate-600"><b className="text-brand-800">Click to choose</b> or drag a file here</div>
          )}
          <div className="mt-1 text-xs text-slate-400">{meta.allowedExtensions.join(' ')} · max {meta.maxSizeMb} MB</div>
          <input ref={inputRef} type="file" className="hidden" accept={meta.allowedExtensions.join(',')} onChange={(e) => pick(e.target.files[0])} />
        </div>

        {doc ? (
          <Field label="What changed? (optional)"><input className={inputClass} maxLength={300} value={form.note} onChange={set('note')} placeholder="e.g. Updated for 2027" /></Field>
        ) : (
          <>
            <Field label="Title"><input className={inputClass} value={form.title} onChange={set('title')} required maxLength={200} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Category">
                <select className={inputClass} value={form.category} onChange={set('category')}>
                  {meta.categories.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Who can see it">
                <select className={inputClass} value={form.scope} onChange={set('scope')}>
                  {isManager && <option value="Company">Everyone (company document)</option>}
                  <option value="Employee">{isManager ? 'One employee + HR' : 'Me + HR (my employee file)'}</option>
                  <option value="Private">Private (me + document managers)</option>
                </select>
              </Field>
            </div>
            {form.scope === 'Employee' && isManager && (
              <Field label="Employee">
                <select className={inputClass} value={form.employeeId} onChange={set('employeeId')} required>
                  <option value="">Choose employee...</option>
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName} – {e.departmentName}</option>)}
                </select>
              </Field>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Expiry date (optional)"><input type="date" className={inputClass} value={form.expiryDate} onChange={set('expiryDate')} /></Field>
              <Field label="Description (optional)"><input className={inputClass} maxLength={1000} value={form.description} onChange={set('description')} /></Field>
            </div>
          </>
        )}

        {progress !== null && (
          <div className="h-2 overflow-hidden rounded-full bg-brand-100" role="progressbar" aria-valuenow={progress}>
            <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${progress}%` }} />
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!file || progress !== null}>{progress !== null ? `Uploading ${progress}%` : doc ? 'Upload version' : 'Upload'}</Button>
        </div>
      </form>
    </Modal>
  )
}
