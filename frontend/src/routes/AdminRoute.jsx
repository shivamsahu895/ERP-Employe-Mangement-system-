import { Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { P } from '../utils/permissions.js'
import AccessDenied from '../pages/AccessDenied.jsx'

// Only Admins may open these pages. (The API checks the right too – never trust the browser alone.)
export default function AdminRoute() {
  const { can } = useAuth()
  return can(P.ADMIN_PANEL) ? <Outlet /> : <AccessDenied />
}
