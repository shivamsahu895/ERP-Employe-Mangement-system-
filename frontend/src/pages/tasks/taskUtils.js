// Shared constants for the task screens (same values as the API).
export const STATUSES = [
  { id: 'Todo', label: 'To do' },
  { id: 'InProgress', label: 'In progress' },
  { id: 'Review', label: 'Review' },
  { id: 'Done', label: 'Done' },
]
export const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent']
export const statusLabel = (id) => STATUSES.find((s) => s.id === id)?.label || id

// "2026-10-12T00:00:00" -> "12 Oct"
export const shortDate = (v) => (v ? new Date(v.slice(0, 10) + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '')

export function dueText(t) {
  if (!t.dueDate) return null
  const due = new Date(t.dueDate.slice(0, 10) + 'T00:00:00')
  const today = new Date(new Date().toDateString())
  const diff = Math.round((due - today) / 86400000)
  if (t.status === 'Done') return `Due ${shortDate(t.dueDate)}`
  if (diff < 0) return `Overdue · ${shortDate(t.dueDate)}`
  if (diff === 0) return 'Due today'
  if (diff === 1) return 'Due tomorrow'
  return `Due ${shortDate(t.dueDate)}`
}
