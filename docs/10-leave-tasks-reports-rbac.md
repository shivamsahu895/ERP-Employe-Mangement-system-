# 10 – Leave, Tasks, Notifications, Reports & Role-Based Access

This chapter covers the newest modules. Every one of them follows the same rights system as chapter 09, and every business rule is enforced **on the server**.

## 0. What changed in the database (migration `AddLeaveTasksRoles`)

| Table | Purpose |
|---|---|
| `Roles`, `RolePermissions` | Named roles and the rights of each role |
| `Users.EmployeeId` | Links a login to an employee record (needed for "my leave") |
| `LeaveTypes` | Casual 12 · Sick 10 · Earned 15 · Unpaid (no limit), all editable |
| `LeaveRequests` | One leave application, with status and reviewer details |
| `Tasks`, `TaskComments` | The task board and the comments on each task |

New rights:

| Screen | Right |
|---|---|
| Leave | `leave.view`, `leave.apply`, `leave.approve`, `leave.manage` |
| Tasks | `tasks.view`, `tasks.create`, `tasks.manage` |
| Reports | `reports.view`, `reports.export` |

---

## 1. Role-based access (RBAC) – roles + extra rights

```
effective rights of a user  =  rights of their ROLE  +  EXTRA rights given to that user
Admin role                  =  every right (locked)
disabled user               =  no rights
```

- **Admin Panel → Roles & permissions:**
  - create a role (for example "Accountant" or "Team Lead") and tick its rights in the same matrix used before
  - use "Start from: HR Manager / Employee / Everything / Clear all" as a starting point
  - rename a role, and every user in it moves to the new name automatically
  - a role that still has users can't be deleted; **Admin** is a locked system role
- **Admin Panel → Users → Rights** shows the role's rights greyed out ("ROLE") and lets you tick **extra** rights for that one person.
- When a role's rights change, every user in that role gets `PermissionsChanged` through SignalR, and their menu updates **live**.

**Code:**

| File | What it does |
|---|---|
| `Authorization/PermissionService.cs` | `GetForUserAsync` merges `RolePermissions` (by role name) and `UserPermissions`. `UsersWithAsync(right)` finds who should receive a notification. |
| `Controllers/RolesController.cs` | Role CRUD. Its `Clean()` adds a screen's ".view" right whenever another action on that screen is ticked. |
| `Data/DbSeeder.cs` | Creates Admin, HR and Employee from `Permissions.RoleTemplates`, and **upgrades** older databases by adding the new rights to HR and Employee once |
| frontend `components/PermissionMatrix.jsx` | The switch grid, shared by the role editor and the user editor (the `locked` prop greys out role rights) |
| frontend `pages/admin/RolesManager.jsx` | The Roles tab |

---

## 2. Leave management

### Rules (all checked in `Controllers/LeaveController.cs`)

| Rule | How |
|---|---|
| Only **Mon–Fri** count | `WorkingDays(start, end)` skips Saturday and Sunday. Weekend-only requests are rejected. |
| **Half day** = 0.5 | Only allowed when the start and end date are the same |
| No **overlaps** | No two pending or approved requests of one employee may share a date |
| **Balance** | For paid types: approved + pending + new ≤ yearly allowance |
| No **self-approval** | Approvers can't approve or reject their own leave (Admin is the exception) |
| Approval → **attendance** | Each approved full day is written into Attendance as "Leave" |
| **Unpaid** leave → **salary** | `SalariesController.Generate` adds approved unpaid days in the month to the deduction (basic ÷ 30 × days) |
| **Cancel** | The employee can cancel a *pending* request. A leave manager can also cancel an *approved* one, which removes its attendance marks. |

### Screens (`/leave`)

| Tab | Needs | What it shows |
|---|---|---|
| My leave | `leave.view` | Balance cards for each type, with a meter (used = dark, pending = light), my requests, Cancel, **Apply** (`leave.apply`) |
| Team calendar | `leave.view` | Month grid (approved = solid, pending = dashed). On phones it becomes a list. Reasons stay private. |
| Approvals | `leave.approve` / `leave.manage` | Status filter, Approve/Reject with a comment, "Apply for an employee" (`leave.manage`) |
| Leave types | `leave.manage` | Add or edit types, allowance, paid/unpaid, active. A type that was used can only be deactivated, not deleted. |

The apply form counts working days **live** with the same rule as the server, and shows a warning before you submit if the balance is too low.

**Important:** "My leave" needs the login to be **linked to an employee record** (Admin Panel → Users → Edit → *Linked employee record*).

### Notifications

| Event | Who is told |
|---|---|
| New request | Everyone with `leave.approve` |
| Approved / rejected / cancelled | The employee (and whoever applied for them) |

---

## 3. Task management (`/tasks`)

| Who | Can do |
|---|---|
| Assignee | See the task, change its status, comment |
| Creator | All of the above, plus edit, reassign and delete |
| `tasks.manage` | Everything, on **all** tasks (plus the "All tasks" filter) |
| `tasks.create` | Create tasks and choose the assignee |

- **Board:** four columns (To do → In progress → Review → Done).
  - **Drag & drop** uses the browser's built-in HTML5 drag events: `draggable`, `onDragStart`, `onDragOver` and `onDrop`.
  - The card moves on screen straight away, then `PATCH /api/tasks/{id}/status` saves it. If saving fails, the board reloads.
  - On phones the columns scroll sideways. You change the status from the detail panel, because touch screens don't support HTML5 drag & drop.
- **List view:** the same data as a table. Your choice of view is remembered.
- **Detail panel:**
  - segmented status buttons
  - who the task is assigned to and who created it
  - the description and a comment thread
  - Edit and Delete (creator or manager only)
- **Overdue:** a red badge on the card and a warning strip above the board.
- **Background reminders (`Services/TaskReminderService.cs`):**
  - A `BackgroundService` runs every 15 minutes.
  - Unfinished tasks due today, due tomorrow, or already overdue get **one** reminder to the assignee.
  - `ReminderSent` stops repeats, and it resets when the due date changes.
- **Links:** notifications open `/tasks?open=12`, and the side-menu quick action opens `/tasks?action=new`.

---

## 4. Notifications

The 🔔 bell shows the latest 30. **View all notifications** opens the **Notification Center** (`/notifications`):

- filter by type (Leave, Tasks, Announcements, Updates, Warnings) and "unread only"
- grouped by day (Today, Yesterday, then dates), 20 per page
- click to open the linked page, delete one, mark all as read, or clear everything you've read
- refreshes live when something new arrives

API: `GET /api/notifications/page`, `DELETE /api/notifications/{id}`, `DELETE /api/notifications/read`.

The background reminder job and every controller send notifications through `NotificationService`:

| Method | Who receives it |
|---|---|
| `NotifyUsersAsync(ids, ...)` | Exactly these users |
| `NotifyAllAsync(..., requiredPermission)` | Only users who have that right (role **or** extra) |

---

## 5. Reports & analytics (`/reports`)

One request, `GET /api/reports/overview?month=&year=`, returns everything for the selected period.

| Item | Detail |
|---|---|
| KPI tiles | Active employees, attendance rate (approved leave doesn't count against it), leave days taken, open/overdue tasks, task completion %, average salary |
| Daily attendance | Stacked columns per day: present / absent / on leave / half day |
| Headcount by department | Bars |
| Leave taken by type | Bars, approved days in the year |
| Tasks by person | Stacked bars per person, by status (top 8) |
| Leave requests by status | Bars |
| Payroll trend (6 months) & salary by department | **Only with `salary.view`.** Otherwise the API sends `null` and the page shows a 🔒 note. |

**Chart rules** (`components/charts/charts.jsx`, a small chart kit with no library):

- **Colours:**
  - one series uses the theme colour, so it follows Navy/Gold
  - several series use a fixed, colour-blind-checked order: blue, orange, aqua, yellow
  - a category always keeps its colour
- **Marks:** bars at most 24px thick with 4px rounded ends, 2px gaps between stacked segments, and light hairline grid lines.
- **Reading:** hover tooltips on every bar and column, a legend for 2+ series, and labels in normal text colours (never the bar colour).
- **Access:**
  - every chart has a **Table view** button (also useful for accessibility)
  - with `reports.export`, a **CSV export** button (`utils/csv.js`, Excel-friendly UTF-8)

---

## 6. Dashboard additions

A "needs your attention" strip. Each widget appears only with the matching right:

- **On leave today** (opens the team calendar)
- **Leave requests to approve** (`leave.approve`; highlighted when there are some)
- **My open tasks** and **My overdue tasks** (`tasks.view`)

---

## 7. Try it end to end

1. **Admin Panel → Roles → + New role:** "Team Lead", start from *Employee*, then tick *Tasks → Create & assign* and *Leave → Approve / reject*. Save.
2. **Users → + Add User:** role *Team Lead*, linked to an employee. Add another user with role *Employee*, linked to a different employee.
3. As the Employee: **Leave → Apply for leave**.
   - The Team Lead gets a 🌴 notification and approves it.
   - The Employee's balance goes down, and Attendance shows "Leave" on those days.
4. As the Team Lead: **Tasks → + New task**, assigned to the Employee with yesterday's due date.
   - The Employee sees it on their board, drags it to *In progress* and comments.
   - Within about 15 minutes, the reminder job sends "⏰ Task overdue".
5. **Admin → Roles → Team Lead:** tick *Reports → View*. The Team Lead's menu shows **Reports & Analytics** instantly, but without the payroll charts.
