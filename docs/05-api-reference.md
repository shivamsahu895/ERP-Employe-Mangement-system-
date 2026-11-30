# 05 – API Reference

Base URL: `http://localhost:5000/api`. All endpoints except login need the header:

```
Authorization: Bearer <token>
```

Common responses: `200 OK`, `201 Created`, `204 No Content` (success, no body), `400 Bad Request` (invalid data, `{ "message": "..." }`), `401 Unauthorized` (no/invalid token), `404 Not Found`, `409 Conflict` (duplicate).

## Auth

| Method | URL | Body | Result |
|---|---|---|---|
| POST | `/auth/login` | `{ "username": "admin", "password": "Admin@123" }` | `{ "token", "id", "username", "fullName", "role", "permissions": [...] }` or 401 |
| GET | `/auth/me` | – | the same without the token (fresh rights) |

> Every endpoint below needs a specific **right**, otherwise the answer is **403 Forbidden**. The full list is in [chapter 09](09-user-rights-permissions.md).
>
> Newer endpoints are documented in [chapter 10](10-leave-tasks-reports-rbac.md):
> - `/api/roles`
> - `/api/leave/...` (types, my, requests, approve/reject/cancel, calendar, balances)
> - `/api/tasks/...` (CRUD, status, comments, assignees)
> - `/api/reports/overview`
> - `/api/notifications/page`

## Dashboard

| Method | URL | Result |
|---|---|---|
| GET | `/dashboard/summary` | `{ totalEmployees, totalDepartments, presentToday, absentToday, payrollThisMonth, employeesByDepartment: [{department, count}] }` |

## Departments

| Method | URL | Body | Notes |
|---|---|---|---|
| GET | `/departments` | – | list with `employeeCount` |
| POST | `/departments` | `{ "name": "Sales", "description": "..." }` | 409 if name exists |
| PUT | `/departments/{id}` | same as POST | 204 |
| DELETE | `/departments/{id}` | – | 400 if it still has employees |

## Employees

| Method | URL | Notes |
|---|---|---|
| GET | `/employees?search=&departmentId=` | both filters optional |
| GET | `/employees/{id}` | single employee |
| POST | `/employees` | create |
| PUT | `/employees/{id}` | update |
| DELETE | `/employees/{id}` | also removes their attendance and salary rows |

Body example:

```json
{
  "firstName": "Neha", "lastName": "Singh", "email": "neha@example.com",
  "phone": "9000000009", "designation": "Designer",
  "dateOfJoining": "2026-10-01", "basicSalary": 40000,
  "status": "Active", "departmentId": 2
}
```

## Attendance

| Method | URL | Notes |
|---|---|---|
| GET | `/attendance?date=2026-10-05` | every active employee; `status` is `Not Marked` if unsaved |
| POST | `/attendance` | `{ "employeeId": 2, "date": "2026-10-05", "status": "Present" }` – create or update. Status: `Present`, `Absent`, `Leave`, `HalfDay` |
| GET | `/attendance/monthly?month=10&year=2026` | counts per employee |

## Salaries

| Method | URL | Notes |
|---|---|---|
| GET | `/salaries?month=10&year=2026` | list |
| POST | `/salaries/generate` | `{ "month": 10, "year": 2026 }` → `{ "created": n }`. Skips employees that already have a row. |
| PUT | `/salaries/{id}` | `{ "allowances": 500, "deductions": 100 }`; net recalculated. 400 if already paid. |
| POST | `/salaries/{id}/pay` | marks `Paid` and stores `paidOn` |

## Test from the terminal

```powershell
$r = Invoke-RestMethod -Method Post http://localhost:5000/api/auth/login -ContentType application/json `
     -Body '{"username":"admin","password":"Admin@123"}'
Invoke-RestMethod http://localhost:5000/api/employees -Headers @{ Authorization = "Bearer $($r.token)" }
```
