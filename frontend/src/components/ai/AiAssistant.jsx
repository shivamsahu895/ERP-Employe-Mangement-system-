import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import api, { errorMessage } from '../../api/client.js'
import { useAuth } from '../../context/AuthContext.jsx'
import { useAi } from '../../context/AiContext.jsx'
import Icon from '../Icon.jsx'
import Markdown from './Markdown.jsx'
import { P } from '../../utils/permissions.js'
import { firstName } from '../../utils/format.js'

// Friendly names for the tools the AI used (shown under each answer).
const toolNames = {
  get_company_overview: 'company overview', search_employees: 'employees', list_departments: 'departments',
  get_attendance: 'attendance', get_my_leave: 'your leave', who_is_on_leave: 'leave calendar',
  list_leave_requests: 'leave requests', list_tasks: 'tasks', get_payroll_summary: 'payroll', search_documents: 'documents',
}

// Starter questions – only the ones this user's rights can answer.
const suggestions = [
  { perm: P.LEAVE_VIEW, text: 'How many leave days do I have left?' },
  { perm: P.TASKS_VIEW, text: 'What are my open tasks, and which are overdue?' },
  { perm: P.DASHBOARD_VIEW, text: 'Give me a quick overview of the company today.' },
  { perm: P.LEAVE_APPROVE, text: 'Which leave requests are waiting for approval?' },
  { perm: P.SALARY_VIEW, text: 'Summarize this month’s payroll.' },
  { perm: P.DOCUMENTS_VIEW, text: 'Find the leave policy document.' },
  { perm: null, text: 'How do I apply for leave?' },
]

// The AI assistant: a chat panel that slides in from the right.
export default function AiAssistant() {
  const { user, can } = useAuth()
  const { status, open, setOpen, pending, clearPending } = useAi()
  const location = useLocation()
  const storageKey = `aiChat:${user.id}`
  const [messages, setMessages] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(storageKey) || '[]') } catch { return [] }
  })
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const bottomRef = useRef(null)
  const inputRef = useRef(null)

  // Keep the conversation for this browser tab (cleared when the tab closes).
  useEffect(() => {
    try { sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-30))) } catch { /* ignore */ }
  }, [messages, storageKey])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, busy])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    setTimeout(() => inputRef.current?.focus(), 250)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  async function send(question) {
    const q = question.trim()
    if (!q || busy) return
    setError('')
    const next = [...messages, { role: 'user', content: q }]
    setMessages(next)
    setText('')
    setBusy(true)
    try {
      const { data } = await api.post('/ai/chat', {
        messages: next.map(({ role, content }) => ({ role, content })),
        page: location.pathname,
      })
      setMessages([...next, { role: 'assistant', content: data.reply, tools: data.toolsUsed }])
    } catch (err) {
      setError(errorMessage(err))
      setMessages(messages) // put the question back so it can be retried
      setText(q)
    } finally {
      setBusy(false)
    }
  }

  // A suggestion button elsewhere asked a question.
  useEffect(() => {
    if (open && pending) {
      send(pending)
      clearPending()
    }
  }, [open, pending]) // eslint-disable-line react-hooks/exhaustive-deps

  const ready = status?.configured && status?.canUse
  const starters = suggestions.filter((s) => !s.perm || can(s.perm)).slice(0, 4)

  return (
    <>
      <div onClick={() => setOpen(false)} className={`fixed inset-0 z-40 bg-black/30 transition-opacity lg:hidden ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`} />
      <aside
        role="dialog"
        aria-label="AI assistant"
        inert={!open}
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col bg-white shadow-2xl transition-transform duration-300 ${open ? 'translate-x-0' : 'translate-x-full'}`}
      >
        {/* Header */}
        <div className="flex items-center gap-3 bg-linear-to-r from-brand-950 to-brand-700 px-4 py-3 text-white">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15"><Icon name="sparkles" className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <div className="font-semibold">AI Assistant</div>
            <div className="truncate text-xs text-brand-200">{ready ? `Answers from ERP data you can access · ${status.model}` : 'Not available'}</div>
          </div>
          {messages.length > 0 && (
            <button onClick={() => { setMessages([]); setError('') }} className="rounded-md px-2 py-1 text-xs text-brand-100 hover:bg-white/10" title="Start a new conversation">
              New chat
            </button>
          )}
          <button onClick={() => setOpen(false)} className="rounded-full p-1.5 hover:bg-white/10" aria-label="Close assistant">
            <Icon name="close" className="h-5 w-5" strokeWidth={2} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto bg-slate-50 p-4">
          {!status ? (
            <p className="text-sm text-slate-500">Loading...</p>
          ) : !status.canUse ? (
            <Notice title="No access" text="Your account doesn't have the “AI Assistant” right. Ask an administrator if you need it." />
          ) : !status.configured ? (
            <Notice
              title="The AI assistant isn't set up yet"
              text={can(P.ADMIN_PANEL)
                ? 'Add an Anthropic API key on the server, then restart the API:  dotnet user-secrets set "Anthropic:ApiKey" "sk-ant-..."  (in backend/ErpApi). See docs/11.'
                : 'An administrator needs to add an AI key on the server first.'}
            />
          ) : messages.length === 0 ? (
            <div className="pt-4 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-100 text-brand-700"><Icon name="sparkles" className="h-7 w-7" /></div>
              <h2 className="mt-3 text-lg font-semibold text-slate-900">Hi {firstName(user.fullName)}, how can I help?</h2>
              <p className="mt-1 text-sm text-slate-500">I can look up leave, tasks, attendance, documents and more – only what your account is allowed to see.</p>
              <div className="mt-5 space-y-2 text-left">
                {starters.map((s) => (
                  <button key={s.text} onClick={() => send(s.text)} className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-700 hover:border-brand-300 hover:bg-brand-50">
                    {s.text}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m, i) =>
              m.role === 'user' ? (
                <div key={i} className="flex justify-end">
                  <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-brand-700 px-4 py-2 text-sm text-white">{m.content}</div>
                </div>
              ) : (
                <div key={i} className="flex gap-2">
                  <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700"><Icon name="sparkles" className="h-4 w-4" /></span>
                  <div className="min-w-0 max-w-[85%] rounded-2xl rounded-bl-sm bg-white px-4 py-2.5 text-slate-800 shadow-sm">
                    <Markdown text={m.content} />
                    {m.tools?.length > 0 && (
                      <div className="mt-2 border-t pt-1.5 text-[11px] text-slate-400">
                        🔎 Checked: {[...new Set(m.tools)].map((t) => toolNames[t] || t).join(', ')}
                      </div>
                    )}
                  </div>
                </div>
              ),
            )
          )}
          {busy && (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <span className="flex gap-1">
                {[0, 1, 2].map((i) => <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-brand-500" style={{ animationDelay: `${i * 150}ms` }} />)}
              </span>
              Thinking and checking your data...
            </div>
          )}
          {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        {ready && (
          <form onSubmit={(e) => { e.preventDefault(); send(text) }} className="border-t bg-white p-3">
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                rows={1}
                value={text}
                maxLength={4000}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text) } }}
                placeholder="Ask about leave, tasks, people, documents..."
                className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
              />
              <button type="submit" disabled={!text.trim() || busy} aria-label="Send"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-700 text-white hover:bg-brand-800 disabled:opacity-40">
                <Icon name="send" className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">AI can make mistakes – check important numbers on the related page. Questions are sent to Anthropic (Claude).</p>
          </form>
        )}
      </aside>
    </>
  )
}

function Notice({ title, text }) {
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <div className="font-semibold">{title}</div>
      <p className="mt-1 whitespace-pre-wrap break-words">{text}</p>
    </div>
  )
}
