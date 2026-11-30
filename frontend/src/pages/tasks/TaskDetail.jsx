import { useCallback, useEffect, useState } from 'react'
import api, { errorMessage } from '../../api/client.js'
import { useAuth } from '../../context/AuthContext.jsx'
import Icon from '../../components/Icon.jsx'
import { Alert, Badge, Button } from '../../components/ui.jsx'
import { initials, timeAgo } from '../../utils/format.js'
import { STATUSES, dueText } from './taskUtils.js'

// Slide-in panel on the right with everything about one task + comments.
export default function TaskDetail({ taskId, version, onClose, onChanged, onEdit }) {
  const { user } = useAuth()
  const [detail, setDetail] = useState(null)
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(() => {
    if (!taskId) return
    api.get(`/tasks/${taskId}`).then(({ data }) => setDetail(data)).catch((err) => setError(errorMessage(err)))
  }, [taskId])

  useEffect(() => {
    setDetail(null)
    setError('')
    load()
  }, [load])

  // Reload (without the loading flash) after the task was edited.
  useEffect(() => {
    if (version) load()
  }, [version, load])

  // Escape closes the panel.
  useEffect(() => {
    if (!taskId) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [taskId, onClose])

  async function move(status) {
    try {
      await api.patch(`/tasks/${taskId}/status`, { status })
      load()
      onChanged()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function addComment(e) {
    e.preventDefault()
    if (!comment.trim()) return
    try {
      await api.post(`/tasks/${taskId}/comments`, { text: comment })
      setComment('')
      load()
      onChanged()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function remove() {
    if (!window.confirm('Delete this task and its comments?')) return
    try {
      await api.delete(`/tasks/${taskId}`)
      onChanged()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const open = !!taskId
  const t = detail?.task

  return (
    <>
      <div onClick={onClose} className={`fixed inset-0 z-40 bg-black/40 transition-opacity ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`} />
      <aside
        role="dialog"
        aria-label="Task details"
        inert={!open}
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col bg-white shadow-2xl transition-transform duration-300 ${open ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <div className="flex items-center justify-between border-b px-5 py-3">
          <span className="text-sm font-semibold text-slate-500">Task #{taskId}</span>
          <button onClick={onClose} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Close">
            <Icon name="close" className="h-5 w-5" strokeWidth={2} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <Alert message={error} />
          {!t ? (
            !error && <p className="text-slate-500">Loading...</p>
          ) : (
            <>
              <h2 className="text-xl font-bold text-brand-950">{t.title}</h2>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge text={t.priority} />
                {t.isOverdue && <Badge text="Overdue" />}
                {t.dueDate && <span className={`text-sm ${t.isOverdue ? 'font-semibold text-red-600' : 'text-slate-500'}`}>{dueText(t)}</span>}
              </div>

              {/* Status: segmented buttons */}
              <div className="mt-4">
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Status</div>
                <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1">
                  {STATUSES.map((s) => (
                    <button key={s.id} onClick={() => move(s.id)}
                      className={`rounded-md px-2 py-1.5 text-xs font-medium transition ${t.status === s.id ? 'bg-white text-brand-900 shadow' : 'text-slate-500 hover:text-slate-800'}`}>
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-xs text-slate-400">Assigned to</dt><dd className="font-medium">{t.assigneeName || 'Unassigned'}</dd></div>
                <div><dt className="text-xs text-slate-400">Created by</dt><dd className="font-medium">{t.createdByName}</dd></div>
                <div><dt className="text-xs text-slate-400">Created</dt><dd>{timeAgo(t.createdAt)}</dd></div>
                <div><dt className="text-xs text-slate-400">Completed</dt><dd>{t.completedAt ? timeAgo(t.completedAt) : '—'}</dd></div>
              </dl>

              {t.description && <p className="mt-4 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{t.description}</p>}

              {(detail.canEdit || detail.canDelete) && (
                <div className="mt-4 flex gap-2">
                  {detail.canEdit && <Button variant="secondary" onClick={() => onEdit(t)}>Edit</Button>}
                  {detail.canDelete && <Button variant="danger" onClick={remove}>Delete</Button>}
                </div>
              )}

              {/* Comments */}
              <h3 className="mt-6 mb-2 font-semibold text-brand-900">Comments ({detail.comments.length})</h3>
              <ul className="space-y-3">
                {detail.comments.map((c) => (
                  <li key={c.id} className="flex gap-2.5">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${c.userId === user.id ? 'bg-brand-700 text-white' : 'bg-brand-100 text-brand-800'}`}>{initials(c.userName)}</span>
                    <div className="min-w-0 flex-1 rounded-lg bg-slate-50 px-3 py-2">
                      <div className="text-xs"><b>{c.userName}</b> <span className="text-slate-400">· {timeAgo(c.createdAt)}</span></div>
                      <div className="whitespace-pre-wrap break-words text-sm text-slate-700">{c.text}</div>
                    </div>
                  </li>
                ))}
                {detail.comments.length === 0 && <li className="text-sm text-slate-400">No comments yet.</li>}
              </ul>
            </>
          )}
        </div>

        {t && (
          <form onSubmit={addComment} className="flex gap-2 border-t px-5 py-3">
            <input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} placeholder="Write a comment..."
              className="flex-1 rounded-full border border-slate-300 px-4 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200" />
            <Button type="submit" disabled={!comment.trim()}>Send</Button>
          </form>
        )}
      </aside>
    </>
  )
}
