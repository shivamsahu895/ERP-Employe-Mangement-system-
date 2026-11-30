# ERP System

A beginner-friendly **ERP (Enterprise Resource Planning)** web app for managing a company's people.

| Module | What it does |
|---|---|
| **Login** | Secure sign-in with JWT tokens |
| **Dashboard** | Animated greeting ("Hello Shivam Kumar Sahu (System Master)"), totals, attendance, payroll, who's online, recent activity |
| **Notifications** | 🔔 bell with a live counter, pop-up toasts, and a **Notification Center** with filters, paging and delete |
| **Leave management** | Yearly balances per leave type, apply (full or half day, Mon–Fri counted), approve/reject, team calendar, leave types. Unpaid leave is deducted from salary. |
| **Task management** | Kanban board with drag & drop, list view, priorities, due dates, comments, and automatic overdue reminders |
| **Reports & Analytics** | KPIs and charts (attendance, headcount, leave, tasks, payroll), table view, CSV export |
| **Document management** | Company / employee / private files, drag & drop upload, in-page preview, version history, expiry reminders |
| **AI assistant** | ✨ Ask questions about your ERP data (Claude), and summarize or question documents. Only sees what your rights allow. |
| **Team Chat** | Real-time chat (SignalR) with online users and a typing indicator |
| **Admin Panel** | Users, **roles & permissions** (custom roles), link logins to employees, reset passwords, announcements |
| **Role-based access** | Rights = role rights + extra per-user rights. Every screen, button and API call is checked by the server, and changes apply live |
| **Employee management** | Add / edit / delete / search / filter employees |
| **Department management** | Add / edit / delete departments |
| **Attendance** | Mark Present / Absent / Leave / HalfDay for any date |
| **Salary** | Generate monthly salaries (absence deduction), edit, mark as paid |

**Two themes**, switchable at any time and remembered: **Navy & White** and **Gold & Creamy White**.
The UI has an **Amazon-style ☰ hamburger menu**: the only navigation, it slides in a side panel. It is **responsive**: tables become cards on phones.

## Technology used

| Part | Technology |
|---|---|
| Frontend | React 19 + Vite + JavaScript, React Router, Axios, Tailwind CSS v4 |
| Backend | ASP.NET Core Web API on **.NET 6** |
| Database access | Entity Framework Core 6 (Code-First migrations) |
| Database | Microsoft SQL Server (SQL Server Express) |
| Real-time | ASP.NET Core SignalR (server) + `@microsoft/signalr` (React) |
| AI | Claude (Anthropic) via the official `Anthropic` C# SDK, server-side only |
| Security | JWT Bearer tokens, BCrypt password hashing, role-based access (Admin / HR / Employee) |
| API testing | Swagger UI |

> .NET 6 is out of support (no security fixes). It is fine for learning; use .NET 8/10 for a real production system.

## Project structure

```
ERP/
├─ README.md                      <- you are here
├─ docs/                          <- full step-by-step documentation (start here to learn)
├─ backend/ErpApi/                <- ASP.NET Core API
│  ├─ Models/        database table classes
│  ├─ Data/          AppDbContext + starter data
│  ├─ DTOs/          request/response shapes
│  ├─ Authorization/ user rights: Permissions list, [HasPermission] attribute, checks
│  ├─ Controllers/   API endpoints
│  ├─ Hubs/          SignalR ChatHub (live chat + notifications)
│  ├─ Services/      JWT token creation, NotificationService
│  ├─ Migrations/    generated database scripts
│  ├─ Program.cs     app start-up & configuration
│  └─ appsettings.json  connection string & JWT settings
└─ frontend/                      <- React app
   └─ src/ api/  context/  routes/  layouts/  components/  pages/  utils/
```

## Quick start (5 minutes)

Requirements: **.NET 6 SDK**, **Node.js 20+**, **SQL Server Express** (instance `SQLEXPRESS`).
Details: [docs/01-prerequisites-and-installation.md](docs/01-prerequisites-and-installation.md)

**Easiest way:** open two PowerShell terminals in the `ERP` folder and run:

```powershell
.\start-backend.ps1     # terminal 1
.\start-frontend.ps1    # terminal 2
```

`start-backend.ps1` finds `dotnet` even in an old terminal, starts SQL Server if it is stopped, frees port 5000 if an old API copy is running, and runs from the correct folder. `start-frontend.ps1` runs `npm install` on first use, then `npm run dev`.

**Manual way:**

**1. Start the backend** (terminal 1)

```bash
cd backend/ErpApi
dotnet run --urls http://localhost:5000
```

On first start it creates the `ErpDb` database, all tables, and sample data automatically.
Swagger: http://localhost:5000/swagger

**2. Start the frontend** (terminal 2)

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173

**3. Log in**

| Username | Password |
|---|---|
| `admin` (Shivam Kumar Sahu, System Master) | `Admin@123` |

Change this password and the JWT key in `appsettings.json` before using it for anything real.

## Documentation (read in this order)

1. [Prerequisites & installation](docs/01-prerequisites-and-installation.md)
2. [Database setup & connection](docs/02-database-setup-and-connection.md)
3. [Backend explained (code walkthrough)](docs/03-backend-explained.md)
4. [Frontend explained (code walkthrough)](docs/04-frontend-explained.md)
5. [API reference](docs/05-api-reference.md)
6. [How everything connects](docs/06-how-it-all-connects.md)
7. [Troubleshooting & next steps](docs/07-troubleshooting-and-next-steps.md)
8. [Real-time chat, notifications, admin panel & new UI](docs/08-realtime-chat-notifications-admin.md)
9. [User rights: menu & screen permissions](docs/09-user-rights-permissions.md)
10. [Leave, tasks, notifications, reports & role-based access](docs/10-leave-tasks-reports-rbac.md)
11. [Document management & AI assistant (incl. API key setup)](docs/11-documents-and-ai-assistant.md)
