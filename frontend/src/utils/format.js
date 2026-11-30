// Helper functions shared by several pages.

// Role stored in the database -> label shown on screen.
const roleLabels = { Admin: 'System Master', HR: 'HR Manager', Employee: 'Employee' }
export const roleLabel = (role) => roleLabels[role] || role

// "Shivam Kumar Sahu" -> "Shivam"
export const firstName = (fullName = '') => fullName.split(' ')[0] || fullName

// "Shivam Kumar Sahu" -> "SS" (for round avatars)
export const initials = (fullName = '') => {
  const parts = fullName.trim().split(/\s+/)
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

// The API sends UTC times without a "Z"; add it so the browser converts to local time.
export const toDate = (value) => new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : value + 'Z')

// "2026-10-05T10:00:00" -> "5 min ago"
export function timeAgo(value) {
  const seconds = Math.floor((Date.now() - toDate(value).getTime()) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return toDate(value).toLocaleDateString()
}

export const timeOfDay = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}
