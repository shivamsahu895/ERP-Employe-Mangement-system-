# 09 – User Rights (Menu & Screen Permissions)

> **Update:** rights now come from **roles** (Admin Panel → Roles & permissions) **plus** extra rights per user. Leave, Tasks and Reports rights were also added. This chapter explains the basic mechanism; read [chapter 10](10-leave-tasks-reports-rbac.md) for roles and the new modules.

The admin decides, **for each user**:

- which **screens** appear in their ☰ menu
- what they may **do** on each screen (add, edit, delete, see salary, mark as paid, and so on)

Developers call this **RBAC** (Role-Based Access Control) with **per-user permissions**. Most professional ERP systems work this way.

## 1. The rules in plain words

| Rule | Why |
|---|---|
| A right is a text like `employees.edit` (`screen.action`) | Simple to store, check and read |
| **Admin** (System Master) automatically has **every** right, plus the Admin Panel | Someone must always be able to manage the system |
| A new user gets the **starting rights of their role** (HR or Employee) | Quick set-up; the admin fine-tunes afterwards |
| Any action on a screen also needs that screen's **View** right | You can't edit what you can't see |
| The **server checks every request** | Hiding buttons alone is *not* security: anyone can call the API with a tool like Postman |
| Rights are read from the **database** on each request | Changes apply instantly, with no re-login. A disabled user is locked out immediately. |

## 2. All rights

| Screen | Right | Meaning |
|---|---|---|
| Dashboard | `dashboard.view` | See the statistics (the greeting is shown to everyone) |
| Employees | `employees.view` | Open the Employees screen |
| | `employees.create` / `.edit` / `.delete` | Add / edit / delete employees |
| | `employees.salary` | **See and change basic salaries.** Without it, the salary column and field are hidden and the API returns `null` for salaries |
| Departments | `departments.view` / `.create` / `.edit` / `.delete` | Same pattern |
| Attendance | `attendance.view` | See the register |
| | `attendance.mark` | Mark or change attendance |
| Salary & Payroll | `salary.view` | Open the payroll screen; also shows the payroll total on the dashboard |
| | `salary.generate` | Generate monthly salaries |
| | `salary.edit` | Change allowances and deductions |
| | `salary.pay` | Mark salaries as paid |
| Team Chat | `chat.use` | Read and send chat messages |
| (Admin only) | `admin.panel` | Admin Panel: users, rights, announcements |

**Starting rights (role templates):**

| Role | Starting rights |
|---|---|
| **HR** | everything except `salary.pay` (HR prepares payroll; the admin approves the payment) |
| **Employee** | `dashboard.view`, `employees.view`, `departments.view`, `attendance.view`, `chat.use` (view-only) |

## 3. Using it (admin)

1. Go to **Admin Panel**, then **Users, roles & rights**.
2. Click **Rights** next to a user.
3. Tick or untick switches per screen. You can also use the quick options:
   - **Presets:** HR Manager, Employee, Everything, Clear all
   - **Full:** the button on each screen row turns all of that screen's actions on or off
4. Click **Save rights**. The user's menu, pages and buttons update **live**, and they see a toast saying "Access updated".

## 4. Backend: how it is built

### Files (`backend/ErpApi/Authorization/`)

| File | Job |
|---|---|
| `Permissions.cs` | The list of every right, the catalog shown in the editor, and the role templates |
| `HasPermissionAttribute.cs` | The `[HasPermission(...)]` attribute you put on controllers |
| `PermissionPolicy.cs` | Policy provider, requirement and handler: the ASP.NET machinery that runs the check |
| `PermissionService.cs` | Answers "does user X have right Y?" by reading the database |

### Database

New table **`UserPermissions`** (`Id`, `UserId`, `Permission`), with one row per right per user. There is a unique index on (UserId, Permission). It was added with the migration `AddUserPermissions`.

### Protecting an endpoint takes one line

```csharp
[HttpPost]
[HasPermission(Permissions.EmployeesCreate)]          // needs this right
public async Task<ActionResult<EmployeeDto>> Create(EmployeeDto dto) { ... }

[HttpGet]
[HasPermission(Permissions.DepartmentsView, Permissions.EmployeesView)]  // needs ANY of these
public async Task<...> GetAll() { ... }
```

### What happens on a request

```
Request with JWT
  │
  ├─ Authentication: is the token valid? ─────────── no → 401 Unauthorized
  │
  ├─ [HasPermission("employees.create")]
  │     = [Authorize(Policy = "perm:employees.create")]
  │
  ├─ PermissionPolicyProvider builds the policy from the name "perm:..."
  │
  ├─ PermissionHandler → PermissionService.HasAnyAsync(user, "employees.create")
  │        reads the user's Role, IsActive and rights from the DATABASE
  │        Admin → all rights · disabled → no rights · else → their rows
  │
  └─ has the right? ─── no → 403 Forbidden
                    └── yes → the controller action runs
```

**Why a policy provider?** Without it you would have to register one policy per right in `Program.cs`. The provider creates them automatically from the name.

### Field-level security (salary)

Some data is protected **inside** a screen. Employees can be viewed without seeing salaries:

```csharp
var showSalary = await _permissions.HasAnyAsync(User, Permissions.EmployeesSalary);
BasicSalary = showSalary ? e.BasicSalary : null;     // hidden in the JSON
...
if (canChangeSalary) e.BasicSalary = d.BasicSalary ?? 0;  // ignored on save without the right
```

The dashboard does the same with the payroll total (`salary.view`).

### Notifications respect rights too

`NotifyAllAsync(..., requiredPermission: Permissions.SalaryView)` sends salary news only to admins and to users who can see salaries.

### Admin API

| Method | URL | Purpose |
|---|---|---|
| GET | `/api/users/permission-catalog` | Screens, actions and templates (builds the editor) |
| GET | `/api/users/{id}/permissions` | A user's current rights |
| PUT | `/api/users/{id}/permissions` | `{ "permissions": ["employees.view", ...] }` replaces all of them. Unknown rights → 400. Admin users → 400. "View" is added automatically. |
| GET | `/api/auth/me` | My name, role and rights (React uses it to refresh) |

After saving, the server pushes `PermissionsChanged` through SignalR to that user's open tabs.

## 5. Frontend: how it is built

| File | Job |
|---|---|
| `src/utils/permissions.js` | `P.EMPLOYEES_EDIT = 'employees.edit'` and so on, the same names as the backend |
| `src/context/AuthContext.jsx` | Stores `user.permissions`, provides **`can(...)`** and `refreshUser()` (calls `/auth/me`) |
| `src/routes/RequirePermission.jsx` | Route guard that shows the **Access denied** page (`pages/AccessDenied.jsx`) |
| `src/context/RealtimeContext.jsx` | On `PermissionsChanged` it calls `refreshUser()` and shows a toast, so the whole UI updates |
| `src/components/RightsEditor.jsx` | The admin's editor (presets, Full per screen, switch per action) |

**Using `can()` in any component:**

```jsx
const { can } = useAuth()

{can(P.EMPLOYEES_CREATE) && <Button>+ Add Employee</Button>}
{can(P.EMPLOYEES_SALARY) && <td>{money(e.basicSalary)}</td>}
```

**Protecting a route:**

```jsx
<Route element={<RequirePermission perm={P.SALARY_VIEW} />}>
  <Route path="/salary" element={<Salary />} />
</Route>
```

**The menu filters itself.** Each item in `SideMenu.jsx` has a `perm`. Items the user doesn't have are removed, and empty sections disappear.

**Without any edit rights, a page shows a "👁 View only" badge** instead of action buttons.

## 6. Adding a new right later (example: "Export employees")

1. **Backend:** add `public const string EmployeesExport = "employees.export";` and put `new(EmployeesExport, "Export")` into the Employees module in `Permissions.cs`.
2. **Backend:** put `[HasPermission(Permissions.EmployeesExport)]` on the new endpoint.
3. **Frontend:** add `EMPLOYEES_EXPORT: 'employees.export'` to `permissions.js`, then use `can(P.EMPLOYEES_EXPORT)` around the button.

The Rights editor shows the new switch automatically, because it reads the catalog from the API.

## 7. Test it yourself

1. As admin: **Admin Panel**, then **+ Add User**, with role **Employee**.
2. Log in as that user in another browser or a private window. Their menu shows only Dashboard, Employees, Departments, Attendance and Chat. There is no salary column and no buttons, and `/salary` shows **Access denied**.
3. As admin: **Rights**, then tick *Attendance → Mark / change*, then **Save**.
4. In the other window the toast "Access updated" appears and the attendance buttons appear, **without reloading**.
