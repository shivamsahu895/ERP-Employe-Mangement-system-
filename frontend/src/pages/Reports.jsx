import { useEffect, useState } from 'react'
import api, { errorMessage } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { Alert, PageHeader, money, fieldClass } from '../components/ui.jsx'
import { BarList, ChartCard, ColumnChart, SERIES, StackedBarList, StackedColumns, StatTile, num } from '../components/charts/charts.jsx'
import { P } from '../utils/permissions.js'

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

// Short money for axes: 1,25,000 -> ₹1.3L, 2,50,00,000 -> ₹2.5Cr
const shortMoney = (n) => (n >= 1e7 ? `₹${(n / 1e7).toFixed(1)}Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1)}L` : n >= 1e3 ? `₹${(n / 1e3).toFixed(0)}K` : `₹${num(n)}`)

// Fixed colour per category (never re-coloured when a filter changes the data).
const attendanceSeries = [
  { key: 'present', label: 'Present', color: SERIES[0] },
  { key: 'absent', label: 'Absent', color: SERIES[1] },
  { key: 'leave', label: 'On leave', color: SERIES[2] },
  { key: 'halfDay', label: 'Half day', color: SERIES[3] },
]
const taskSeries = [
  { key: 'todo', label: 'To do', color: SERIES[0] },
  { key: 'inProgress', label: 'In progress', color: SERIES[1] },
  { key: 'review', label: 'Review', color: SERIES[2] },
  { key: 'done', label: 'Done', color: SERIES[3] },
]

export default function Reports() {
  const { can } = useAuth()
  const canExport = can(P.REPORTS_EXPORT)
  const now = new Date()
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(now.getFullYear())
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setError('')
    api.get('/reports/overview', { params: { month, year } })
      .then(({ data }) => setData(data))
      .catch((err) => setError(errorMessage(err)))
  }, [month, year])

  const period = `${months[month - 1]} ${year}`
  const k = data?.kpis

  return (
    <>
      <PageHeader title="📊 Reports & Analytics">
        {/* Filters: one row above all charts */}
        <select className={`${fieldClass}`} value={month} onChange={(e) => setMonth(Number(e.target.value))} aria-label="Month">
          {months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select className={`${fieldClass}`} value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">
          {[0, 1, 2, 3].map((i) => <option key={i}>{now.getFullYear() - i}</option>)}
        </select>
      </PageHeader>
      <Alert message={error} />
      {!data && !error && <p className="text-slate-500">Loading...</p>}

      {data && (
        <>
          {/* ===== KPI tiles ===== */}
          <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
            <StatTile label="Active employees" value={num(k.activeEmployees)} note={`${k.newJoiners} joined in ${year}`} />
            <StatTile label="Attendance rate" value={k.attendanceRate == null ? '—' : `${k.attendanceRate}%`} note={period} />
            <StatTile label="Leave days taken" value={num(k.leaveDaysTaken)} note={`${k.pendingLeave} pending · ${year}`} />
            <StatTile label="Open tasks" value={num(k.openTasks)} note={k.overdueTasks ? `${k.overdueTasks} overdue` : 'none overdue'} tone={k.overdueTasks ? 'bad' : undefined} />
            <StatTile label="Task completion" value={k.completionRate == null ? '—' : `${k.completionRate}%`} note="of all tasks" />
            <StatTile label="Average salary" value={k.averageSalary == null ? '🔒' : money(k.averageSalary)} note={k.averageSalary == null ? 'needs salary access' : 'basic, per month'} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Daily attendance */}
            <ChartCard
              className="lg:col-span-2"
              title="Daily attendance"
              subtitle={`${period} · ${num(data.attendance.present)} present, ${num(data.attendance.absent)} absent, ${num(data.attendance.leave)} on leave, ${num(data.attendance.halfDay)} half day`}
              filename={`attendance-${year}-${month}.csv`}
              canExport={canExport}
              columns={[{ key: 'date', label: 'Date' }, ...attendanceSeries.map((s) => ({ key: s.key, label: s.label }))]}
              rows={data.attendance.daily.map((d) => ({ ...d, date: d.date.slice(0, 10) }))}
            >
              <StackedColumns
                series={attendanceSeries}
                labelEvery={window.innerWidth < 640 ? 5 : 2}
                rows={data.attendance.daily.map((d) => ({
                  label: String(new Date(d.date).getDate()),
                  title: new Date(d.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
                  values: attendanceSeries.map((s) => d[s.key]),
                }))}
              />
            </ChartCard>

            {/* Headcount */}
            <ChartCard
              title="Headcount by department"
              subtitle="Active employees today"
              filename="headcount.csv"
              canExport={canExport}
              columns={[{ key: 'department', label: 'Department' }, { key: 'count', label: 'Employees' }]}
              rows={data.headcount}
            >
              <BarList rows={data.headcount.map((h) => ({ label: h.department, value: h.count }))} />
            </ChartCard>

            {/* Leave by type */}
            <ChartCard
              title="Leave taken by type"
              subtitle={`Approved days in ${year}`}
              filename={`leave-by-type-${year}.csv`}
              canExport={canExport}
              columns={[{ key: 'type', label: 'Leave type' }, { key: 'days', label: 'Days' }]}
              rows={data.leaveByType}
            >
              <BarList rows={data.leaveByType.map((l) => ({ label: l.type, value: Number(l.days) }))} unit=" d" />
            </ChartCard>

            {/* Tasks by person */}
            <ChartCard
              title="Tasks by person"
              subtitle="Current status of each person's tasks (top 8)"
              filename="tasks-by-person.csv"
              canExport={canExport}
              columns={[{ key: 'assignee', label: 'Person' }, ...taskSeries.map((s) => ({ key: s.key, label: s.label })), { key: 'overdue', label: 'Overdue' }]}
              rows={data.tasksByAssignee}
            >
              <StackedBarList series={taskSeries} rows={data.tasksByAssignee.map((t) => ({ label: t.overdue ? `${t.assignee}  ·  ${t.overdue} overdue` : t.assignee, values: taskSeries.map((s) => t[s.key]) }))} />
            </ChartCard>

            {/* Leave requests by status */}
            <ChartCard
              title="Leave requests by status"
              subtitle={`All requests in ${year}`}
              filename={`leave-status-${year}.csv`}
              canExport={canExport}
              columns={[{ key: 'status', label: 'Status' }, { key: 'count', label: 'Requests' }]}
              rows={data.leaveByStatus.some((s) => s.count > 0) ? data.leaveByStatus : []}
            >
              <BarList rows={data.leaveByStatus.map((s) => ({ label: s.status, value: s.count }))} />
            </ChartCard>

            {/* Money: only with salary access */}
            {data.payrollTrend ? (
              <>
                <ChartCard
                  title="Payroll trend"
                  subtitle="Net salary generated, last 6 months"
                  filename="payroll-trend.csv"
                  canExport={canExport}
                  columns={[{ key: 'label', label: 'Month' }, { key: 'net', label: 'Net payroll' }, { key: 'paid', label: 'Paid' }]}
                  rows={data.payrollTrend}
                >
                  <ColumnChart
                    format={shortMoney}
                    rows={data.payrollTrend.map((p) => ({ label: p.label.split(' ')[0], value: Number(p.net), paid: Number(p.paid), full: p.label }))}
                    tooltip={(r) => (
                      <>
                        <div className="mb-1 font-semibold">{r.full}</div>
                        <div className="flex justify-between gap-4"><span>Net payroll</span><b>{money(r.value)}</b></div>
                        <div className="flex justify-between gap-4"><span>Already paid</span><b>{money(r.paid)}</b></div>
                      </>
                    )}
                  />
                </ChartCard>
                <ChartCard
                  title="Salary cost by department"
                  subtitle={`Net salary, ${period}`}
                  filename={`salary-by-department-${year}-${month}.csv`}
                  canExport={canExport}
                  columns={[{ key: 'department', label: 'Department' }, { key: 'net', label: 'Net salary' }]}
                  rows={data.salaryByDepartment}
                >
                  <BarList rows={data.salaryByDepartment.map((s) => ({ label: s.department, value: Number(s.net) }))} format={(v) => money(v)} />
                </ChartCard>
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 lg:col-span-2">
                🔒 Payroll charts are hidden – they need the <b>Salary → View</b> right.
              </div>
            )}
          </div>
          {!canExport && <p className="mt-4 text-xs text-slate-400">CSV export is not enabled for your account.</p>}
        </>
      )}
    </>
  )
}
