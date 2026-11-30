import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { useRealtime } from '../context/RealtimeContext.jsx'
import { initials, roleLabel, toDate } from '../utils/format.js'

const statusStyle = {
  connected: ['bg-emerald-400', 'Live'],
  connecting: ['bg-amber-400', 'Connecting...'],
  reconnecting: ['bg-amber-400', 'Reconnecting...'],
  disconnected: ['bg-red-500', 'Offline – is the API running?'],
}

export default function Chat() {
  const { user } = useAuth()
  const { messages, sendMessage, onlineUsers, typingName, notifyTyping, setChatOpen, status } = useRealtime()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const bottomRef = useRef(null)

  // Tell the realtime context the chat is visible (so it doesn't count unread messages).
  useEffect(() => {
    setChatOpen(true)
    return () => setChatOpen(false)
  }, [setChatOpen])

  // Scroll to the newest message whenever the list changes.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, typingName])

  async function handleSend(e) {
    e.preventDefault()
    if (!text.trim()) return
    setError('')
    try {
      await sendMessage(text)
      setText('')
    } catch (err) {
      setError(err.message?.replace(/^.*HubException: /, '') || 'Message could not be sent')
    }
  }

  const [dot, label] = statusStyle[status]

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
      {/* ===== Chat window ===== */}
      <section className="flex h-[calc(100vh-11rem)] min-h-[420px] flex-col overflow-hidden rounded-2xl bg-white shadow-sm">
        <header className="flex items-center justify-between bg-brand-900 px-4 py-3 text-white">
          <div>
            <h1 className="font-bold">💬 Team Chat</h1>
            <p className="text-xs text-brand-200">Everyone in the company can see these messages</p>
          </div>
          <span className="flex items-center gap-2 text-xs">
            <span className={`h-2.5 w-2.5 rounded-full ${dot}`} /> {label}
          </span>
        </header>

        {/* Online users as chips on phones/tablets (the side card is used on desktop) */}
        <div className="flex gap-2 overflow-x-auto border-b px-3 py-2 lg:hidden">
          {onlineUsers.map((u) => (
            <span key={u.id} className="flex shrink-0 items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs text-brand-800">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> {u.fullName}
            </span>
          ))}
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4">
          {messages.length === 0 && <p className="mt-10 text-center text-sm text-slate-500">No messages yet. Say hello! 👋</p>}
          {messages.map((m) => {
            const mine = m.senderId === user.id
            return (
              <div key={m.id} className={`flex animate-fade-up items-end gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${mine ? 'bg-brand-700 text-white' : 'bg-brand-100 text-brand-800'}`}>
                  {initials(m.senderName)}
                </span>
                <div className={`max-w-[75%] rounded-2xl px-4 py-2 shadow-sm ${mine ? 'rounded-br-sm bg-brand-700 text-white' : 'rounded-bl-sm bg-white text-slate-800'}`}>
                  {!mine && <div className="text-xs font-semibold text-brand-700">{m.senderName}</div>}
                  <div className="whitespace-pre-wrap break-words text-sm">{m.text}</div>
                  <div className={`mt-0.5 text-right text-[10px] ${mine ? 'text-brand-200' : 'text-slate-400'}`}>
                    {toDate(m.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            )
          })}
          {typingName && <p className="animate-fade-up text-xs italic text-slate-500">{typingName} is typing...</p>}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={handleSend} className="flex gap-2 border-t bg-white p-3">
          <input
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              notifyTyping()
            }}
            maxLength={1000}
            placeholder={status === 'connected' ? 'Type a message...' : 'Waiting for connection...'}
            disabled={status !== 'connected'}
            className="flex-1 rounded-full border border-slate-300 px-4 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200 disabled:bg-slate-100"
          />
          <button type="submit" disabled={!text.trim() || status !== 'connected'} className="rounded-full bg-brand-700 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50">
            Send
          </button>
        </form>
        {error && <p className="bg-red-50 px-4 py-1 text-xs text-red-700">{error}</p>}
      </section>

      {/* ===== Online users (desktop) ===== */}
      <aside className="hidden h-fit rounded-2xl bg-white p-4 shadow-sm lg:block">
        <h2 className="mb-3 font-semibold text-brand-900">Online now ({onlineUsers.length})</h2>
        <ul className="space-y-3">
          {onlineUsers.map((u) => (
            <li key={u.id} className="flex items-center gap-3">
              <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-800">
                {initials(u.fullName)}
                <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500" />
              </span>
              <div>
                <div className="text-sm font-medium">{u.fullName} {u.id === user.id && <span className="text-slate-400">(you)</span>}</div>
                <div className="text-xs text-slate-500">{roleLabel(u.role)}</div>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-slate-400">Tip: open the site in a second browser and log in as another user to test the live chat.</p>
      </aside>
    </div>
  )
}
