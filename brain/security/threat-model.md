# Threat Model – ERP.hub

> Assessment date: 2026-10-18 · Scope: the whole repository at `C:\Users\MYPC\Desktop\ERP` as it exists today.
> Every statement below is based on code/config that was inspected. No secret values are reproduced in this document.

## 0. System summary (as implemented)

| Part | Technology | Evidence |
|---|---|---|
| Frontend | React 19 + Vite 8 SPA, axios, `@microsoft/signalr` | `frontend/package.json`, `frontend/src/**` |
| Backend | ASP.NET Core Web API, **.NET 6** (`net6.0`) | `backend/ErpApi/ErpApi.csproj` |
| Auth | JWT bearer (HS256), BCrypt password hashes, DB-backed RBAC | `Program.cs`, `Services/TokenService.cs`, `Authorization/*` |
| Database | SQL Server Express (local instance), EF Core 6 code-first, auto-migrate on startup | `appsettings.json`, `Data/AppDbContext.cs`, `Program.cs` |
| File storage | Local disk `backend/ErpApi/Storage/documents` and `Storage/avatars` | `Services/DocumentStorage.cs`, `Controllers/ProfileController.cs` |
| Real-time | SignalR hub `/hubs/chat` (chat, notifications, presence) | `Hubs/ChatHub.cs` |
| Third party | Anthropic Claude API via official C# SDK (AI assistant, document Q&A) | `Services/Ai/*`, `Controllers/AiController.cs` |
| PDF | QuestPDF (payslips, server-side) | `Services/PayslipPdf.cs` |
| Background jobs | Task reminders, document-expiry reminders | `Services/TaskReminderService.cs`, `Services/DocumentExpiryService.cs` |

**How it runs today:**
- **API:** `start-backend.ps1` runs `dotnet run --urls http://localhost:5000`. The launch profile sets `ASPNETCORE_ENVIRONMENT=Development`. It uses plain HTTP and is bound to localhost only.
- **Frontend:** `start-frontend.ps1` runs `npm run dev` (Vite dev server, localhost).
- **Deployment:** there is no production deployment or hosting configuration in the repository.

**Project state note:**
- Feature Pack 5 is partially implemented. Its backend endpoints are live: profile/avatar, holidays, clock-in, payslips, org chart, audit log and search. Their migration `AddSelfServiceOrgAudit` was applied on 2026-10-18.
- Several of its frontend pages exist but are **not routed yet**, for example `pages/Profile.jsx`.
- The endpoints are reachable through the API (and Swagger in Development) even though the UI doesn't expose them all.

**Security controls added on 2026-10-18 (additive, verified by test):**

| Control | Where |
|---|---|
| Login brute-force lockout | `Services/LoginThrottle.cs`, `AuthController.Login` |
| Security response headers | `Security/SecurityHeadersMiddleware.cs` |
| Upload content (magic-byte) verification | `DocumentStorage.ContentMatchesExtension` |
| Production-only guard: refuse example JWT key, HSTS, HTTPS redirect, generic error JSON | `Program.cs` |

---

## 1. Assets

| # | Asset | Where it lives | Sensitivity |
|---|---|---|---|
| A1 | User accounts: usernames, BCrypt password hashes, roles, active flag | `Users` table | High |
| A2 | JWT signing key (`Jwt:Key`) | `backend/ErpApi/appsettings.json` | **Critical**: anyone holding it can forge tokens for any user, including Admin |
| A3 | Employee PII: name, email, phone, designation, joining date, manager | `Employees` table | High |
| A4 | Salary data: basic salary, payroll rows, payslip PDFs | `Employees.BasicSalary`, `Salaries`, `/api/payslips/{id}/pdf` | High |
| A5 | Uploaded documents: contracts, ID proofs, payslips, policies, and version history | `Storage/documents`, `Documents`, `DocumentVersions` | High |
| A6 | Profile photos | `Storage/avatars` | Medium |
| A7 | Leave requests and reasons (may contain health info) | `LeaveRequests.Reason` | High |
| A8 | Attendance including clock-in times and lateness | `Attendances` | Medium |
| A9 | Rights model: roles, role permissions, user permissions | `Roles`, `RolePermissions`, `UserPermissions` | High (integrity) |
| A10 | Audit log: who, what, when, IP | `AuditLogs` | Medium (integrity, privacy) |
| A11 | Chat messages, notifications, tasks and comments | `ChatMessages`, `Notifications`, `Tasks`, `TaskComments` | Medium |
| A12 | Anthropic API key (when configured) | user-secrets `Anthropic:ApiKey` or the `ANTHROPIC_API_KEY` env var. **None is configured today.** | High (cost, data egress) |
| A13 | Seeded administrator credential | `Data/DbSeeder.cs` (hash created from a literal) and the docs | **Critical** if unchanged on a reachable system |
| A14 | Availability of the API and database | local machine | Medium |

## 2. Actors

| Actor | Description | Trust |
|---|---|---|
| Anonymous user / internet attacker | Can reach only `POST /api/auth/login` (and Swagger UI in Development) if the API is exposed | Untrusted |
| Authenticated employee | Rights from role "Employee" plus any extra rights | Low |
| Manager | Employee whose linked employee record has reports (org chart). Gets automatic team abilities: approve team leave, see team attendance. | Low–medium |
| HR user | Role "HR": most rights except `salary.pay` and `admin.panel` | Medium |
| Admin ("System Master") | Role "Admin": every right, user/role management, audit log | High |
| Malicious insider | Any authenticated actor trying to exceed their rights (IDOR, privilege escalation, data scraping) | Untrusted |
| Compromised browser / XSS payload | Script running in the SPA origin could read the token from `localStorage` | Untrusted |
| Anthropic (third-party processor) | Receives AI prompts, tool results and documents users ask about | External processor |
| Local OS user / host admin | Access to the machine: disk storage, SQL Server (Windows auth), config files | Trusted by design |

## 3. Trust boundaries

```
[Browser SPA] --HTTP (localhost:5173 -> localhost:5000), JWT in Authorization header--> [ASP.NET Core API]
[Browser SPA] --WebSocket/HTTP /hubs/chat?access_token=<JWT>-------------------------> [SignalR hub]
[API] --Windows-auth TDS, TrustServerCertificate=True--> [SQL Server Express]
[API] --file IO--> [Storage/documents, Storage/avatars on local disk]
[API] --HTTPS (SDK)--> [Anthropic API]   (only when an API key is configured)
[Background services] --in-process--> [DB + SignalR notifications]
```

| ID | Boundary | Crossing data |
|---|---|---|
| TB1 | Browser ↔ API | Credentials (login), JWT, all business data, file uploads/downloads |
| TB2 | Browser ↔ SignalR | JWT in a query string, chat messages, notifications, presence list |
| TB3 | API ↔ SQL Server | All persistent data. The app's DB identity also runs migrations (DDL) at startup. |
| TB4 | API ↔ disk | Uploaded files (user-controlled content) |
| TB5 | API ↔ Anthropic | User questions, ERP data returned by tools, full document bytes for document Q&A |
| TB6 | Developer machine ↔ (future) Git remote | Config files including `appsettings.json` with the signing key |

## 4. Entry points

| Entry point | Auth | Notes |
|---|---|---|
| `POST /api/auth/login` | Anonymous | Throttled: 5 failures per username or 20 per IP in 15 min lead to a 15-min lock (in memory) |
| `/api/*` (≈95 endpoints, see `attack-surface.md`) | JWT + per-endpoint right | `[HasPermission]` policies read rights from the DB on each request |
| `/hubs/chat` (SignalR) | JWT (header or `access_token` query) | `[Authorize]`; `SendMessage`/`Typing` additionally need `chat.use` |
| Multipart uploads: `POST /api/documents`, `/api/documents/{id}/versions`, `/api/profile/photo` | JWT + rights | Extension allow-list, size limit, magic-byte check |
| `/swagger` | None | **Development only.** The app currently always runs in Development. |
| Background services | Internal | No external input except DB data |
| Configuration files / environment | Host | `appsettings.json`, user-secrets, env vars |

## 5. Threats, scenarios and risk

Rating scale:
- **Severity:** Critical / High / Medium / Low / Info.
- **Likelihood** considers the *current* deployment: localhost-only, Development mode.
- "If exposed" means the API or frontend is put on a network or deployed as-is.

### T1 – Token forgery with the committed JWT signing key
- **Classification:** Confirmed vulnerability in Development; mitigated outside Development.
- **Scenario:** Someone with access to the repository (or a future Git remote) reads `Jwt:Key` from `backend/ErpApi/appsettings.json`. They sign a token with `role=Admin` and the `nameidentifier` of the seeded admin, then call any admin endpoint.
- **Impact:** Critical. Full takeover of all data, users and rights.
- **Likelihood:** Low today (localhost only, no Git remote). High if the project is shared or deployed without overriding the key in Development mode.
- **Risk:** **High.**
- **Existing mitigations:**
  - Rights are re-read from the database per request (`PermissionService`). A forged token works only for real, active user IDs, but the attacker can simply use the admin's ID.
  - New: outside Development the API refuses to start with the example key or a key shorter than 32 characters (`Program.cs`).
- **Missing mitigations:**
  - The key still lives in a committed config file.
  - No key-rotation procedure.
  - Development instances accept the example key.

### T2 – Default administrator credential
- **Classification:** Confirmed vulnerability when deployed unchanged.
- **Scenario:** The seeded `admin` account is created by `DbSeeder` with a fixed password that is also printed in `README.md`, `docs/01`, `docs/03` and `docs/05`. An attacker who can reach the login page tries it.
- **Impact:** Critical (Admin).
- **Likelihood:** Medium if exposed; there is no forced password change on first login.
- **Risk:** **High.**
- **Existing mitigations:** the login lockout slows guessing but does not stop the single correct guess. Admins can change it via `POST /api/profile/password` (endpoint exists; the Profile page is not routed yet).
- **Missing mitigations:** forced change on first login, random bootstrap password, removal from public docs.

### T3 – Online password guessing / credential stuffing
- **Classification:** Previously a missing control; now partially mitigated.
- **Scenario:** An attacker scripts `POST /api/auth/login` with password lists.
- **Impact:** High (account takeover).
- **Likelihood:** Low (localhost); medium if exposed.
- **Risk:** **Medium.**
- **Existing mitigations:**
  - `LoginThrottle`: 5 failures per username or 20 per IP within 15 minutes → 15-minute lock and HTTP 429 with `Retry-After`.
  - `LoginBlocked`/`LoginFailed` audit rows.
  - Identical error message for unknown user and wrong password.
  - BCrypt hashing.
- **Missing mitigations:**
  - The lock is in memory: it resets on restart and isn't shared across instances.
  - No MFA.
  - Weak minimum for admin-set passwords: 6 characters (`DTOs/Dtos.cs`).
  - No breached-password check.
  - Timing-based username enumeration (security weakness, low). In `AuthController.Login`, `user == null || !BCrypt.Verify(...)` short-circuits, so unknown usernames skip the BCrypt work and answer measurably faster than known ones. Fix: verify against a fixed dummy hash when the user doesn't exist.
  - A username lockout can be used to deny a known user access for 15 minutes (see T11).

### T4 – Token theft via XSS (token in localStorage)
- **Classification:** Security weakness.
- **Scenario:** Any script injected into the SPA origin reads `localStorage.token` (`AuthContext.jsx`, `api/client.js`) and replays it for up to 8 hours.
- **Impact:** High.
- **Likelihood:** Low:
  - React escapes output and no `dangerouslySetInnerHTML` was found.
  - AI answers are rendered as React elements (`components/ai/Markdown.jsx`).
- **Risk:** **Medium.**
- **Existing mitigations:** output encoding by React; per-request DB rights checks; disabling a user revokes access immediately.
- **Missing mitigations:**
  - No Content-Security-Policy on the frontend (Vite dev server; no production hosting config).
  - No server-side token revocation; logout only deletes the token client-side.
  - No refresh-token rotation.

### T5 – Token leakage through the SignalR query string
- **Classification:** Security weakness.
- **Scenario:** The JWT is sent as `/hubs/chat?access_token=…` (`Program.cs` `OnMessageReceived`, `RealtimeContext.jsx`). Proxies or access logs placed in front of the API would record full tokens.
- **Impact:** High (session replay).
- **Likelihood:** Low today: there is no proxy, and Kestrel logging is at Warning for `Microsoft.AspNetCore`.
- **Risk:** **Low–Medium.**
- **Existing mitigations:** the token is only read from the query for `/hubs` paths; tokens expire after 8 hours.
- **Missing mitigations:** short-lived hub tokens or cookie-based hub auth; log scrubbing at any future proxy.

### T6 – Broken access control / IDOR
- **Classification:** Potential risk requiring verification. No IDOR was found in the reviewed paths.
- **Scenario:** An authenticated user changes IDs in URLs: `/api/documents/{id}/file`, `/api/payslips/{id}/pdf`, `/api/tasks/{id}`, `/api/leave/requests/{id}/approve`, `/api/notifications/{id}`.
- **Impact:** High (salary, contracts, ID proofs).
- **Likelihood:** Low:
  - Documents use the shared `DocumentAccess.Visible`.
  - Payslips return 404 unless the payslip is your own (with `self.payslips`) or you have `salary.view`.
  - Tasks check assignee, creator or `tasks.manage`.
  - Leave review checks `leave.approve` or the org-chart team.
  - Notifications filter on `UserId`.
- **Risk:** **Low.**
- **Existing mitigations:** server-side checks above, verified by earlier automated tests (documents, leave, tasks, payslip rules).
- **Missing mitigations:**
  - No automated authorization regression test suite kept in the repository; tests were ad-hoc scripts.
  - `GET /api/users/{id}/avatar` intentionally lets any logged-in user fetch any profile photo.

### T7 – Malicious file upload
- **Classification:** Previously a weakness; now partially mitigated.
- **Scenario:** A user uploads a disguised executable or HTML file, or a PDF with embedded active content, which another user opens.
- **Impact:** Medium–High (malware delivery, phishing).
- **Likelihood:** Low–Medium.
- **Risk:** **Medium.**
- **Existing mitigations:**
  - Extension allow-list; no HTML/SVG/JS accepted.
  - 10 MB limit for documents, 2 MB for photos.
  - Random GUID storage names; storage outside `wwwroot`.
  - Download only after a rights check; `Content-Disposition`.
  - New: magic-byte verification.
  - New: `X-Content-Type-Options: nosniff` plus CSP `default-src 'none'` on `/api` responses.
- **Missing mitigations:**
  - No malware/AV scanning.
  - PDFs are previewed in the browser's PDF viewer (blob iframe).
  - Office files (zip) are only checked for the ZIP signature.

### T8 – Prompt injection / data egress through the AI assistant
- **Classification:** Potential risk requiring verification, plus a privacy weakness.
- **Scenario:**
  - Text stored in the ERP (a task description, a document body, a leave reason) contains instructions that steer Claude into producing misleading answers.
  - Separately, users send ERP data and documents to a third party.
- **Impact:** Medium. Tools are read-only and limited to the asking user's rights, so the AI cannot access more data than the user already has. The main impacts are wrong answers and data leaving the organisation.
- **Likelihood:** Low today (no API key configured).
- **Risk:** **Low–Medium.**
- **Existing mitigations:**
  - Tool list built per user from their rights (`AiTools.ForUserAsync`).
  - Read-only tools; result size cap (50 rows).
  - Per-user rate limit of 20 requests per 5 minutes.
  - System prompt rules.
  - Safe rendering of answers.
  - UI disclosure that data goes to Anthropic.
  - API key only server-side.
- **Missing mitigations:**
  - No organisational DPA/consent record.
  - No per-tenant AI on/off switch beyond the `ai.use` right.
  - The `Anthropic:BaseUrl` override in config could redirect traffic (and the API key) if config were tampered with.

### T9 – CSV / formula injection in exports
- **Classification:** Security weakness.
- **Scenario:** HR/admin-controlled text, such as an employee or department name starting with `=`, `+`, `-` or `@`, is exported via a report "Export CSV" (`frontend/src/utils/csv.js`) and opened in Excel, where it is evaluated as a formula.
- **Impact:** Medium (local code or command execution prompts, data exfiltration via formulas).
- **Likelihood:** Low (needs an insider with edit rights).
- **Risk:** **Low.**
- **Existing mitigations:** values are quoted for commas, quotes and newlines.
- **Missing mitigations:** prefixing cells that start with `= + - @` (or tab/CR) with `'`.

### T10 – Sensitive data exposure in transit
- **Classification:** Missing control in the current setup; mitigated outside Development.
- **Scenario:** If the dev configuration is exposed on a network, credentials and JWTs travel over plain HTTP. The DB connection uses `TrustServerCertificate=True`.
- **Impact:** High.
- **Likelihood:** Low (localhost only).
- **Risk:** **Medium.**
- **Existing mitigations:**
  - Localhost binding (`--urls http://localhost:5000`, Vite default).
  - New: outside Development, `UseHsts()` + `UseHttpsRedirection()`.
- **Missing mitigations:**
  - No HTTPS endpoint or certificate configured.
  - No production hosting configuration.
  - The DB certificate isn't validated.

### T11 – Denial of service
- **Classification:** Security weakness.
- **Scenario:**
  - An authenticated user floods expensive endpoints: reports overview, search, PDF generation, AI.
  - Uploads large files repeatedly.
  - An attacker locks a specific username via the login throttle.
- **Impact:** Medium.
- **Likelihood:** Low.
- **Risk:** **Low–Medium.**
- **Existing mitigations:** AI rate limit; login throttle; upload size limits; result caps (500 rows in lists, 300 for leave requests).
- **Missing mitigations:**
  - No global or per-user API rate limiting.
  - No storage quota per user.
  - The username lockout has no admin "unlock" action (it expires after 15 minutes or on restart).

### T12 – Information disclosure through errors and tooling
- **Classification:** Security weakness (Development mode is the only mode used today).
- **Scenario:** In Development, unhandled exceptions return the developer exception page with stack traces, and Swagger documents every endpoint.
- **Impact:** Low–Medium.
- **Likelihood:** Low (localhost).
- **Risk:** **Low.**
- **Existing mitigations:** new production-only generic error JSON with `traceId`. Swagger is only mapped in Development; this was verified to return 404 in Production.
- **Missing mitigations:** none needed for dev, as long as production deployments use `ASPNETCORE_ENVIRONMENT=Production`.

### T13 – Live chat messages and presence delivered to users without `chat.use`
- **Classification:** Confirmed vulnerability (authorization gap on the read side of chat).
- **Severity:** Medium.
- **Evidence:**
  - `Hubs/ChatHub.cs`: `OnConnectedAsync` accepts **every** authenticated user, by design, because live notifications share this hub.
  - `SendMessage` pushes each new message with `Clients.All.SendAsync("ReceiveMessage", …)`.
  - `BroadcastOnlineUsers` sends names and roles with `Clients.All`.
  - `Typing` uses `Clients.Others`.
  - None of these filter on `chat.use`. By contrast, the REST history endpoint `GET /api/chat/messages` is protected by `[HasPermission(Permissions.ChatUse)]`.
- **Scenario:**
  1. An admin removes `chat.use` from a user (or the user's role never had it).
  2. That user stays connected for notifications.
  3. Using the browser dev tools or a small SignalR client, they receive every new company chat message and the online list in real time.
- **Risk:** Users explicitly denied chat can read all new chat traffic. The UI hides it, but the data reaches their browser.
- **Affected location:** `backend/ErpApi/Hubs/ChatHub.cs` (`SendMessage`, `Typing`, `BroadcastOnlineUsers`).
- **Why it matters:**
  - The rights model promises that chat is limited to holders of `chat.use`.
  - Chat may contain internal or sensitive discussion.
  - Server-side checks on the *send* path don't protect the *receive* path.
- **Impact:** Medium.
- **Likelihood:** Medium (needs a user without `chat.use` and basic technical skill).
- **Risk:** **Medium.**
- **Existing mitigations:**
  - Only authenticated users can connect.
  - Sending and typing require `chat.use`.
  - History requires `chat.use`.
  - The frontend hides chat for users without the right.
- **Recommended fix (not applied, per the "do not change behaviour" rule):**
  1. In `OnConnectedAsync`, add the connection to a SignalR group (e.g. `"chat"`) only when the user has `chat.use`.
  2. Send `ReceiveMessage`, `UserTyping` and `OnlineUsers` to `Clients.Group("chat")` instead of `Clients.All`/`Others`.
  3. Keep per-user notifications as they are.
  4. Because rights can change while a user is connected, re-check on reconnect, or remove the connection from the group when rights are updated.

### T14 – Integrity and repudiation of administrative actions
- **Classification:** Recommendation.
- **Scenario:** An insider with DB access edits audit rows or salary data directly.
- **Impact:** Medium.
- **Likelihood:** Low.
- **Risk:** **Low.**
- **Existing mitigations:**
  - The audit log is append-only through the app (`AuditService`), covering logins, user/role/rights changes, employees (with salary diffs), salaries, leave, documents, holidays and attendance marks.
  - Only `admin.panel` can read it.
- **Missing mitigations:**
  - No tamper evidence (hash chain/WORM).
  - No retention policy.
  - No export to an external log store.

### T15 – Loss of data (no backup)
- **Classification:** Missing control.
- **Scenario:** Disk failure, ransomware or accidental deletion of `ErpDb` or the `Storage/` folder.
- **Impact:** High.
- **Likelihood:** Low–Medium.
- **Risk:** **Medium.**
- **Existing mitigations:** none in the repository.
- **Missing mitigations:** scheduled SQL backups, backups of `Storage/`, and restore tests.

### T16 – Outdated runtime (.NET 6 end of support)
- **Classification:** Security weakness.
- **Scenario:** Future vulnerabilities in ASP.NET Core 6 / .NET 6 won't receive official patches. The build already warns that packages such as System.Text.Json 10.x "have not been tested with net6.0".
- **Impact:** Variable, potentially high.
- **Likelihood:** Increases over time.
- **Risk:** **Medium.**
- **Existing mitigations:** `dotnet list package --vulnerable --include-transitive` reported **no known vulnerable packages** on 2026-10-18; `npm audit` reported 0.
- **Missing mitigations:** upgrade to a supported LTS (.NET 8/10); add a dependency-scanning step to the workflow.

## 6. Summary of risks

| ID | Threat | Severity | Likelihood (now) | Risk |
|---|---|---|---|---|
| T1 | JWT key committed in config | Critical | Low | **High** |
| T2 | Default admin password documented | Critical | Low–Med | **High** |
| T3 | Password guessing | High | Low | Medium |
| T4 | Token theft (localStorage) | High | Low | Medium |
| T5 | Token in SignalR query string | High | Low | Low–Med |
| T6 | IDOR / broken access control | High | Low | Low |
| T7 | Malicious upload | Med–High | Low–Med | Medium |
| T8 | AI prompt injection / egress | Medium | Low | Low–Med |
| T9 | CSV formula injection | Medium | Low | Low |
| T10 | Plain HTTP / DB cert | High | Low | Medium |
| T11 | Denial of service | Medium | Low | Low–Med |
| T12 | Errors / Swagger disclosure | Low–Med | Low | Low |
| T13 | Live chat/presence sent to users without `chat.use` | Medium | Medium | **Medium** |
| T14 | Audit integrity | Medium | Low | Low |
| T15 | No backups | High | Low–Med | Medium |
| T16 | .NET 6 end of support | Variable | Rising | Medium |
