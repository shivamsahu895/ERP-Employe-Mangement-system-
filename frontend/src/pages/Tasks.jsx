import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api, { errorMessage } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useRealtime } from '../context/RealtimeContext.jsx'
import { Alert, Badge, Button, Empty, PageHeader, inputClass, fieldClass } from '../components/ui.jsx'
import { P } from '../utils/permissions.js'
import { initials } from '../utils/format.js'
import TaskForm from './tasks/TaskForm.jsx'
import TaskDetail from './tasks/TaskDetail.jsx'
import { PRIORITIES, STATUSES, dueText, statusLabel } from './tasks/taskUtils.js'

// Task management: Kanban board (drag & drop between columns) or list view.
export default function Tasks() {
  const { can } = useAuth()
  const { notifications } = useRealtime()
  const [searchParams, setSearchParams] = useSearchParams()
  const [tasks, setTasks] = useState(null)
  const [error, setError] = useState('')
  const [view, setView] = useState(() => localStorage.getItem('taskView') || 'board')
  const [scope, setScope] = useState('involved')
  const [search, setSearch] = useState('')
  const [priority, setPriority] = useState('')
  const [editing, setEditing] = useState(undefined) // undefined = closed, null = new task, object = edit
  const [openId, setOpenId] = useState(null)
  const [version, setVersion] = useState(0) // bumps after an edit so the detail panel reloads
  const [dragOver, setDragOver] = useState('')
  const dragId = useRef(null)

  const scopes = [
    { id: 'involved', label: 'My work' },
    { id: 'mine', label: 'Assigned to me' },
    { id: 'created', label: 'Created by me' },
    ...(can(P.TASKS_MANAGE) ? [{ id: 'all', label: 'All tasks' }] : []),
  ]

  const load = useCallback(() => {
    api.get('/tasks', { params: { scope, search: search || undefined, priority: priority || undefined } })
      .then(({ data }) => setTasks(data))
      .catch((err) => setError(errorMessage(err)))
  }, [scope, search, priority])
  useEffect(load, [load])

  // Reload when a task notification arrives (someone assigned / moved / commented).
  const latest = notifications[0]
  useEffect(() => {
    if (latest?.type === 'task' || latest?.link?.startsWith('/tasks')) load()
  }, [latest, load])

  // Links like /tasks?open=12 (from notifications) and /tasks?action=new (side menu).
  useEffect(() => {
    const id = searchParams.get('open')
    const action = searchParams.get('action')
    if (!id && !action) return
    if (id) setOpenId(Number(id))
    if (action === 'new' && can(P.TASKS_CREATE)) setEditing(null)
    setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams, can])

  function changeView(v) {
    setView(v)
    try { localStorage.setItem('taskView', v) } catch { /* ignore */ }
  }

  // ---------- drag & drop (HTML5) ----------
  async function drop(status) {
    setDragOver('')
    const id = dragId.current
    dragId.current = null
    const task = tasks.find((t) => t.id === id)
    if (!task || task.status === status) return
    setTasks(tasks.map((t) => (t.id === id ? { ...t, status } : t))) // move it on screen right away
    try {
      await api.patch(`/tasks/${id}/status`, { status })
      load()
    } catch (err) {
      setError(errorMessage(err))
      load() // put it back
    }
  }

  const card = (t) => (
    <button
      key={t.id}
      draggable
      onDragStart={(e) => { dragId.current = t.id; e.dataTransfer.effectAllowed = 'move' }}
      onClick={() => setOpenId(t.id)}
      className={`card-hover block w-full cursor-grab rounded-lg border-l-4 bg-white p-3 text-left shadow-sm active:cursor-grabbing ${
        { Urgent: 'border-red-500', High: 'border-amber-500', Medium: 'border-sky-500', Low: 'border-slate-300' }[t.priority]
      }`}
    >
      <div className="text-sm font-semibold text-slate-800">{t.title}</div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge text={t.priority} />
        {t.dueDate && (
          <span className={`text-xs ${t.isOverdue ? 'font-semibold text-red-600' : 'text-slate-500'}`}>{dueText(t)}</span>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-100 text-[10px] font-bold text-brand-800" title={t.assigneeName || 'Unassigned'}>
            {t.assigneeName ? initials(t.assigneeName) : '?'}
          </span>
          {t.assigneeName || 'Unassigned'}
        </span>
        {t.commentCount > 0 && <span>💬 {t.commentCount}</span>}
      </div>
    </button>
  )

  const overdue = tasks?.filter((t) => t.isOverdue).length || 0

  return (
    <>
      <PageHeader title="📋 Tasks">
        <div className="flex rounded-lg bg-white p-0.5 shadow-sm ring-1 ring-slate-200">
          {['board', 'list'].map((v) => (
            <button key={v} onClick={() => changeView(v)}
              className={`rounded-md px-3 py-1.5 text-sm capitalize ${view === v ? 'bg-brand-700 text-white' : 'text-slate-600'}`}>{v}</button>
          ))}
        </div>
        {can(P.TASKS_CREATE) && <Button onClick={() => setEditing(null)}>+ New task</Button>}
      </PageHeader>

      {/* Filters in one row */}
      <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="flex flex-wrap gap-1">
          {scopes.map((s) => (
            <button key={s.id} onClick={() => setScope(s.id)}
              className={`rounded-full px-3 py-1 text-sm ${scope === s.id ? 'bg-brand-700 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex flex-1 gap-2 lg:justify-end">
          <input className={`${inputClass} lg:max-w-xs`} placeholder="Search tasks..." value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className={`${fieldClass}`} value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="">All priorities</option>
            {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
          </select>
        </div>
      </div>
      {overdue > 0 && <div className="mb-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">⏰ {overdue} overdue task{overdue === 1 ? '' : 's'} in this view.</div>}
      <Alert message={error} />

      {!tasks ? <p className="text-slate-500">Loading...</p> : tasks.length === 0 ? (
        <Empty icon="📋" title="No tasks here" text={can(P.TASKS_CREATE) ? 'Create one with “+ New task”.' : 'Tasks assigned to you will appear here.'} />
      ) : view === 'board' ? (
        // ===== Kanban board: columns scroll sideways on phones =====
        <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
          {STATUSES.map((s) => {
            const list = tasks.filter((t) => t.status === s.id)
            return (
              <section
                key={s.id}
                onDragOver={(e) => { e.preventDefault(); setDragOver(s.id) }}
                onDragLeave={() => setDragOver('')}
                onDrop={() => drop(s.id)}
                className={`w-72 shrink-0 snap-start rounded-xl p-3 transition-colors lg:w-auto ${dragOver === s.id ? 'bg-brand-100 ring-2 ring-brand-400' : 'bg-slate-200/60'}`}
              >
                <h2 className="mb-3 flex items-center justify-between px-1 text-sm font-semibold text-slate-700">
                  {s.label}
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs text-slate-500">{list.length}</span>
                </h2>
                <div className="min-h-16 space-y-2">{list.map(card)}</div>
              </section>
            )
          })}
        </div>
      ) : (
        // ===== List view =====
        <div className="overflow-x-auto rounded-xl bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3">Task</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Assignee</th><th className="px-4 py-3">Due</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {tasks.map((t) => (
                <tr key={t.id} onClick={() => setOpenId(t.id)} className="cursor-pointer hover:bg-brand-50/50">
                  <td className="px-4 py-3 font-medium text-slate-800">{t.title}{t.commentCount > 0 && <span className="ml-2 text-xs text-slate-400">💬 {t.commentCount}</span>}</td>
                  <td className="whitespace-nowrap px-4 py-3">{statusLabel(t.status)}</td>
                  <td className="px-4 py-3"><Badge text={t.priority} /></td>
                  <td className="whitespace-nowrap px-4 py-3">{t.assigneeName || '—'}</td>
                  <td className={`whitespace-nowrap px-4 py-3 ${t.isOverdue ? 'font-semibold text-red-600' : 'text-slate-500'}`}>{dueText(t) || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TaskDetail first, TaskForm after it: the form must sit on top when editing from the panel */}
      <TaskDetail
        taskId={openId}
        version={version}
        onClose={() => setOpenId(null)}
        onChanged={load}
        onEdit={(t) => setEditing(t)}
      />
      <TaskForm
        open={editing !== undefined}
        task={editing}
        onClose={() => setEditing(undefined)}
        onSaved={() => { setEditing(undefined); setVersion((v) => v + 1); load() }}
      />
    </>
  )
}
