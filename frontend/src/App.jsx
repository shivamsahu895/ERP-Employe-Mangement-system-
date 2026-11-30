import { Navigate, Route, Routes } from 'react-router-dom'
import MainLayout from './layouts/MainLayout.jsx'
import ProtectedRoute from './routes/ProtectedRoute.jsx'
import AdminRoute from './routes/AdminRoute.jsx'
import RequirePermission from './routes/RequirePermission.jsx'
import { RealtimeProvider } from './context/RealtimeContext.jsx'
import { P } from './utils/permissions.js'
import Login from './pages/Login.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Employees from './pages/Employees.jsx'
import Departments from './pages/Departments.jsx'
import Attendance from './pages/Attendance.jsx'
import Salary from './pages/Salary.jsx'
import Chat from './pages/Chat.jsx'
import AdminPanel from './pages/AdminPanel.jsx'
import Leave from './pages/Leave.jsx'
import Tasks from './pages/Tasks.jsx'
import Reports from './pages/Reports.jsx'
import Notifications from './pages/Notifications.jsx'
import Documents from './pages/Documents.jsx'
import { AiProvider } from './context/AiContext.jsx'

// All the URLs of the website live here.
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      {/* Everything inside ProtectedRoute needs a login.
          RealtimeProvider opens the live SignalR connection only for logged-in users. */}
      <Route element={<ProtectedRoute />}>
        <Route
          element={
            <RealtimeProvider>
              <AiProvider>
                <MainLayout />
              </AiProvider>
            </RealtimeProvider>
          }
        >
          {/* For every logged-in user */}
          <Route path="/" element={<Dashboard />} />
          <Route path="/notifications" element={<Notifications />} />

          {/* Each screen needs its "view" right; others see "Access denied". */}
          <Route element={<RequirePermission perm={P.EMPLOYEES_VIEW} />}>
            <Route path="/employees" element={<Employees />} />
          </Route>
          <Route element={<RequirePermission perm={P.DEPARTMENTS_VIEW} />}>
            <Route path="/departments" element={<Departments />} />
          </Route>
          <Route element={<RequirePermission perm={P.ATTENDANCE_VIEW} />}>
            <Route path="/attendance" element={<Attendance />} />
          </Route>
          <Route element={<RequirePermission perm={P.SALARY_VIEW} />}>
            <Route path="/salary" element={<Salary />} />
          </Route>
          <Route element={<RequirePermission perm={P.LEAVE_VIEW} />}>
            <Route path="/leave" element={<Leave />} />
          </Route>
          <Route element={<RequirePermission perm={P.TASKS_VIEW} />}>
            <Route path="/tasks" element={<Tasks />} />
          </Route>
          <Route element={<RequirePermission perm={P.REPORTS_VIEW} />}>
            <Route path="/reports" element={<Reports />} />
          </Route>
          <Route element={<RequirePermission perm={[P.DOCUMENTS_VIEW, P.DOCUMENTS_MANAGE]} />}>
            <Route path="/documents" element={<Documents />} />
          </Route>
          <Route element={<RequirePermission perm={P.CHAT_USE} />}>
            <Route path="/chat" element={<Chat />} />
          </Route>

          {/* Admin only */}
          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<AdminPanel />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
