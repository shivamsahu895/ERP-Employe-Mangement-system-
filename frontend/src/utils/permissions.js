// The same right names as the backend (backend/ErpApi/Authorization/Permissions.cs).
// Use them with can():   const { can } = useAuth();  if (can(P.EMPLOYEES_EDIT)) ...
//
// IMPORTANT: hiding a button is only for a nicer screen. The API checks every right
// again on the server, so a user can never do something just by changing the browser code.
export const P = {
  DASHBOARD_VIEW: 'dashboard.view',

  EMPLOYEES_VIEW: 'employees.view',
  EMPLOYEES_CREATE: 'employees.create',
  EMPLOYEES_EDIT: 'employees.edit',
  EMPLOYEES_DELETE: 'employees.delete',
  EMPLOYEES_SALARY: 'employees.salary',

  DEPARTMENTS_VIEW: 'departments.view',
  DEPARTMENTS_CREATE: 'departments.create',
  DEPARTMENTS_EDIT: 'departments.edit',
  DEPARTMENTS_DELETE: 'departments.delete',

  ATTENDANCE_VIEW: 'attendance.view',
  ATTENDANCE_MARK: 'attendance.mark',

  SALARY_VIEW: 'salary.view',
  SALARY_GENERATE: 'salary.generate',
  SALARY_EDIT: 'salary.edit',
  SALARY_PAY: 'salary.pay',

  CHAT_USE: 'chat.use',

  LEAVE_VIEW: 'leave.view',
  LEAVE_APPLY: 'leave.apply',
  LEAVE_APPROVE: 'leave.approve',
  LEAVE_MANAGE: 'leave.manage',

  TASKS_VIEW: 'tasks.view',
  TASKS_CREATE: 'tasks.create',
  TASKS_MANAGE: 'tasks.manage',

  REPORTS_VIEW: 'reports.view',
  REPORTS_EXPORT: 'reports.export',

  DOCUMENTS_VIEW: 'documents.view',
  DOCUMENTS_UPLOAD: 'documents.upload',
  DOCUMENTS_MANAGE: 'documents.manage',

  AI_USE: 'ai.use',

  SELF_CLOCK: 'self.clock',
  SELF_PAYSLIPS: 'self.payslips',

  ADMIN_PANEL: 'admin.panel',
}
