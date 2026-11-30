# Attack Surface – ERP.hub

> Assessment date: 2026-10-18. The inventory was extracted from the controller attributes in `backend/ErpApi/Controllers/*.cs`, `Hubs/ChatHub.cs`, `Program.cs` and the frontend source.
> Legend for "Auth":
> - **Anon:** no token needed.
> - **JWT:** any valid token (`[Authorize]`).
> - **`right`:** `[HasPermission(...)]`. When several rights are listed, *any one* of them is enough (`PermissionService.HasAnyAsync`).
> - "+ code": an extra ownership or scope check inside the action.

## 1. Network and deployment exposure

| Item | Current state | Evidence |
|---|---|---|
| API listener | `http://localhost:5000`, loopback only, plain HTTP | `start-backend.ps1` (`--urls http://localhost:5000`), `Properties/launchSettings.json` |
| Frontend | Vite dev server on `http://localhost:5173`, loopback only | `start-frontend.ps1` (`npm run dev`), Vite default host |
| Environment | Always **Development** when started via the scripts | `launchSettings.json` → `ASPNETCORE_ENVIRONMENT=Development` |
| Swagger UI / JSON | `/swagger`, **Development only**, no auth | `Program.cs` (`if (app.Environment.IsDevelopment())`). Verified 404 in Production. |
| HTTPS / HSTS | Not used in Development. Enabled outside Development (`UseHsts`, `UseHttpsRedirection`), but no certificate or HTTPS URL is configured in the repo. | `Program.cs` |
| CORS | Single origin from `Cors:AllowedOrigins` (`http://localhost:5173`), any header/method, credentials allowed (for SignalR) | `Program.cs`, `appsettings.json` |
| `AllowedHosts` | `*` | `appsettings.json` |
| Security headers | All responses: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`. `/api/*` also: `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`. | `Security/SecurityHeadersMiddleware.cs` (added 2026-10-18) |
| Frontend headers / CSP | None; the Vite dev server has no CSP configured | `frontend/vite.config.js` |
| Production hosting config | **None in the repository**: no Dockerfile, IIS `web.config`, reverse-proxy or CI/CD files | Repository listing |
| Database | Local SQL Server Express instance, Windows auth | `appsettings.json` |

## 2. Public (unauthenticated) endpoints

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/login` | Username + password → JWT (8 h). Throttled: 5 failures per username or 20 per IP within 15 min lead to a 15-min lock, 429 + `Retry-After`. Audits `Login` / `LoginFailed` / `LoginBlocked`. |
| GET | `/swagger/*` | Development only |
| CORS preflight (`OPTIONS`) | any | Handled by the CORS middleware |

Every other endpoint returns **401** without a valid token. This was verified, and the security headers are present on 401 responses.

## 3. Authenticated endpoints (internal API)

### 3.1 Identity and self-service

| Method | Path | Auth | Inputs | Notes |
|---|---|---|---|---|
| GET | `/api/auth/me` | JWT | – | Current user + rights |
| GET / PUT | `/api/profile` | JWT | `phone` (regex-validated) | Own data only; own salary visible |
| POST | `/api/profile/password` | JWT | current + new password | Requires the current password; new one needs 8+ characters with a letter and a digit; audited |
| POST / DELETE | `/api/profile/photo` | JWT | multipart image (≤2 MB, `RequestSizeLimit` 5 MB) | Extension allow-list (png/jpg/jpeg/webp) + magic-byte check |
| GET | `/api/users/{id}/avatar` | JWT | `id` | **Any logged-in user can fetch any user's photo** (by design) |
| GET | `/api/attendance/me/today`, `/api/attendance/me` | `self.clock` | `month`, `year` | Own records only |
| POST | `/api/attendance/me/check-in`, `/check-out` | `self.clock` | – | Server time is used, not client time |
| GET | `/api/payslips/my` | `self.payslips` | – | Own payslips |
| GET | `/api/payslips/{id}/pdf` | JWT + code | `id` | Own payslip (with `self.payslips`) or anyone's (with `salary.view`), otherwise **404** |
| GET | `/api/search` | JWT + code | `q` | Each result group is filtered by the caller's rights |
| GET | `/api/holidays` | JWT | `year` | Read-only list |

> Feature Pack 5 note: most of these self-service endpoints have **no routed frontend page yet**, but they are live and reachable with a token.

### 3.2 Business modules

| Module | Endpoints | Auth |
|---|---|---|
| Dashboard | `GET /api/dashboard/summary` | `dashboard.view` |
| Employees | `GET /api/employees`, `GET /{id}`, `GET /org-chart` | `employees.view` |
| | `POST`, `PUT /{id}`, `DELETE /{id}` | `employees.create` / `.edit` / `.delete` |
| Departments | `GET /api/departments` | `departments.view` **or** `employees.view` |
| | `POST`, `PUT /{id}`, `DELETE /{id}` | `departments.create` / `.edit` / `.delete` |
| Attendance | `GET /api/attendance` | JWT + code: full list with `attendance.view`; a manager sees only their team |
| | `POST /api/attendance` | `attendance.mark` |
| | `GET /api/attendance/monthly` | `attendance.view` |
| Salaries | `GET /api/salaries` | `salary.view` |
| | `POST /generate`, `PUT /{id}`, `POST /{id}/pay` | `salary.generate` / `.edit` / `.pay` |
| Leave | `GET /api/leave/types`, `/my`, `/calendar` | `leave.view` |
| | `POST/PUT/DELETE /api/leave/types[/{id}]` | `leave.manage` |
| | `GET /balances/{employeeId}`, `GET /requests`, `POST /requests/{id}/approve`, `/reject` | JWT + code: `leave.approve` or org-chart manager of that employee |
| | `POST /requests`, `POST /requests/{id}/cancel` | `leave.apply` or `leave.manage` (+ owner check on cancel) |
| Holidays | `POST`, `PUT /{id}`, `DELETE /{id}` | `leave.manage` |
| Tasks | `GET /api/tasks`, `GET /{id}`, `PUT /{id}`, `PATCH /{id}/status`, `DELETE /{id}`, `POST /{id}/comments` | `tasks.view` + code (assignee / creator / `tasks.manage`) |
| | `GET /assignees`, `POST /api/tasks` | `tasks.create` or `tasks.manage` |
| Documents | `GET /api/documents/meta`, `GET /api/documents`, `GET /{id}`, `GET /{id}/file?version=&inline=` | `documents.view` or `documents.manage` + code (`DocumentAccess`: scope company / department / personal) |
| | `POST /api/documents`, `POST /{id}/versions` (multipart, `RequestSizeLimit` 30 MB, app limit 10 MB) | same + code |
| | `PUT /{id}`, `DELETE /{id}` | same + code (owner or `documents.manage`) |
| Reports | `GET /api/reports/overview` | `reports.view`; money figures only with `salary.view` |
| Notifications | `GET /api/notifications`, `GET /page`, `DELETE /{id}`, `DELETE /read`, `POST /{id}/read`, `POST /read-all` | JWT; queries filtered by own `UserId` |
| Chat (history) | `GET /api/chat/messages` | `chat.use` |
| AI | `GET /api/ai/status` | JWT |
| | `POST /api/ai/chat`, `POST /api/ai/documents/{id}` | `ai.use` (+ document visibility check; per-user limit of 20 requests / 5 min) |

### 3.3 Admin surfaces (`admin.panel`; Admin role has all rights)

| Method | Path | Notes |
|---|---|---|
| GET / POST | `/api/users`, `GET /api/users/stats` | Create users (password min **6** characters, `DTOs/Dtos.cs`) |
| PUT / DELETE | `/api/users/{id}` | Edit role/active flag, delete. Audited. |
| POST | `/api/users/{id}/reset-password` | Sets a new password without the old one. Audited. |
| GET | `/api/users/permission-catalog`, `/api/users/{id}/permissions` | Rights matrix |
| PUT | `/api/users/{id}/permissions` | Grant extra rights. Audited. |
| GET / POST / PUT / DELETE | `/api/roles[/{id}]` | Role CRUD, including role rights. Audited. |
| GET | `/api/audit`, `/api/audit/filters` | Audit log viewer (search, filters, paging) |
| POST | `/api/notifications/announce` | Broadcast notification to all users |

No re-authentication or second factor is required for these actions (see `security-checklist.md`).

## 4. Real-time surface – SignalR `/hubs/chat`

| Item | Detail |
|---|---|
| Auth | `[Authorize]` on `ChatHub`. JWT via the `Authorization` header or the `?access_token=` query string (accepted only for `/hubs` paths, `Program.cs`). |
| Client → server methods | `SendMessage` (needs `chat.use`, checked in the hub), `Typing` (needs `chat.use`) |
| Server → client events | `ReceiveMessage` (chat), `UserTyping`, notifications (sent per user), `OnlineUsers` presence list |
| Who may connect | **Every** logged-in user, because live notifications use the same hub (`ChatHub.cs` comment and `OnConnectedAsync`) |
| Exposure | `ReceiveMessage` (`Clients.All`, `ChatHub.SendMessage`) and `OnlineUsers` (`Clients.All`, `BroadcastOnlineUsers`) go to **every** connected client, **including users without `chat.use`**. The REST history endpoint `GET /api/chat/messages` does require `chat.use`, so live delivery is the gap (see `threat-model.md` T13). `UserTyping` goes to `Clients.Others` (also not filtered by right). |
| Input limits | Message trimmed, empty ignored, max 1000 characters (`HubException`) |
| Abuse controls | No per-connection message rate limit |

## 5. User inputs (where untrusted data enters)

| Input | Where | Validation found |
|---|---|---|
| JSON bodies | All POST/PUT/PATCH endpoints | DTO records with DataAnnotations (`[Required]`, `[MaxLength]`, `[EmailAddress]`, `[Range]`) + `[ApiController]` automatic 400. Some extra checks in code (e.g. phone regex, leave dates, holiday dates). |
| Query strings | Search `q`, list filters, `month/year`, paging, `version`, `inline` | Typed model binding. Text is used only inside EF Core LINQ (parameterised). |
| Route IDs | `{id}`, `{employeeId}` | Integer binding + ownership/scope checks (section 3) |
| Multipart files | Documents, versions, profile photo | Allow-list, size, magic bytes (section 6) |
| Chat messages | SignalR `SendMessage` | Max 1000 characters in the hub. Rendered as React text (escaped). |
| AI prompts | `POST /api/ai/chat` | `[MaxLength(8000)]` per message, document question `[MaxLength(1000)]` (`DTOs/ModuleDtos.cs`); sent to Anthropic; the answer is rendered by `components/ai/Markdown.jsx` as React elements (no HTML injection) |
| Free text stored and shown to others | Task titles/descriptions/comments, leave reasons, document titles, announcements, department/employee names | Rendered via React (escaped). **Exported to CSV unescaped for formulas** (`frontend/src/utils/csv.js`). |

**Injection sinks checked:**
- No `FromSqlRaw`, `ExecuteSqlRaw` or other raw-SQL APIs outside migrations.
- No `dangerouslySetInnerHTML`, `innerHTML` or `eval` in `frontend/src`.
- No shell or process execution anywhere in the backend.

## 6. File uploads and storage

| Item | Detail | Evidence |
|---|---|---|
| Document types | `.pdf .png .jpg .jpeg .webp .txt .csv .md .docx .xlsx .pptx`. No HTML, SVG, scripts or executables. | `Services/DocumentStorage.cs` |
| Size | `Documents:MaxSizeMb` = 10 (app check); `RequestSizeLimit` 30 MB (documents), 5 MB (photo request), 2 MB (photo app check) | `appsettings.json`, controllers |
| Content check | Magic bytes: PDF `%PDF-`, PNG signature, JPEG `FF D8 FF`, WEBP `RIFF…WEBP`, Office = ZIP `PK\x03\x04`, text = no NUL bytes in the first 8 KB | `DocumentStorage.ContentMatchesExtension` (added 2026-10-18) |
| Storage | `backend/ErpApi/Storage/documents` and `Storage/avatars`: outside `wwwroot`, not served statically, GUID file names; the original name is stored in the DB only | `DocumentStorage.cs`, `ProfileController.cs` |
| Path traversal | Stored names are server-generated; reads use `Path.GetFileName(...)` | same |
| Download | Only after the rights/scope check; `Content-Disposition` attachment or `inline` (preview); `nosniff` + API CSP | `DocumentsController.Download` |
| Malware scanning | **None** | – |
| Encryption at rest | **None** at the application level (depends on host disk encryption) | – |
| Quotas | **None** per user | – |

## 7. Database access

| Item | Detail |
|---|---|
| Access path | Only via EF Core 6 (`AppDbContext`), LINQ queries (parameterised) |
| Identity | Windows integrated auth of the user running the API. The same identity runs **`Database.Migrate()` at startup**, so it needs DDL rights. |
| Transport | `TrustServerCertificate=True` (certificate not validated) |
| Seeding | `DbSeeder` creates the default admin, roles, rights, leave types and holidays; `RightsUpgrades` version in `SystemSettings` |
| Direct DB exposure | SQL Server Express on the local machine; network exposure depends on SQL Server configuration (not in the repo) |

## 8. Webhooks

**None.** The project neither exposes nor consumes webhooks.

## 9. Third-party integrations

| Integration | Direction | Data sent | Controls |
|---|---|---|---|
| Anthropic Claude API (`Anthropic` SDK 12.53.0, model from `Anthropic:Model`) | Outbound HTTPS from the API only | User questions, results of read-only ERP tools (limited to the user's rights, max 50 rows), full document bytes for "Ask AI about this document" | Key server-side only; `ai.use` right; 20 requests / 5 min per user; UI disclosure; optional `Anthropic:BaseUrl` override (see `secrets.md` F8). **Inactive today: no API key configured.** |
| QuestPDF | In-process library | Payslip data, used locally | Community licence; no network calls |
| Google Fonts / CDNs | None found in the frontend source | – | – |

## 10. Background processes

| Service | Trigger | Surface |
|---|---|---|
| `TaskReminderService` | Timer | Reads tasks, writes notifications. No external input. |
| `DocumentExpiryService` | Timer | Reads document expiry dates, writes notifications. No external input. |

## 11. Dependencies

**Backend** (`backend/ErpApi/ErpApi.csproj`, target **net6.0**, end of support):

| Package | Version |
|---|---|
| Anthropic | 12.53.0 |
| BCrypt.Net-Next | 4.0.3 |
| Microsoft.AspNetCore.Authentication.JwtBearer | 6.0.36 |
| Microsoft.EntityFrameworkCore.SqlServer / .Design | 6.0.36 |
| QuestPDF | 2026.9.1 |
| Swashbuckle.AspNetCore | 6.5.0 |

**Frontend** (`frontend/package.json`):
- Runtime: react / react-dom 19.2, react-router-dom 7.18, axios 1.20, @microsoft/signalr 10.0, tailwindcss 4.3.
- Dev: vite 8.3, @vitejs/plugin-react 6.1, oxlint.

**Scan results (2026-10-18):**
- `dotnet list package --vulnerable --include-transitive`: no vulnerable packages reported.
- `npm audit`: 0 vulnerabilities.

The build warns that some transitive packages (e.g. `System.Text.Json` 10.x, pulled in by the Anthropic SDK) "have not been tested with net6.0".

## 12. Client-side surface (SPA)

| Item | Detail |
|---|---|
| Token storage | `localStorage.token`, `localStorage.user`. Also stored: `rememberedUsername`, `theme`, `taskView`. |
| Route guards | `ProtectedRoute` + permission checks hide screens. **These are cosmetic**: every API call is authorised server-side. |
| Logout | Client-side only: removes the localStorage keys; the token stays valid until expiry |
| 401 handling | The axios interceptor clears storage and redirects to `/login` |
| CSV export | `utils/csv.js`: quoting only, no formula neutralisation |
| PDF / image preview | Blob URL in an iframe/img from `/api/documents/{id}/file?inline=true` |
