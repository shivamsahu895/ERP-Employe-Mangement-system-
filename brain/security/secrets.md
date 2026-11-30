# Secrets Assessment – ERP.hub

> Assessment date: 2026-10-18.
> **No secret values are reproduced here.** Secrets are identified by type, location and risk only. Where a value must be referred to, it is written as `<redacted>`.

---

## 1. Inventory: where secrets are expected

| # | Secret | Type | Expected source | Current location (evidence) | Status |
|---|---|---|---|---|---|
| S1 | JWT signing key | Symmetric HMAC-SHA256 key | Config key `Jwt:Key`; override with env var `Jwt__Key` or `dotnet user-secrets` | `backend/ErpApi/appsettings.json` → `Jwt.Key`, **committed in plain text**. Read in `Program.cs` (token validation) and `Services/TokenService.cs` (signing). | **Confirmed vulnerability** (see F1) |
| S2 | Seeded administrator password | Initial account credential | Created once by the seeder | Literal in `backend/ErpApi/Data/DbSeeder.cs` (hashed with BCrypt before storage); the same value is printed in `README.md`, `docs/01-prerequisites-and-installation.md`, `docs/03-backend-explained.md`, `docs/05-api-reference.md` | **Confirmed vulnerability** if not changed (see F2) |
| S3 | User password hashes | BCrypt hashes | Database | `Users.PasswordHash` (BCrypt via `BCrypt.Net-Next`) | OK: never returned by any DTO |
| S4 | SQL Server credential | Connection string | `ConnectionStrings:DefaultConnection` | `appsettings.json`: uses **Windows integrated auth** (`Trusted_Connection=True`), so it holds **no password**. It also sets `TrustServerCertificate=True`. | No secret stored; a transport weakness (see F5) |
| S5 | Anthropic API key | Third-party API key | `Anthropic:ApiKey` via user-secrets, or the `ANTHROPIC_API_KEY` env var | Read in `Services/Ai/AiService.cs`. `ErpApi.csproj` has a `UserSecretsId`. **No key is present in any repository file**, and none is configured on this machine (AI status reports "not configured"). | OK by design |
| S6 | Anthropic base URL override | Config (not a secret, but security-relevant) | `Anthropic:BaseUrl` | Optional; read in `AiService.cs`. Not set in `appsettings.json`. | Potential risk (see F8) |
| S7 | Issued JWTs (bearer tokens) | Session credential, valid 8 h | Issued by `POST /api/auth/login` | Browser `localStorage` key `token` (`frontend/src/context/AuthContext.jsx`, `api/client.js`); sent in the `Authorization` header, and as the `access_token` query parameter for SignalR (`RealtimeContext.jsx`, `Program.cs`) | Weakness (see F3, F4) |
| S8 | Frontend environment | Public configuration | `frontend/.env` | Only `VITE_API_URL` and `VITE_HUB_URL` (URLs) | OK: no secrets. Note: every `VITE_*` value is embedded in the browser bundle by design. |
| S9 | Data-protection keys / certificates | n/a | n/a | None used. No HTTPS certificate is configured; no cookie auth or ASP.NET Data Protection usage was found. | n/a |
| S10 | Webhook secrets, SMTP passwords, cloud keys | n/a | n/a | **None exist.** The project has no webhooks, email or cloud storage integrations. | n/a |

## 2. Environment and configuration handling (as implemented)

- **Configuration order.** ASP.NET Core's default order applies, with later sources winning:
  1. `appsettings.json`
  2. `appsettings.{Environment}.json`
  3. user-secrets (Development only)
  4. environment variables
  5. command line

  This means the committed `Jwt:Key` **can** be overridden by `Jwt__Key` without changing code.
- **`appsettings.Development.json`** contains only logging levels.
- **Environment.** The app runs as **Development** whenever started through `start-backend.ps1` / `dotnet run` (`Properties/launchSettings.json`). In Development, user-secrets are loaded.
- **New production guard (added 2026-10-18).** In `Program.cs`, when the environment is *not* Development, startup throws `InvalidOperationException` if `Jwt:Key` equals the shipped example value or is shorter than 32 characters.
  - Verified: a Production run with the example key refuses to start; a Production run with a long random `Jwt__Key` starts normally.
  - The guard compares against the example value embedded in `Program.cs` (a second copy of that same non-production placeholder).
- **Frontend.** No secrets are handled by the frontend build. The only browser-side credential is the user's JWT.

## 3. Findings

Each finding follows: **Severity → Evidence → Risk → Affected location → Why it matters → Recommended fix**.

### F1 – JWT signing key committed in configuration
- **Classification:** Confirmed vulnerability (Development); mitigated in non-Development by the startup guard.
- **Severity:** High. Critical if the repository or the config file is shared and the instance runs in Development mode on a reachable network.
- **Evidence:**
  - `backend/ErpApi/appsettings.json` contains `Jwt.Key` with a fixed 48-character placeholder value.
  - `Program.cs` and `Services/TokenService.cs` use it directly to validate and sign tokens.
- **Risk:** Anyone who reads the file can mint valid tokens for any user ID and role, including Admin.
- **Affected location:** `backend/ErpApi/appsettings.json` (`Jwt:Key`); `Program.cs` (the guard holds a copy of the placeholder for comparison).
- **Why it matters:**
  - JWTs are the only authentication mechanism.
  - `PermissionService` re-reads rights from the database, but a forged token naming the admin's real user ID inherits all admin rights.
- **Recommended fix:**
  1. Replace the value in `appsettings.json` with an empty string or obvious placeholder, and supply the real key through `dotnet user-secrets set "Jwt:Key" "<redacted>"` (dev) or a `Jwt__Key` environment variable / secret store (prod).
  2. Generate a new random key of at least 64 bytes for every environment.
  3. Keep the production guard. Optionally extend it to Development so that the shared example key is never used.

### F2 – Default administrator password published in documentation, no forced change
- **Classification:** Confirmed vulnerability (when deployed unchanged).
- **Severity:** High.
- **Evidence:**
  - `Data/DbSeeder.cs` seeds user `admin` (role Admin) with a literal password, hashed at seed time.
  - The same password appears in `README.md`, `docs/01`, `docs/03` and `docs/05`.
  - No "must change password" flag exists on `User`.
- **Risk:** Instant admin login for anyone who has read the docs and can reach the login page.
- **Affected location:** `backend/ErpApi/Data/DbSeeder.cs`; the four documentation files above.
- **Why it matters:** The admin manages users, roles, rights, salaries and the audit log.
- **Recommended fix:**
  1. Generate a random bootstrap password at first seed, printed once to the console, or read it from `Seed:AdminPassword` config.
  2. Add a `MustChangePassword` flag enforced at login.
  3. In docs, describe *how* to get the initial password instead of printing it.
  4. Change the password now via `POST /api/profile/password`. The endpoint is live even though the Profile page isn't routed yet.

### F3 – Bearer token stored in localStorage
- **Classification:** Security weakness.
- **Severity:** Medium.
- **Evidence:**
  - `AuthContext.jsx` runs `localStorage.setItem('token', …)`.
  - `api/client.js` reads it for every request.
  - Lifetime: `TokenService.cs` sets `expires: DateTime.UtcNow.AddHours(8)`.
- **Risk:** Any XSS in the SPA origin can exfiltrate a token that remains valid for up to 8 hours.
- **Affected location:** `frontend/src/context/AuthContext.jsx`, `frontend/src/api/client.js`, `frontend/src/context/RealtimeContext.jsx`.
- **Why it matters:** There is no server-side revocation, so logout (`logout()` only removes local keys) doesn't invalidate a stolen token.
- **Mitigating facts found:**
  - React escaping; no `dangerouslySetInnerHTML` in `frontend/src`.
  - Disabling a user immediately removes all rights, because rights are checked from the DB per request.
- **Recommended fix:**
  - Shorter access-token lifetime plus a refresh token in an `HttpOnly; Secure; SameSite=Strict` cookie.
  - Or a server-side token version/deny-list checked in `PermissionService`.
  - Add a strict CSP on the hosted frontend.

### F4 – Token in the SignalR query string
- **Classification:** Security weakness.
- **Severity:** Low–Medium.
- **Evidence:** `Program.cs` `JwtBearerEvents.OnMessageReceived` reads `access_token` from the query for `/hubs` paths. The browser SignalR client sends it that way when WebSockets/SSE are used.
- **Risk:** URLs are commonly written to reverse-proxy and web-server access logs, which would capture full bearer tokens.
- **Affected location:** `backend/ErpApi/Program.cs`; `frontend/src/context/RealtimeContext.jsx`.
- **Why it matters:** Log readers would gain session tokens. Today there's no proxy and `Microsoft.AspNetCore` logs at `Warning`, so no URL logging was observed.
- **Recommended fix:**
  - Never enable request-URL logging for `/hubs/*`.
  - Strip `access_token` from proxy logs.
  - Or issue short-lived, hub-only tokens.

### F5 – SQL Server certificate not validated
- **Classification:** Security weakness.
- **Severity:** Low (local) / Medium (remote DB).
- **Evidence:** `appsettings.json` connection string sets `TrustServerCertificate=True`.
- **Risk:** If the database is ever moved to another host, a man-in-the-middle could impersonate SQL Server. The connection uses Windows auth, so no password is exposed, but data in transit could be read or altered.
- **Affected location:** `backend/ErpApi/appsettings.json` → `ConnectionStrings:DefaultConnection`.
- **Why it matters:** All ERP data crosses this link.
- **Recommended fix:** For any non-local DB, install a trusted certificate on SQL Server and set `Encrypt=True;TrustServerCertificate=False`.

### F6 – `.gitignore` does not protect configuration secrets
- **Classification:** Missing control. Potential exposure once a Git repository is created.
- **Severity:** Medium.
- **Evidence:**
  - The workspace is **not a Git repository** today, so there is no history to leak yet.
  - Root `.gitignore` covers `node_modules/`, `dist/`, `bin/`, `obj/`, `backend/ErpApi/Storage/`.
  - It does **not** cover `appsettings.*.local.json`, `.env.local`, or any secrets file.
  - `frontend/.gitignore` covers build output only.
- **Risk:** The first `git init && git add .` will commit `appsettings.json` with the JWT key (F1). Pushing to a public remote publishes it permanently in history.
- **Affected location:** `.gitignore`, `frontend/.gitignore`.
- **Why it matters:** Secrets in Git history must be treated as compromised even after deletion.
- **Recommended fix:**
  1. Move the real key out of `appsettings.json` (F1) **before** `git init`.
  2. Add patterns such as `*.local.json`, `.env.local`, `.env.*.local`, `secrets.json`.
  3. Enable a secret scanner (e.g. gitleaks or GitHub push protection) once a remote exists.
- **Good:** user-secrets live outside the repo (`%APPDATA%\Microsoft\UserSecrets\<id>`). `Storage/`, which holds uploaded documents, is already ignored.

### F7 – Logging and error exposure of secrets
- **Classification:** No confirmed issue; recorded for completeness.
- **Severity:** Info.
- **Evidence:**
  - Explicit `ILogger` calls exist only in `AiController`, `AiService`, `DocumentExpiryService` and `TaskReminderService`. They log exception objects and tool names, not request bodies, passwords or keys.
  - `AuditService` summaries for password events contain no password material: "Changed own password", "Password reset for <name>", "Wrong current password…".
  - There are no `console.log` calls in `frontend/src`.
  - Login failures return one generic message.
  - New: outside Development, unhandled errors return `{ message, traceId }` only.
- **Residual risk:** In Development (the current run mode), the developer exception page can show stack traces and configuration-related messages to the caller. Anthropic SDK exceptions are logged with full exception details on the server; they don't include the API key.
- **Recommended fix:** Run any shared or hosted instance with `ASPNETCORE_ENVIRONMENT=Production`. Keep request-body logging disabled.

### F8 – `Anthropic:BaseUrl` override can redirect the API key
- **Classification:** Potential risk requiring verification.
- **Severity:** Low.
- **Evidence:** `Services/Ai/AiService.cs` creates `new AnthropicClient { ApiKey = key, BaseUrl = baseUrl }` when `Anthropic:BaseUrl` is set.
- **Risk:** Anyone able to change configuration (env var or appsettings) could send the Anthropic key and all AI traffic to a host they control.
- **Affected location:** `backend/ErpApi/Services/Ai/AiService.cs`.
- **Why it matters:** Config tampering leads to key theft and data exfiltration. It needs host-level access, so likelihood is low.
- **Recommended fix:** Restrict or remove the override in Production, or allow only `https://` hosts on an allow-list. Protect config with file ACLs.

### F9 – Client-side exposure
- **Classification:** No issue found.
- **Evidence:**
  - `frontend/.env` holds only public URLs.
  - The Anthropic key is server-side only. `GET /api/ai/status` returns just whether it is configured, plus the model name.
  - The `rememberedUsername` localStorage entry (`Login.jsx`) stores a username, not a password.
- **Recommendation:** Keep secrets out of any `VITE_*` variable, because these are compiled into public JavaScript.

## 4. Rotation requirements

| Secret | When to rotate | How (no code change needed) | Side effects |
|---|---|---|---|
| JWT signing key (S1) | Immediately, before any shared or production use; after any suspected leak; periodically (e.g. every 6–12 months) | Set a new random value via `Jwt__Key` env var / user-secrets / secret store, then restart the API | All issued tokens become invalid and users must sign in again. There is no dual-key rollover support. |
| Seeded admin password (S2) | On first login of every new installation | `POST /api/profile/password` (the endpoint requires the current password and enforces 8+ characters with a letter and a digit) | None |
| User passwords (S3) | On suspicion; admins can reset via `POST /api/users/{id}/reset-password` | Built in. The reset is audited as `ResetPassword`. | Admin-set passwords need only 6 characters (`DTOs/Dtos.cs`). Raising this to match the self-service rule is recommended. |
| Anthropic API key (S5) | On leak, staff change, or periodically | Create a new key in the Anthropic Console, update user-secrets / env var, restart, then revoke the old key | AI is unavailable during the swap |
| Issued JWTs (S7) | Cannot be revoked individually | Rotating S1 revokes **all** of them; disabling a user removes their rights immediately | — |

## 5. Summary

| Finding | Classification | Severity |
|---|---|---|
| F1 JWT key in `appsettings.json` | Confirmed vulnerability (dev); guarded in prod | High |
| F2 Default admin password in docs | Confirmed vulnerability | High |
| F3 Token in localStorage, no revocation | Security weakness | Medium |
| F4 Token in SignalR query string | Security weakness | Low–Medium |
| F5 `TrustServerCertificate=True` | Security weakness | Low/Medium |
| F6 `.gitignore` lacks secret patterns (no repo yet) | Missing control | Medium |
| F7 Logging/error exposure | No issue confirmed | Info |
| F8 `Anthropic:BaseUrl` override | Potential risk requiring verification | Low |
| F9 Client-side exposure | No issue found | Info |
