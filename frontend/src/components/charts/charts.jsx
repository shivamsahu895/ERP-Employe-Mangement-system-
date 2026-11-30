import { useState } from 'react'
import Icon from '../Icon.jsx'
import { downloadCsv } from '../../utils/csv.js'

// ===================================================================================
// Small, dependency-free chart kit (plain HTML + CSS, so it follows the colour theme).
// Rules used (from the data-viz guide):
//  • Categorical colours in a FIXED order (validated for colour-blind safety):
//      1 blue, 2 orange, 3 aqua, 4 yellow. A series always keeps its colour.
//  • A single series uses the theme colour (bg-brand-600).
//  • Bars ≤ 24px thick, 4px rounded data-end, square at the baseline.
//  • 2px gap between stacked segments. Hairline, recessive grid.
//  • Text is never coloured with the series colour.
//  • Every chart: hover tooltip + legend (2+ series) + "Table" view (+ CSV export).
// ===================================================================================
export const SERIES = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100']

const nf = new Intl.NumberFormat('en-IN')
export const num = (n) => nf.format(Number(n) || 0)

// Rounded, "nice" maximum for an axis: 7 -> 8, 43 -> 50, 1234 -> 1500
function niceMax(v) {
  if (v <= 0) return 1
  const pow = 10 ** Math.floor(Math.log10(v))
  const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
  return steps.map((s) => s * pow).find((s) => s >= v)
}

// ---------- Tooltip that follows the mouse inside a chart ----------
function useTooltip() {
  const [tip, setTip] = useState(null)
  const show = (e, content) => {
    const box = e.currentTarget.closest('[data-chart]').getBoundingClientRect()
    setTip({ x: e.clientX - box.left, y: e.clientY - box.top, content })
  }
  const node = tip && (
    <div
      className="pointer-events-none absolute z-10 min-w-32 -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900 px-3 py-2 text-xs text-white shadow-lg"
      style={{ left: tip.x, top: tip.y - 10 }}
      role="tooltip"
    >
      {tip.content}
    </div>
  )
  return { show, hide: () => setTip(null), node }
}

const TipRow = ({ color, label, value }) => (
  <div className="flex items-center justify-between gap-4">
    <span className="flex items-center gap-1.5">
      {color && <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />}
      {label}
    </span>
    <b className="tabular-nums">{value}</b>
  </div>
)

export function Legend({ items }) {
  return (
    <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {items.map((it) => (
        <span key={it.label} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: it.color }} /> {it.label}
        </span>
      ))}
    </div>
  )
}

// ---------- Card around every chart: title, Table toggle, CSV export ----------
export function ChartCard({ title, subtitle, columns, rows, filename, canExport, children, className = '' }) {
  const [table, setTable] = useState(false)
  return (
    <section className={`rounded-xl bg-white p-5 shadow-sm ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 gap-1">
          <button onClick={() => setTable(!table)} aria-pressed={table} title={table ? 'Show chart' : 'Show as table'}
            className={`rounded-md p-1.5 ${table ? 'bg-brand-100 text-brand-800' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'}`}>
            <Icon name={table ? 'chart' : 'table'} className="h-4 w-4" />
          </button>
          {canExport && (
            <button onClick={() => downloadCsv(filename, columns, rows)} title="Export CSV"
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
              <Icon name="download" className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-400">No data for this period.</p>
      ) : table ? (
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-white text-xs uppercase tracking-wide text-slate-500">
              <tr>{columns.map((c) => <th key={c.key} className="py-2 pr-4">{c.label}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {rows.map((r, i) => (
                <tr key={i}>{columns.map((c) => <td key={c.key} className="py-1.5 pr-4">{c.format ? c.format(r[c.key]) : r[c.key]}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </section>
  )
}

// ---------- Horizontal bars, one series ----------
// rows: [{ label, value }]
export function BarList({ rows, format = num, unit = '' }) {
  const tip = useTooltip()
  const max = Math.max(...rows.map((r) => r.value), 0) || 1
  return (
    <div data-chart className="relative space-y-3" onMouseLeave={tip.hide}>
      {rows.map((r) => (
        <div key={r.label} className="group"
          onMouseMove={(e) => tip.show(e, <TipRow label={r.label} value={`${format(r.value)}${unit}`} />)}>
          <div className="mb-1 text-sm text-slate-700">{r.label}</div>
          <div className="flex items-center gap-2">
            <div className="h-5 flex-1">
              <div className="h-full rounded-r-[4px] bg-brand-600 transition-[width] duration-700 group-hover:bg-brand-700"
                style={{ width: `${Math.max((r.value / max) * 100, r.value > 0 ? 1.5 : 0)}%` }} />
            </div>
            <span className="w-24 shrink-0 text-right text-sm font-medium tabular-nums text-slate-800">{format(r.value)}{unit}</span>
          </div>
        </div>
      ))}
      {tip.node}
    </div>
  )
}

// ---------- Horizontal stacked bars (2+ series) ----------
// rows: [{ label, values: [n, n, ...] }], series: [{ label, color }]
export function StackedBarList({ rows, series }) {
  const tip = useTooltip()
  const max = Math.max(...rows.map((r) => r.values.reduce((a, b) => a + b, 0)), 0) || 1
  return (
    <div data-chart className="relative" onMouseLeave={tip.hide}>
      <Legend items={series} />
      <div className="space-y-3">
        {rows.map((r) => {
          const total = r.values.reduce((a, b) => a + b, 0)
          return (
            <div key={r.label}
              onMouseMove={(e) => tip.show(e, (
                <>
                  <div className="mb-1 font-semibold">{r.label}</div>
                  {series.map((s, i) => <TipRow key={s.label} color={s.color} label={s.label} value={num(r.values[i])} />)}
                </>
              ))}>
              <div className="mb-1 text-sm text-slate-700">{r.label}</div>
              <div className="flex items-center gap-2">
                <div className="flex h-5 flex-1 gap-[2px]" style={{ maxWidth: `${(total / max) * 100}%` }}>
                  {r.values.map((v, i) => v > 0 && (
                    <div key={i} className="h-full first:rounded-l-none last:rounded-r-[4px]" style={{ flexGrow: v, background: series[i].color }} />
                  ))}
                </div>
                <span className="w-10 shrink-0 text-right text-sm font-medium tabular-nums text-slate-800">{total}</span>
              </div>
            </div>
          )
        })}
      </div>
      {tip.node}
    </div>
  )
}

// ---------- Vertical columns over time, one series (e.g. payroll per month) ----------
// rows: [{ label, value, extra? }]
export function ColumnChart({ rows, format = num, tooltip }) {
  const t = useTooltip()
  const max = niceMax(Math.max(...rows.map((r) => r.value), 0))
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max)
  const lastIdx = rows.length - 1
  return (
    <div data-chart className="relative" onMouseLeave={t.hide}>
      <div className="flex h-56 gap-2">
        {/* y-axis labels */}
        <div className="flex w-16 shrink-0 flex-col-reverse justify-between pb-6 text-right text-[11px] tabular-nums text-slate-400">
          {ticks.map((v) => <span key={v} className="-translate-y-1/2 leading-none first:translate-y-0">{format(v)}</span>)}
        </div>
        <div className="relative flex-1">
          {/* hairline grid */}
          <div className="absolute inset-x-0 top-0 bottom-6 flex flex-col-reverse justify-between">
            {ticks.map((v) => <div key={v} className={`h-px ${v === 0 ? 'bg-slate-300' : 'bg-slate-100'}`} />)}
          </div>
          <div className="absolute inset-x-0 top-0 bottom-0 flex">
            {rows.map((r, i) => (
              <div key={r.label} className="group flex flex-1 flex-col items-center"
                onMouseMove={(e) => t.show(e, tooltip ? tooltip(r) : <TipRow label={r.label} value={format(r.value)} />)}>
                <div className="relative flex w-full flex-1 items-end justify-center pb-px">
                  {/* direct label on the latest column only */}
                  {i === lastIdx && r.value > 0 && (
                    <span className="absolute text-[11px] font-semibold tabular-nums text-slate-700" style={{ bottom: `calc(${(r.value / max) * 100}% + 4px)` }}>
                      {format(r.value)}
                    </span>
                  )}
                  <div className="w-full max-w-6 rounded-t-[4px] bg-brand-600 transition-[height] duration-700 group-hover:bg-brand-700"
                    style={{ height: `${(r.value / max) * 100}%` }} />
                </div>
                <div className="h-6 truncate pt-1.5 text-[11px] text-slate-500">{r.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      {t.node}
    </div>
  )
}

// ---------- Vertical stacked columns (e.g. attendance per day) ----------
// rows: [{ label, values: [...] , title }], series: [{ label, color }]
export function StackedColumns({ rows, series, labelEvery = 1 }) {
  const t = useTooltip()
  const max = niceMax(Math.max(...rows.map((r) => r.values.reduce((a, b) => a + b, 0)), 0))
  const ticks = [0, 0.5, 1].map((f) => f * max)
  return (
    <div data-chart className="relative" onMouseLeave={t.hide}>
      <Legend items={series} />
      <div className="flex h-52 gap-2">
        <div className="flex w-6 shrink-0 flex-col-reverse justify-between pb-5 text-right text-[11px] tabular-nums text-slate-400">
          {ticks.map((v) => <span key={v} className="-translate-y-1/2 leading-none first:translate-y-0">{num(v)}</span>)}
        </div>
        <div className="relative flex-1">
          <div className="absolute inset-x-0 top-0 bottom-5 flex flex-col-reverse justify-between">
            {ticks.map((v) => <div key={v} className={`h-px ${v === 0 ? 'bg-slate-300' : 'bg-slate-100'}`} />)}
          </div>
          <div className="absolute inset-0 flex gap-px">
            {rows.map((r, i) => {
              const total = r.values.reduce((a, b) => a + b, 0)
              return (
                <div key={r.label} className="group flex min-w-0 flex-1 flex-col items-center"
                  onMouseMove={(e) => t.show(e, (
                    <>
                      <div className="mb-1 font-semibold">{r.title || r.label}</div>
                      {series.map((s, k) => <TipRow key={s.label} color={s.color} label={s.label} value={num(r.values[k])} />)}
                    </>
                  ))}>
                  <div className="flex w-full flex-1 flex-col justify-end pb-px group-hover:bg-slate-50">
                    <div className="mx-auto flex w-full max-w-6 flex-col-reverse gap-[2px]" style={{ height: `${(total / max) * 100}%` }}>
                      {r.values.map((v, k) => v > 0 && (
                        <div key={k} className="w-full last:rounded-t-[4px]" style={{ flexGrow: v, background: series[k].color }} />
                      ))}
                    </div>
                  </div>
                  <div className="h-5 pt-1 text-[10px] tabular-nums text-slate-400">{i % labelEvery === 0 ? r.label : ''}</div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {t.node}
    </div>
  )
}

// ---------- Stat tile ----------
export function StatTile({ label, value, note, tone }) {
  return (
    <div className="card-hover rounded-xl bg-white p-4 shadow-sm">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-slate-900">{value}</div>
      {note && <div className={`mt-0.5 text-xs ${tone === 'bad' ? 'font-medium text-red-600' : 'text-slate-500'}`}>{note}</div>}
    </div>
  )
}
