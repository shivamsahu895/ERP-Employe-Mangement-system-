// A popup box. Shows nothing when `open` is false.
// size="lg" makes it wider (used by the user rights editor).
export default function Modal({ open, title, onClose, children, size = 'md' }) {
  if (!open) return null
  const width = size === 'lg' ? 'sm:max-w-3xl' : 'sm:max-w-lg'
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
      <div className={`max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl ${width}`}>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="text-2xl leading-none text-slate-400 hover:text-slate-600" aria-label="Close">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
