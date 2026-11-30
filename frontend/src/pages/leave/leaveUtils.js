// Small helpers shared by the Leave screens.

// Same rule as the server: count Monday–Friday between two dates (both included).
export function workingDays(start, end) {
  if (!start || !end) return 0
  let count = 0
  for (let d = new Date(start + 'T00:00:00'); d <= new Date(end + 'T00:00:00'); d.setDate(d.getDate() + 1)) {
    const day = d.getDay()
    if (day !== 0 && day !== 6) count++
  }
  return count
}

// "2026-10-12T00:00:00" -> "12 Oct 2026"
export const fmtDate = (value) =>
  new Date(String(value).slice(0, 10) + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

export const dateRange = (r) => {
  const a = fmtDate(r.startDate)
  return r.startDate.slice(0, 10) === r.endDate.slice(0, 10) ? a + (r.isHalfDay ? ' (half day)' : '') : `${a} – ${fmtDate(r.endDate)}`
}

export const days = (n) => `${Number(n)} day${Number(n) === 1 ? '' : 's'}`
