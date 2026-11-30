import api from '../api/client.js'

// 1536000 -> "1.5 MB"
export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

// A coloured label per file type (shown on document cards).
export function fileKind(contentType = '', fileName = '') {
  const ext = fileName.split('.').pop()?.toUpperCase() || 'FILE'
  if (contentType === 'application/pdf') return { label: 'PDF', className: 'bg-red-100 text-red-700' }
  if (contentType.startsWith('image/')) return { label: ext, className: 'bg-violet-100 text-violet-700' }
  if (contentType.includes('word')) return { label: 'DOCX', className: 'bg-sky-100 text-sky-700' }
  if (contentType.includes('sheet') || contentType === 'text/csv') return { label: ext, className: 'bg-emerald-100 text-emerald-700' }
  if (contentType.includes('presentation')) return { label: 'PPTX', className: 'bg-amber-100 text-amber-800' }
  return { label: ext, className: 'bg-slate-100 text-slate-600' }
}

// Can the browser show it inside the page?
export const canPreview = (contentType = '') =>
  contentType === 'application/pdf' || contentType.startsWith('image/') || contentType.startsWith('text/')

// Files need the login token, so a plain <a href> won't work.
// We download the file with axios (which adds the token) and give the browser a temporary "blob:" URL.
export async function fetchFileUrl(docId, version, inline = true) {
  const res = await api.get(`/documents/${docId}/file`, { params: { version, inline }, responseType: 'blob' })
  return URL.createObjectURL(res.data)
}

export async function downloadFile(docId, version, fileName) {
  const url = await fetchFileUrl(docId, version, false)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
