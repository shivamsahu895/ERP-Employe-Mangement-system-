import { useRealtime } from '../context/RealtimeContext.jsx'

const icons = { success: '✅', warning: '⚠️', announcement: '📢', chat: '💬', info: 'ℹ️', leave: '🌴', task: '📋', document: '📄' }

// Pop-up messages in the bottom-right corner (full width at the bottom on phones).
export default function Toasts() {
  const { toasts } = useRealtime()
  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-3 z-[60] flex flex-col gap-2 sm:left-auto sm:right-4 sm:w-80">
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto flex animate-fade-up gap-3 rounded-xl border-l-4 border-brand-700 bg-white p-3 shadow-lg">
          <span className="text-lg">{icons[t.type] || icons.info}</span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-brand-900">{t.title}</div>
            <div className="truncate text-xs text-slate-600">{t.message}</div>
          </div>
        </div>
      ))}
    </div>
  )
}
