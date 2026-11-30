import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api, { errorMessage } from '../api/client.js'
import { useRealtime } from '../context/RealtimeContext.jsx'
import Icon from '../components/Icon.jsx'
import { Alert, Button, Empty, PageHeader } from '../components/ui.jsx'
import { timeAgo, toDate } from '../utils/format.js'

const notificationIcons ={ success: '✅', warning: '⚠️', announcement: '📢', info: 'ℹ️', leave: '🌴', task: '📋', chat: '💬', document: '📄' }

const typeFilters = [
  { id: '', label: 'All' },
  { id: 'leave', label: '🌴 Leave' },
  { id: 'task', label: '📋 Tasks' },
  { id: 'document', label: '📄 Documents' },
  { id: 'announcement', label: '📢 Announcements' },
  { id: 'success', label: '✅ Updates' },
  { id: 'warning', label: '⚠️ Warnings' },
]
const PAGE_SIZE = 20

// Notification Center: every notification with filters, paging, mark read and delete.
export default function Notifications() {
  const navigate = useNavigate()
  const { notifications: live, markRead, markAllRead, unread } = useRealtime()
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [type, setType] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api.get('/notifications/page', { params: { unreadOnly, type: type || undefined, page, pageSize: PAGE_SIZE } })
      .then(({ data }) => setData(data))
      .catch((err) => setError(errorMessage(err)))
  }, [unreadOnly, type, page])
  useEffect(load, [load])

  // A new notification arrived live -> refresh the list.
  const newest = live[0]?.id
  useEffect(() => {
    if (newest) load()
  }, [newest, load])

  async function open(n) {
    if (!n.isRead) await markRead(n.id)
    if (n.link) navigate(n.link)
    else load()
  }

  async function remove(n) {
    try {
      await api.delete(`/notifications/${n.id}`)
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function clearRead() {
    if (!window.confirm('Delete all notifications you have already read?')) return
    await api.delete('/notifications/read')
    setPage(1)
    load()
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1

  // Group by day: Today / Yesterday / date
  const dayLabel = (v) => {
    const d = toDate(v)
    const diff = Math.round((new Date(new Date().toDateString()) - new Date(d.toDateString())) / 86400000)
    return diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
  }
  const groups = []
  for (const n of data?.items || []) {
    const label = dayLabel(n.createdAt)
    if (groups.at(-1)?.label !== label) groups.push({ label, items: [] })
    groups.at(-1).items.push(n)
  }

  return (
    <>
      <PageHeader title="🔔 Notifications">
        {unread > 0 && <Button variant="secondary" onClick={async () => { await markAllRead(); load() }}>Mark all as read</Button>}
        <Button variant="secondary" onClick={clearRead}>Clear read</Button>
      </PageHeader>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1">
          {typeFilters.map((f) => (
            <button key={f.id || 'all'} onClick={() => { setType(f.id); setPage(1) }}
              className={`rounded-full px-3 py-1 text-sm ${type === f.id ? 'bg-brand-700 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>
              {f.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" className="accent-brand-700" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1) }} />
          Unread only ({unread})
        </label>
      </div>
      <Alert message={error} />

      {!data ? <p className="text-slate-500">Loading...</p> : data.items.length === 0 ? (
        <Empty icon="🎉" title="You're all caught up" text="New notifications appear here instantly." />
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <section key={g.label}>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">{g.label}</h2>
              <ul className="divide-y overflow-hidden rounded-xl bg-white shadow-sm">
                {g.items.map((n) => (
                  <li key={n.id} className={`group flex items-start gap-3 px-4 py-3 ${n.isRead ? '' : 'bg-brand-50/60'}`}>
                    <span className="mt-0.5 text-xl">{notificationIcons[n.type] || 'ℹ️'}</span>
                    <button onClick={() => open(n)} className="min-w-0 flex-1 text-left">
                      <span className="flex items-center gap-2">
                        <span className={`text-sm ${n.isRead ? 'font-medium text-slate-700' : 'font-semibold text-brand-950'}`}>{n.title}</span>
                        {!n.isRead && <span className="h-2 w-2 rounded-full bg-brand-600" aria-label="unread" />}
                      </span>
                      <span className="block text-sm text-slate-600">{n.message}</span>
                      <span className="block text-xs text-slate-400">{timeAgo(n.createdAt)}{n.link && ' · click to open'}</span>
                    </button>
                    <button onClick={() => remove(n)} title="Delete" aria-label="Delete notification"
                      className="rounded-md p-1.5 text-slate-300 opacity-100 hover:bg-red-50 hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100">
                      <Icon name="trash" className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {pages > 1 && (
            <div className="flex items-center justify-center gap-3 text-sm">
              <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Newer</Button>
              <span className="text-slate-500">Page {page} of {pages}</span>
              <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Older ›</Button>
            </div>
          )}
        </div>
      )}
    </>
  )
}
