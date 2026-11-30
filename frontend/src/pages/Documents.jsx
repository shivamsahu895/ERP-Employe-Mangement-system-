import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api, { errorMessage } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useRealtime } from '../context/RealtimeContext.jsx'
import Icon from '../components/Icon.jsx'
import { Alert, Badge, Button, Empty, PageHeader, Tabs, fieldClass, inputClass } from '../components/ui.jsx'
import { P } from '../utils/permissions.js'
import { timeAgo } from '../utils/format.js'
import { fileKind, formatSize } from '../utils/files.js'
import UploadDocumentModal from './documents/UploadDocumentModal.jsx'
import DocumentPanel from './documents/DocumentPanel.jsx'

// Document management: company documents, my files, employee files (HR).
export default function Documents() {
  const { can } = useAuth()
  const { showToast } = useRealtime()
  const isManager = can(P.DOCUMENTS_MANAGE)
  const canUpload = can(P.DOCUMENTS_UPLOAD, P.DOCUMENTS_MANAGE)
  const [searchParams, setSearchParams] = useSearchParams()
  const [view, setView] = useState('all')
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [docs, setDocs] = useState(null)
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(undefined) // undefined = closed, null = new, doc = new version
  const [openId, setOpenId] = useState(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    api.get('/documents/meta').then(({ data }) => setMeta(data)).catch(() => {})
  }, [])

  const load = useCallback(() => {
    api.get('/documents', { params: { view, category: category || undefined, search: search || undefined } })
      .then(({ data }) => setDocs(data))
      .catch((err) => setError(errorMessage(err)))
  }, [view, category, search])
  useEffect(load, [load])

  // Links from notifications: /documents?open=12
  useEffect(() => {
    const id = searchParams.get('open')
    if (id) {
      setOpenId(Number(id))
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const tabs = [
    { id: 'all', label: 'All' },
    { id: 'company', label: '🏢 Company' },
    { id: 'mine', label: '👤 My files' },
    ...(isManager ? [{ id: 'employees', label: '🗂️ Employee files' }] : []),
  ]
  const expiring = docs?.filter((d) => d.isExpired || d.expiresSoon).length || 0

  return (
    <>
      <PageHeader title="📁 Documents">
        {canUpload && <Button onClick={() => setUploading(null)}><Icon name="upload" className="mr-1 inline h-4 w-4" />Upload</Button>}
      </PageHeader>
      <Tabs tabs={tabs} active={view} onChange={setView} />

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <input className={`${inputClass} sm:max-w-sm`} placeholder="Search title, file name, description..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className={fieldClass} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {meta?.categories.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      {expiring > 0 && <div className="mb-4 rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-800">⏳ {expiring} document{expiring === 1 ? '' : 's'} expired or expiring within 30 days.</div>}
      <Alert message={error} />

      {!docs ? <p className="text-slate-500">Loading...</p> : docs.length === 0 ? (
        <Empty icon="📁" title="No documents here" text={canUpload ? 'Click “Upload” to add one.' : undefined} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {docs.map((d) => {
            const kind = fileKind(d.contentType, d.fileName)
            return (
              <button key={d.id} onClick={() => setOpenId(d.id)} className="card-hover flex flex-col rounded-xl bg-white p-4 text-left shadow-sm">
                <div className="flex items-start gap-3">
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${kind.className}`}>{kind.label}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-slate-900" title={d.title}>{d.title}</div>
                    <div className="truncate text-xs text-slate-500">{d.fileName} · {formatSize(d.sizeBytes)}{d.currentVersion > 1 && ` · v${d.currentVersion}`}</div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-800">{d.category}</span>
                  {d.scope === 'Company' ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">🏢 Company</span>
                    : d.scope === 'Employee' ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">👤 {d.employeeName}</span>
                      : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">🔒 Private</span>}
                  {d.isExpired && <Badge text="Absent" label="Expired" />}
                  {d.expiresSoon && <Badge text="Pending" label="Expires soon" />}
                </div>
                <div className="mt-3 text-xs text-slate-400">Updated {timeAgo(d.updatedAt)} by {d.uploadedByName}</div>
              </button>
            )
          })}
        </div>
      )}

      <DocumentPanel
        docId={openId}
        version={version}
        meta={meta}
        onClose={() => setOpenId(null)}
        onChanged={load}
        onNewVersion={(doc) => setUploading(doc)}
      />
      <UploadDocumentModal
        open={uploading !== undefined}
        doc={uploading}
        meta={meta}
        onClose={() => setUploading(undefined)}
        onSaved={() => {
          showToast(uploading ? 'New version uploaded' : 'Document uploaded', uploading?.title || '', 'success')
          setUploading(undefined)
          setVersion((v) => v + 1)
          load()
        }}
      />
    </>
  )
}
