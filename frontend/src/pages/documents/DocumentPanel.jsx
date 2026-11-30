import { useCallback, useEffect, useState } from 'react'
import api, { errorMessage } from '../../api/client.js'
import { useAuth } from '../../context/AuthContext.jsx'
import { useAi } from '../../context/AiContext.jsx'
import Icon from '../../components/Icon.jsx'
import Markdown from '../../components/ai/Markdown.jsx'
import { Alert, Badge, Button, Field, inputClass } from '../../components/ui.jsx'
import { P } from '../../utils/permissions.js'
import { timeAgo } from '../../utils/format.js'
import { canPreview, downloadFile, fetchFileUrl, fileKind, formatSize } from '../../utils/files.js'

const aiReadable = (type) => type === 'application/pdf' || type.startsWith('image/') || type.startsWith('text/')

// Right-side panel for one document: preview, details, versions, AI summary, actions.
export default function DocumentPanel({ docId, version, meta, onClose, onChanged, onNewVersion }) {
  const { can } = useAuth()
  const { status: ai } = useAi()
  const [detail, setDetail] = useState(null)
  const [preview, setPreview] = useState(null) // { url, type, text? }
  const [editing, setEditing] = useState(null)
  const [aiQuestion, setAiQuestion] = useState('')
  const [aiAnswer, setAiAnswer] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    if (!docId) return
    api.get(`/documents/${docId}`).then(({ data }) => setDetail(data)).catch((err) => setError(errorMessage(err)))
  }, [docId])

  useEffect(() => {
    setDetail(null); setPreview(null); setEditing(null); setAiAnswer(''); setAiQuestion(''); setError('')
    load()
  }, [load])
  useEffect(() => { if (version) load() }, [version, load])

  // Show the current version inside the panel (PDF / image / text).
  const doc = detail?.document
  useEffect(() => {
    if (!doc || !canPreview(doc.contentType)) return
    let url
    fetchFileUrl(doc.id, doc.currentVersion, true)
      .then(async (u) => {
        url = u
        const text = doc.contentType.startsWith('text/') ? await (await fetch(u)).text() : null
        setPreview({ url: u, type: doc.contentType, text })
      })
      .catch(() => setPreview(null))
    return () => url && URL.revokeObjectURL(url)
  }, [doc?.id, doc?.currentVersion]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!docId) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [docId, onClose])

  async function askAi(e) {
    e?.preventDefault()
    setAiBusy(true)
    setAiAnswer('')
    try {
      const { data } = await api.post(`/ai/documents/${doc.id}`, { question: aiQuestion || null })
      setAiAnswer(data.answer)
    } catch (err) {
      setAiAnswer('⚠️ ' + errorMessage(err))
    } finally {
      setAiBusy(false)
    }
  }

  async function saveEdit(e) {
    e.preventDefault()
    try {
      await api.put(`/documents/${doc.id}`, { ...editing, expiryDate: editing.expiryDate || null })
      setEditing(null)
      load()
      onChanged()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function remove() {
    if (!window.confirm(`Delete “${doc.title}” and all ${detail.versions.length} version(s)? This cannot be undone.`)) return
    try {
      await api.delete(`/documents/${doc.id}`)
      onChanged()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const open = !!docId
  const canAi = ai?.configured && ai?.canUse && doc && aiReadable(doc.contentType)
  const kind = doc ? fileKind(doc.contentType, doc.fileName) : null

  return (
    <>
      <div onClick={onClose} className={`fixed inset-0 z-40 bg-black/40 transition-opacity ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`} />
      <aside role="dialog" aria-label="Document details" inert={!open}
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-2xl flex-col bg-white shadow-2xl transition-transform duration-300 ${open ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="flex items-center gap-3 border-b px-5 py-3">
          {kind && <span className={`rounded-md px-2 py-1 text-xs font-bold ${kind.className}`}>{kind.label}</span>}
          <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">{doc?.title || 'Document'}</span>
          <button onClick={onClose} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Close"><Icon name="close" className="h-5 w-5" strokeWidth={2} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <Alert message={error} />
          {!doc ? (!error && <p className="text-slate-500">Loading...</p>) : (
            <>
              {/* Preview */}
              <div className="mb-4 overflow-hidden rounded-xl border bg-slate-50">
                {!canPreview(doc.contentType) ? (
                  <div className="p-8 text-center text-sm text-slate-500">No preview for this file type – use Download.</div>
                ) : !preview ? (
                  <div className="p-8 text-center text-sm text-slate-400">Loading preview...</div>
                ) : preview.type === 'application/pdf' ? (
                  <iframe title="PDF preview" src={preview.url} className="h-[60vh] w-full bg-white" />
                ) : preview.type.startsWith('image/') ? (
                  <img src={preview.url} alt={doc.title} className="mx-auto max-h-[60vh] object-contain" />
                ) : (
                  <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap p-4 text-xs text-slate-700">{preview.text}</pre>
                )}
              </div>

              <div className="mb-4 flex flex-wrap gap-2">
                <Button onClick={() => downloadFile(doc.id, doc.currentVersion, doc.fileName)}><Icon name="download" className="mr-1 inline h-4 w-4" />Download</Button>
                {doc.canEdit && <Button variant="secondary" onClick={() => onNewVersion(doc)}><Icon name="upload" className="mr-1 inline h-4 w-4" />New version</Button>}
                {doc.canEdit && <Button variant="secondary" onClick={() => setEditing({ title: doc.title, description: doc.description || '', category: doc.category, expiryDate: doc.expiryDate?.slice(0, 10) || '' })}><Icon name="pencil" className="mr-1 inline h-4 w-4" />Edit details</Button>}
                {doc.canEdit && <Button variant="danger" onClick={remove}><Icon name="trash" className="mr-1 inline h-4 w-4" />Delete</Button>}
              </div>

              {/* AI summary / question */}
              {can(P.AI_USE) && (
                <section className="mb-5 rounded-xl border border-brand-200 bg-brand-50/60 p-4">
                  <div className="mb-2 flex items-center gap-2 font-semibold text-brand-900"><Icon name="sparkles" className="h-5 w-5" /> Ask AI about this document</div>
                  {!ai?.configured ? (
                    <p className="text-sm text-slate-600">The AI assistant isn't set up on the server yet.</p>
                  ) : !aiReadable(doc.contentType) ? (
                    <p className="text-sm text-slate-600">AI can read PDF, image and text files. Upload a PDF version to use it here.</p>
                  ) : (
                    <form onSubmit={askAi} className="flex flex-col gap-2 sm:flex-row">
                      <input className={`${inputClass} flex-1`} value={aiQuestion} onChange={(e) => setAiQuestion(e.target.value)} maxLength={1000} placeholder="Optional question, e.g. What is the notice period?" />
                      <Button type="submit" disabled={aiBusy || !canAi}>{aiBusy ? 'Reading...' : aiQuestion ? 'Ask' : 'Summarize'}</Button>
                    </form>
                  )}
                  {aiBusy && <p className="mt-3 text-sm text-slate-500">Reading the document...</p>}
                  {aiAnswer && <div className="mt-3 rounded-lg bg-white p-3 shadow-sm"><Markdown text={aiAnswer} /></div>}
                </section>
              )}

              {/* Details */}
              {editing ? (
                <form onSubmit={saveEdit} className="mb-5 space-y-3 rounded-xl border p-4">
                  <Field label="Title"><input className={inputClass} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} required maxLength={200} /></Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Category">
                      <select className={inputClass} value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })}>
                        {meta?.categories.map((c) => <option key={c}>{c}</option>)}
                      </select>
                    </Field>
                    <Field label="Expiry date"><input type="date" className={inputClass} value={editing.expiryDate} onChange={(e) => setEditing({ ...editing, expiryDate: e.target.value })} /></Field>
                  </div>
                  <Field label="Description"><textarea className={inputClass} rows={2} maxLength={1000} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></Field>
                  <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit">Save</Button></div>
                </form>
              ) : (
                <dl className="mb-5 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
                  <div><dt className="text-xs text-slate-400">Category</dt><dd>{doc.category}</dd></div>
                  <div><dt className="text-xs text-slate-400">Visible to</dt><dd>{doc.scope === 'Company' ? 'Everyone' : doc.scope === 'Employee' ? `${doc.employeeName} + HR` : 'Uploader + HR'}</dd></div>
                  <div><dt className="text-xs text-slate-400">File</dt><dd className="truncate">{doc.fileName} · {formatSize(doc.sizeBytes)}</dd></div>
                  <div><dt className="text-xs text-slate-400">Uploaded by</dt><dd>{doc.uploadedByName}</dd></div>
                  <div><dt className="text-xs text-slate-400">Updated</dt><dd>{timeAgo(doc.updatedAt)}</dd></div>
                  <div>
                    <dt className="text-xs text-slate-400">Expires</dt>
                    <dd>{doc.expiryDate ? <>{new Date(doc.expiryDate).toLocaleDateString()} {doc.isExpired && <Badge text="Expired" label="Expired" />}{doc.expiresSoon && <Badge text="Pending" label="Soon" />}</> : '—'}</dd>
                  </div>
                  {doc.description && <div className="col-span-full"><dt className="text-xs text-slate-400">Description</dt><dd className="text-slate-700">{doc.description}</dd></div>}
                </dl>
              )}

              {/* Version history */}
              <h3 className="mb-2 font-semibold text-brand-900">Version history</h3>
              <ol className="space-y-2">
                {detail.versions.map((v) => (
                  <li key={v.version} className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${v.version === doc.currentVersion ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600'}`}>v{v.version}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{v.note || v.fileName}</div>
                      <div className="text-xs text-slate-500">{v.uploadedByName} · {timeAgo(v.uploadedAt)} · {formatSize(v.sizeBytes)}</div>
                    </div>
                    <button onClick={() => downloadFile(doc.id, v.version, v.fileName)} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title={`Download version ${v.version}`}>
                      <Icon name="download" className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      </aside>
    </>
  )
}
