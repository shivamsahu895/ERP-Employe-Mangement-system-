import { useEffect, useState } from 'react'
import api, { errorMessage } from '../../api/client.js'
import Modal from '../../components/Modal.jsx'
import { Alert, Button, Field, inputClass } from '../../components/ui.jsx'
import { PRIORITIES, STATUSES } from './taskUtils.js'

// Create or edit a task. task = null -> new task.
export default function TaskForm({ open, task, onClose, onSaved }) {
  const [people, setPeople] = useState([])
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setError('')
    api.get('/tasks/assignees').then(({ data }) => setPeople(data)).catch(() => setPeople([]))
    setForm(
      task
        ? { title: task.title, description: task.description || '', priority: task.priority, status: task.status, dueDate: task.dueDate?.slice(0, 10) || '', assigneeId: task.assigneeId || '' }
        : { title: '', description: '', priority: 'Medium', status: 'Todo', dueDate: '', assigneeId: '' },
    )
  }, [open, task])

  if (!open || !form) return null
  const set = (f) => (e) => setForm({ ...form, [f]: e.target.value })

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError('')
    const body = { ...form, dueDate: form.dueDate || null, assigneeId: form.assigneeId ? Number(form.assigneeId) : null }
    try {
      if (task) await api.put(`/tasks/${task.id}`, body)
      else await api.post('/tasks', body)
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open title={task ? 'Edit task' : 'New task'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Alert message={error} />
        <Field label="Title"><input className={inputClass} value={form.title} onChange={set('title')} required maxLength={200} autoFocus /></Field>
        <Field label="Description"><textarea className={inputClass} rows={3} maxLength={4000} value={form.description} onChange={set('description')} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Assign to">
            <select className={inputClass} value={form.assigneeId} onChange={set('assigneeId')}>
              <option value="">Unassigned</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
            </select>
          </Field>
          <Field label="Due date"><input type="date" className={inputClass} value={form.dueDate} onChange={set('dueDate')} /></Field>
          <Field label="Priority">
            <select className={inputClass} value={form.priority} onChange={set('priority')}>
              {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
            </select>
          </Field>
          <Field label="Status">
            <select className={inputClass} value={form.status} onChange={set('status')}>
              {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </Field>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Saving...' : task ? 'Save changes' : 'Create task'}</Button>
        </div>
      </form>
    </Modal>
  )
}
