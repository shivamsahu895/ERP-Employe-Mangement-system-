import Icon from './Icon.jsx'

// The grid of screens × actions with a switch per right.
//  catalog  : { modules: [{ key, name, description, actions: [{ key, label }] }] }
//  selected : Set of ticked rights (editable)
//  locked   : Set of rights that are ON but can't be changed here (e.g. "from role")
//  onChange : (newSet) => void
// Rules (same as the server):
//  - ticking any action also ticks that screen's first action ("view")
//  - unticking "view" removes the other actions of that screen
export default function PermissionMatrix({ catalog, selected, locked = new Set(), lockedLabel = 'role', onChange }) {
  const has = (key) => selected.has(key) || locked.has(key)

  function toggle(module, key) {
    if (locked.has(key)) return
    const next = new Set(selected)
    const viewKey = module.actions[0].key
    if (next.has(key)) {
      next.delete(key)
      if (key === viewKey) module.actions.forEach((a) => next.delete(a.key))
    } else {
      next.add(key)
      if (!locked.has(viewKey)) next.add(viewKey)
    }
    onChange(next)
  }

  function toggleModule(module) {
    const editable = module.actions.filter((a) => !locked.has(a.key))
    const allOn = module.actions.every((a) => has(a.key))
    const next = new Set(selected)
    editable.forEach((a) => (allOn ? next.delete(a.key) : next.add(a.key)))
    onChange(next)
  }

  return (
    <div className="divide-y rounded-xl border border-slate-200">
      {catalog.modules.map((m) => {
        const on = m.actions.filter((a) => has(a.key)).length
        const visible = has(m.actions[0].key)
        const full = on === m.actions.length
        return (
          <div key={m.key} className={`p-4 transition-colors ${visible ? 'bg-white' : 'bg-slate-50/70'}`}>
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 font-semibold text-brand-950">
                  {m.name}
                  {!visible && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-500">Hidden</span>}
                </div>
                <div className="text-xs text-slate-500">{m.description}</div>
              </div>
              <button type="button" onClick={() => toggleModule(m)}
                className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold ${full ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                {full ? '✓ Full' : `${on}/${m.actions.length}`}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {m.actions.map((a, i) => {
                const isLocked = locked.has(a.key)
                const checked = has(a.key)
                return (
                  <label key={a.key}
                    title={isLocked ? `Given by the ${lockedLabel} – change it there` : undefined}
                    className={`flex select-none items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition ${
                      isLocked ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500'
                        : checked ? 'cursor-pointer border-brand-600 bg-brand-50 font-medium text-brand-900'
                          : 'cursor-pointer border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}>
                    <input type="checkbox" className="sr-only" checked={checked} disabled={isLocked} onChange={() => toggle(m, a.key)} />
                    <span className={`flex h-4 w-4 items-center justify-center rounded border ${
                      isLocked ? 'border-slate-400 bg-slate-400 text-white' : checked ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 bg-white'}`}>
                      {checked && <Icon name="check" className="h-3 w-3" strokeWidth={3} />}
                    </span>
                    {a.label}
                    {isLocked && <span className="text-[10px] uppercase tracking-wide text-slate-400">{lockedLabel}</span>}
                    {!isLocked && i === 0 && <span className="text-[10px] uppercase tracking-wide text-slate-400">screen</span>}
                  </label>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
