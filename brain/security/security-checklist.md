# Security Checklist – ERP.hub

> Assessment date: 2026-10-18. Status reflects the code **as it exists today**, including the four additive controls added on 2026-10-18 (login lockout, security headers + safe errors, upload content check, production config guard).
>
> **Status legend:**
> - ✅ **In place**: implemented and verified in code (and by test where noted).
> - ⚠️ **Partial / weakness**: exists but has a gap.
> - ❌ **Missing**: no control found.
> - 🔍 **Verify**: depends on deployment or needs further testing.
> - ➖ **N/A**: not applicable to this project.
>
> **Finding classes:** Confirmed vulnerability · Security weakness · Missing control · Potential risk requiring verification · Recommendation.
> Full details for referenced IDs are in `threat-model.md` (T*) and `secrets.md` (F*).

---

## Priority findings (summary)

| # | Finding | Class | Severity | Ref |
|---|---|---|---|---|
| 1 | JWT signing key committed in `appsettings.json` (guarded only outside Development) | Confirmed vulnerability | High | T1, F1 |
| 2 | Default admin password in seeder + docs, no forced change | Confirmed vulnerability | High | T2, F2 |
| 3 | Live chat messages / presence pushed to users without `chat.use` (`Clients.All`) | Confirmed vulnerability | Medium | T13 |
| 4 | Token in localStorage; no server-side revocation on logout | Security weakness | Medium | T4, F3 |
| 5 | No backups of DB or `Storage/` | Missing control | Medium | T15 |
| 6 | .NET 6 end of support | Security weakness | Medium | T16 |
| 7 | `.gitignore` lacks secret patterns (no repo yet) | Missing control | Medium | F6 |
| 8 | No malware scanning of uploads | Missing control | Medium | T7 |
| 9 | Admin-set passwords only need 6 characters | Security weakness | Low–Medium | T3 |
| 10 | CSV formula injection in exports | Security weakness | Low | T9 |
| 11 | Timing-based username enumeration at login | Security weakness | Low | T3 |
| 12 | Token in SignalR query string | Security weakness | Low–Medium | T5, F4 |

### Detailed format for the top findings

**1. JWT signing key committed**
- **Severity:** High.
- **Evidence:** `backend/ErpApi/appsettings.json` → `Jwt:Key` (value redacted), used by `Program.cs` and `TokenService.cs`.
- **Risk:** Forged admin tokens.
- **Affected location:** `appsettings.json`.
- **Why it matters:** JWT is the only authentication mechanism.
- **Recommended fix:** Move the key to user-secrets / `Jwt__Key`, generate a new random key of 64+ bytes, and keep the production guard.

**2. Default admin password**
- **Severity:** High.
- **Evidence:** Literal in `Data/DbSeeder.cs`, repeated in `README.md`, `docs/01`, `docs/03`, `docs/05`; no must-change flag on `User`.
- **Risk:** Instant admin access.
- **Affected location:** Seeder + docs.
- **Why it matters:** Admin controls everything.
- **Recommended fix:** Random or config-supplied bootstrap password, forced change on first login, and remove it from the docs.

**3. Chat read-side authorization gap**
- **Severity:** Medium.
- **Evidence:** `Hubs/ChatHub.cs`: `SendMessage` → `Clients.All.SendAsync("ReceiveMessage", …)`; `BroadcastOnlineUsers` → `Clients.All`; every authenticated user may connect. `GET /api/chat/messages` requires `chat.use`.
- **Risk:** Users denied chat still receive all new messages.
- **Affected location:** `ChatHub.cs`.
- **Why it matters:** It breaks the rights model.
- **Recommended fix:** Put connections that have `chat.use` into a `"chat"` group and send chat/typing/presence to that group only.

**4. Token storage and revocation**
- **Severity:** Medium.
- **Evidence:** `AuthContext.jsx` (`localStorage.setItem('token')`); `logout()` only removes keys; `TokenService.cs` sets an 8 h expiry.
- **Risk:** A stolen token stays valid.
- **Affected location:** Frontend auth + `TokenService`.
- **Why it matters:** Session hijack.
- **Recommended fix:** HttpOnly refresh cookie + short access token, or a token-version check in `PermissionService`.

---

## 1. Authentication

| Check | Status | Evidence / note |
|---|---|---|
| Passwords hashed with a slow algorithm | ✅ | BCrypt (`BCrypt.Net-Next` 4.0.3) in `AuthController`, `UsersController`, `ProfileController`, `DbSeeder` |
| Generic login error (no "user not found" vs "wrong password") | ✅ | `AuthController.Login` returns "Invalid username or password" for both |
| Login brute-force protection | ⚠️ | ✅ `LoginThrottle`: 5 failures per username / 20 per IP in 15 min → 15 min lock, 429 + `Retry-After`, audited (`LoginBlocked`); verified by test. ⚠️ In memory: per instance, reset on restart; no admin unlock. |
| Constant-time behaviour for unknown users | ⚠️ | BCrypt is skipped when the user doesn't exist (timing enumeration, low) |
| Password policy | ⚠️ | Self-service change: 8+ characters with a letter and a digit (`ProfileController`). Admin create/reset: `MinLength(6)` only (`DTOs/Dtos.cs`). |
| Default credentials removed / forced change | ❌ | Seeded admin with a documented password; no must-change flag (Confirmed vulnerability) |
| Multi-factor authentication | ❌ | Not implemented (Missing control) |
| Disabled accounts blocked | ✅ | `AuthController` refuses login; `PermissionService` returns no rights for inactive users; `/auth/me` returns 401 |
| Change password requires current password | ✅ | `POST /api/profile/password` |
| Account recovery / "forgot password" | ➖ | Not present (admin reset only, audited) |

## 2. Authorization / RBAC

| Check | Status | Evidence / note |
|---|---|---|
| Server-side checks on every endpoint | ✅ | `[HasPermission]` / `[Authorize]` on every controller or action (see `attack-surface.md` §3) |
| Rights re-evaluated per request (not trusted from the token) | ✅ | `PermissionService` loads role + extra rights from the DB; Admin = all; inactive = none |
| Object-level checks (IDOR) | ✅ | Documents (`DocumentAccess` scope, owner/manage for edit/delete), payslips (own or `salary.view`, else 404), tasks (assignee/creator/manage), leave (approver or manager, no self-approval except Admin), notifications (own `UserId`) |
| Field-level protection of salary | ✅ | `EmployeesController` hides and keeps `BasicSalary` without `salary.view`; reports money only with `salary.view` |
| Manager (team) scope | ✅ | `TeamService` used in attendance, leave balances/requests/review |
| Realtime authorization | ⚠️ | Hub `[Authorize]`; send/typing require `chat.use`; **receive path not filtered** (Confirmed vulnerability #3) |
| Admin self-lockout protection | ✅ | Can't disable, demote or delete your own account (`UsersController`) |
| Frontend route guards | ✅ (cosmetic) | `routes/ProtectedRoute.jsx`; real enforcement is server-side |
| Automated authorization regression tests in the repo | ❌ | Only ad-hoc scripts outside the repo (Recommendation) |

## 3. Session / token security

| Check | Status | Evidence / note |
|---|---|---|
| Token signature, issuer, audience and lifetime validated | ✅ | `Program.cs` `TokenValidationParameters` (all `Validate* = true`) |
| Strong signing key | ⚠️ | Placeholder committed (Confirmed vulnerability); production guard refuses it or keys shorter than 32 characters outside Development (✅ verified) |
| Token lifetime | ⚠️ | 8 h, no refresh / sliding expiry |
| Secure token storage | ⚠️ | `localStorage` (XSS-readable) |
| Logout invalidates the session server-side | ❌ | Client-side only |
| Token kept out of URLs | ⚠️ | SignalR uses the `access_token` query (limited to `/hubs`) |

## 4. Input validation

| Check | Status | Evidence / note |
|---|---|---|
| DTO validation with automatic 400 | ✅ | `[ApiController]` + DataAnnotations (`Required`, `MaxLength`, `EmailAddress`, `Range`, `MinLength`) in `DTOs/*.cs` |
| Business-rule validation | ✅ | e.g. phone regex, leave date/balance rules, holiday dates, document category list |
| Length limits on free text | ✅ | DTO `MaxLength`; chat max 1000 characters; AI message max 8000 characters |
| Request size limits | ✅ | `RequestSizeLimit` on uploads; app-level size checks |

## 5. Injection

| Check | Status | Evidence / note |
|---|---|---|
| SQL injection | ✅ | EF Core LINQ only; no `FromSqlRaw` / `ExecuteSqlRaw` outside migrations |
| Command / OS injection | ✅ | No process execution in the backend |
| Path traversal | ✅ | Server-generated GUID file names; `Path.GetFileName` on reads |
| CSV / formula injection | ⚠️ | `frontend/src/utils/csv.js` quotes only; no `= + - @` neutralisation |
| Prompt injection (AI) | 🔍 | Read-only, rights-scoped tools limit the impact; stored text can still steer answers (Potential risk requiring verification) |

## 6. XSS / CSRF

| Check | Status | Evidence / note |
|---|---|---|
| Output encoding | ✅ | React escaping; no `dangerouslySetInnerHTML`, `innerHTML` or `eval` in `frontend/src`; AI markdown rendered as React elements |
| Uploaded active content | ✅ | HTML/SVG/JS not allowed; `nosniff`; API CSP `default-src 'none'` |
| Frontend Content-Security-Policy | ❌ | None (Vite dev server; no hosting config) |
| CSRF | ➖ / ✅ | Auth uses a bearer header, not cookies, so classic CSRF doesn't apply. CORS is limited to one origin. |
| Clickjacking | ✅ (API) / ❌ (SPA) | `X-Frame-Options: DENY` + `frame-ancestors 'none'` on API responses; the SPA is served by Vite without headers |

## 7. API security

| Check | Status | Evidence / note |
|---|---|---|
| Authentication required by default | ✅ | Only `POST /api/auth/login` is anonymous |
| Security headers | ✅ | `SecurityHeadersMiddleware` (verified by test, including on 401 responses) |
| Swagger / API docs exposure | ✅ / 🔍 | Development only (verified 404 in Production), but the app currently always runs in Development |
| Mass assignment | ✅ | Request DTOs are separate from entities; salary and role changes are right-checked |
| Result size caps | ✅ | e.g. 300 leave requests, 50 AI tool rows, paging on audit/notifications |

## 8. Rate limiting / abuse

| Check | Status | Evidence / note |
|---|---|---|
| Login rate limiting | ✅ | `LoginThrottle` (in memory) |
| AI rate limiting | ✅ | 20 requests / 5 min per user (`AiService`, in memory) |
| Global / per-user API rate limiting | ❌ | Missing control (ASP.NET Core 6 has no built-in rate limiter; requires middleware or a gateway) |
| Chat message flood control | ❌ | No per-connection limit |
| Storage quotas | ❌ | None per user |

## 9. File uploads

| Check | Status | Evidence / note |
|---|---|---|
| Extension allow-list | ✅ | `DocumentStorage` (11 types), `ProfileController` (4 image types) |
| Size limits | ✅ | 10 MB documents (config), 2 MB photos |
| Content / magic-byte verification | ✅ | `DocumentStorage.ContentMatchesExtension` (verified: disguised PDF/PNG/binary TXT rejected) |
| Random storage names, outside web root | ✅ | GUID names under `Storage/` |
| Access-controlled download | ✅ | Scope/owner checks before streaming |
| Malware / AV scanning | ❌ | Missing control |
| Deep validation of Office/PDF internals | ❌ | Only the signature is checked (ZIP / `%PDF-`) |

## 10. Database security

| Check | Status | Evidence / note |
|---|---|---|
| Parameterised queries | ✅ | EF Core |
| No DB password in config | ✅ | Windows integrated auth |
| Encrypted / validated DB connection | ⚠️ | `TrustServerCertificate=True` |
| Least-privilege DB account | ⚠️ | The app identity runs `Database.Migrate()` at startup, so it needs DDL rights |
| Encryption at rest (TDE / column encryption) | ❌ | Not configured (SQL Server Express has no TDE) |

## 11. Secrets management

| Check | Status | Evidence / note |
|---|---|---|
| No secrets in source | ❌ | JWT key in `appsettings.json`; seed admin password in the seeder + docs |
| Secret override mechanism | ✅ | Env vars / user-secrets (`UserSecretsId` in csproj) |
| Third-party key server-side only | ✅ | Anthropic key from user-secrets / env; never sent to the browser |
| Production refuses weak / example key | ✅ | `Program.cs` guard (verified) |
| Rotation process documented | ⚠️ | Documented in `secrets.md` §4; no dual-key rollover in code |
| Secret scanning / `.gitignore` coverage | ❌ | No Git repo yet; `.gitignore` has no secret patterns |

## 12. Encryption

| Check | Status | Evidence / note |
|---|---|---|
| TLS for browser ↔ API | ❌ (dev) / ⚠️ (prod) | Plain HTTP on localhost; outside Development HSTS + HTTPS redirect are enabled, but no certificate/HTTPS endpoint is configured |
| TLS to Anthropic | ✅ | SDK uses HTTPS (unless `Anthropic:BaseUrl` is overridden) |
| Password hashing | ✅ | BCrypt |
| Files at rest | ❌ | Stored unencrypted on disk |

## 13. CORS

| Check | Status | Evidence / note |
|---|---|---|
| Explicit origin allow-list | ✅ | `Cors:AllowedOrigins` = `http://localhost:5173` |
| Credentials only with explicit origins | ✅ | `AllowCredentials()` combined with `WithOrigins(...)`, no wildcard |
| Production origin configured | 🔍 | Must be updated for any real deployment |

## 14. Dependency security

| Check | Status | Evidence / note |
|---|---|---|
| Known-vulnerable packages | ✅ | `dotnet list package --vulnerable --include-transitive` = none; `npm audit` = 0 (2026-10-18) |
| Supported runtime | ⚠️ | `net6.0` is end of support; transitive packages warn "not tested with net6.0" |
| Automated scanning in a workflow | ❌ | No CI configuration in the repo |
| Lock files | ✅ | `frontend/package-lock.json` present |

## 15. Logging / monitoring

| Check | Status | Evidence / note |
|---|---|---|
| Security audit trail | ✅ | `AuditService` → `AuditLogs` (logins, failures, lockouts, password changes/resets, users, roles, rights, employees incl. salary diffs, salaries, leave, documents, holidays, attendance); IP recorded; viewer requires `admin.panel` |
| No secrets in logs | ✅ | No password/token logging found (see `secrets.md` F7) |
| Tamper evidence / retention policy | ❌ | None |
| Alerting / central log shipping | ❌ | Console logging only |

## 16. Admin security

| Check | Status | Evidence / note |
|---|---|---|
| Admin surfaces behind a dedicated right | ✅ | `admin.panel` on users, roles, audit, announcements |
| Admin actions audited | ✅ | Users, roles, rights, password resets, announcements |
| Self-lockout protection | ✅ | `UsersController` |
| Re-authentication / MFA for sensitive admin actions | ❌ | Missing control |
| Default admin credential | ❌ | See priority finding #2 |

## 17. Deployment / infrastructure

| Check | Status | Evidence / note |
|---|---|---|
| Bound to localhost in the current setup | ✅ | `start-backend.ps1`, Vite default |
| Production environment used for shared instances | 🔍 | Scripts always start Development; production run is the operator's responsibility |
| Safe production defaults | ✅ | Outside Development: generic error JSON, HSTS, HTTPS redirect, no Swagger, key guard |
| Hosting / reverse-proxy / container config | ❌ | None in the repository |
| `AllowedHosts` restricted | ⚠️ | `*` |

## 18. Data privacy

| Check | Status | Evidence / note |
|---|---|---|
| Least-privilege visibility of PII and salary | ✅ | Rights + field-level salary hiding + scoped documents |
| Third-party data sharing disclosed | ✅ | AI panel states data goes to Anthropic; only active with `ai.use` and a configured key |
| Data-processing agreement / consent records | 🔍 | Organisational, not in code |
| Data retention / deletion policy | ⚠️ | Employee delete cascades their attendance, salary and leave rows; no retention rules for audit, chat or notifications |
| Profile photos visible to all logged-in users | ⚠️ | By design (`GET /api/users/{id}/avatar`) |

## 19. Error handling

| Check | Status | Evidence / note |
|---|---|---|
| No stack traces to clients in production | ✅ | `UseExceptionHandler` → `{ message, traceId }` outside Development |
| Development exception page | ⚠️ | Active in the current (Development) run mode |
| Consistent error messages | ✅ | `{ message }` JSON across controllers; the frontend `errorMessage()` helper |

## 20. Backup / recovery

| Check | Status | Evidence / note |
|---|---|---|
| Database backups | ❌ | No backup job or script in the repo |
| File storage backups (`Storage/`) | ❌ | None |
| Restore procedure tested | ❌ | None |
| Schema recovery | ✅ | EF Core migrations recreate the schema; `DbSeeder` restores base data (not business data) |

---

## Recommended next steps (not applied, in priority order)

1. Move `Jwt:Key` to user-secrets / env and rotate it; then `git init` with secret patterns in `.gitignore`.
2. Change the admin password now; add a must-change-password flag and remove the literal from the docs.
3. Restrict chat delivery to a `chat.use` SignalR group.
4. Raise the admin-set password minimum to the self-service rule (8+ characters, letter + digit).
5. Add dummy-hash verification for unknown usernames at login.
6. Neutralise CSV formula prefixes in `utils/csv.js`.
7. Schedule SQL Server and `Storage/` backups and test a restore.
8. Plan the upgrade from .NET 6 to a supported LTS.
9. For any hosted deployment: HTTPS certificate, `ASPNETCORE_ENVIRONMENT=Production`, frontend CSP/headers, a production CORS origin, global rate limiting, malware scanning.
10. Commit an automated authorization test suite to the repository.
