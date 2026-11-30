import { Link } from 'react-router-dom'
import Icon from '../components/Icon.jsx'

// Shown when a user opens a screen they have no right to.
export default function AccessDenied() {
  return (
    <div className="mx-auto mt-10 max-w-md animate-fade-up rounded-2xl bg-white p-8 text-center shadow-sm">
      <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-50 text-red-600">
        <Icon name="shield" className="h-8 w-8" />
      </span>
      <p className="mt-4 text-sm font-semibold uppercase tracking-wider text-red-600">Error 403</p>
      <h1 className="mt-1 text-2xl font-bold text-brand-950">Access denied</h1>
      <p className="mt-2 text-sm text-slate-500">
        You don't have permission to open this screen. If you need access, ask your administrator to update your user rights.
      </p>
      <Link to="/" className="mt-6 inline-flex h-10 items-center rounded-lg bg-brand-700 px-5 text-sm font-semibold text-white hover:bg-brand-800">
        Back to home
      </Link>
    </div>
  )
}
