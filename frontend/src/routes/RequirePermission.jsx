import { Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import AccessDenied from '../pages/AccessDenied.jsx'

// Wrap routes that need a right:
//   <Route element={<RequirePermission perm={P.SALARY_VIEW} />}> ... </Route>
//   perm can also be a list – then ANY one of them is enough.
// Users without the right see the "Access denied" page instead of the screen.
// (The API refuses their requests too – this is just the friendly front door.)
export default function RequirePermission({ perm }) {
  const { can } = useAuth()
  return can(...[].concat(perm)) ? <Outlet /> : <AccessDenied />
}
