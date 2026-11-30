import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRealtime } from '../context/RealtimeContext.jsx'
import { timeAgo } from '../utils/format.js'

const icons = { success: '✅', warning: '⚠️', announcement: '📢', info: 'ℹ️', leave: '🌴', task: '📋', document: '📄' }

// Bell icon with a red unread counter and a drop-down list.
export default function NotificationBell() {
  const { notifications, unread, markRead, markAllRead } = useRealtime()
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)
  const navigate = useNavigate()

  // Close the drop-down when clicking anywhere outside it.
  useEffect(() => {
    if (!open) return
    const onClick = (e) => !boxRef.current?.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  function openItem(n) {
    markRead(n.id)
    setOpen(false)
    if (n.link) navigate(n.link)
  }

  return (
    <div ref={boxRef} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="relative rounded-md p-2 text-xl hover:outline hover:outline-1 hover:outline-white"
        aria-label={`Notifications (${unread} unread)`}
      >
        🔔
        {unread > 0 && (
          <span key={unread} className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 animate-pop items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        // Phones: a full-width panel under the header. Larger screens: a drop-down under the bell.
        <div className="fixed inset-x-2 top-16 z-50 animate-fade-up overflow-hidden rounded-xl bg-white text-slate-800 shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96">
          <div className="flex items-center justify-between bg-brand-900 px-4 py-3 text-white">
            <span className="font-semibold">Notifications</span>
            {unread > 0 && (
              <button onClick={markAllRead} className="text-xs text-brand-200 hover:text-white hover:underline">
                Mark all as read
              </button>
            )}
          </div>
          <ul className="max-h-[60vh] divide-y overflow-y-auto">
            {notifications.length === 0 && <li className="p-6 text-center text-sm text-slate-500">You're all caught up 🎉</li>}
            {notifications.map((n) => (
              <li key={n.id}>
                <button onClick={() => openItem(n)} className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-brand-50 ${n.isRead ? '' : 'bg-brand-50/60'}`}>
                  <span className="text-lg">{icons[n.type] || icons.info}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-brand-900">{n.title}</span>
                    <span className="block text-sm text-slate-600">{n.message}</span>
                    <span className="block text-xs text-slate-400">{timeAgo(n.createdAt)}</span>
                  </span>
                  {!n.isRead && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-brand-600" />}
                </button>
              </li>
            ))}
          </ul>
          <button
            onClick={() => { setOpen(false); navigate('/notifications') }}
            className="block w-full border-t bg-slate-50 py-2.5 text-center text-sm font-medium text-brand-800 hover:bg-brand-50"
          >
            View all notifications →
          </button>
        </div>
      )}
    </div>
  )
}
