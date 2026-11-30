# 07 – Troubleshooting & Next Steps

## Common problems

> First try `.\start-backend.ps1` from the `ERP` folder: it automatically handles "dotnet is not recognized", a stopped SQL Server service, an old API copy holding port 5000, and running from the wrong folder.

| Symptom | Cause / fix |
|---|---|
| `dotnet` is not recognized | Close and reopen the terminal after installing the SDK. |
| `dotnet ef` not found | `dotnet tool install --global dotnet-ef --version 6.0.36`, reopen terminal. |
| API crashes with *Cannot open server / A network-related error* | SQL Server isn't running or the name differs. Run `Get-Service MSSQL*` and `sqlcmd -L`; fix `Server=` in `appsettings.json`. |
| *Login failed for user* | Windows login lacks rights. Use SQL auth in the connection string, or add your Windows user in SSMS → Security → Logins. |
| *The certificate chain was issued by an authority that is not trusted* | Make sure `TrustServerCertificate=True;` is in the connection string. |
| Login page says *Cannot reach the server* | Backend isn't running, or the port differs from `.env`. |
| Browser console shows a **CORS** error | Add the website address (e.g. `http://localhost:5173`) to `Cors:AllowedOrigins`, restart the API. |
| Changed `.env` but nothing happened | Restart `npm run dev`. |
| `Address already in use` on port 5000 / 5173 | Another copy is running. Close it, or use another port and update `.env` + CORS. |
| Always redirected to login | Token expired or the API's `Jwt:Key` changed. Log in again. |
| Chat shows "Offline" / no live notifications | API not running, or `VITE_HUB_URL` in `frontend/.env` is wrong (restart `npm run dev` after editing). Check the browser console for errors. |
| Logged out right after updating the app | Expected: the login data format changed (it now includes your full name). Just log in again. |
| Can't delete a department | By design: it still has employees. Move or delete them first. |
| Swagger returns 401 | Click **Authorize** and paste the token from `/api/auth/login`. |
| Model changed but DB didn't | Create a migration: `dotnet ef migrations add Name`, then run the app. |
| Need to restore the DB to the starting state | `dotnet ef database drop` then `dotnet run`. **Deletes all data.** |

## Note about .NET 6

.NET 6 no longer receives security updates. If you later upgrade: change `<TargetFramework>` in `ErpApi.csproj` to `net8.0`, move the EF Core / JwtBearer packages to `8.x`, and install the matching SDK and `dotnet-ef`.

## Ideas for next steps (good learning exercises)

1. **More roles rules** – e.g. `[Authorize(Roles = "Admin,HR")]` on salary endpoints; hide buttons in React using `user.role`.
2. **Change my own password** page and **direct (1-to-1) chat** using `Clients.User(id)`.
3. **Paging** in `GET /employees` (`Skip` / `Take`).
4. **Leave requests** module.
5. **Reports** – export salary slips to PDF/Excel.
6. **Check-in/check-out times** – `CheckIn`/`CheckOut` already exist in the model; add inputs on the Attendance page.
7. **Unit tests** with xUnit and the EF Core in-memory provider.
8. **Deploy** – `npm run build` (serves `dist/`), `dotnet publish -c Release`, and host on IIS or Azure.

## Glossary

- **API** – a program other programs talk to over HTTP.
- **CRUD** – Create, Read, Update, Delete.
- **DTO** – object describing the JSON sent/received.
- **EF Core** – library that maps C# classes to database tables.
- **Migration** – a generated script that changes the database structure.
- **JWT** – signed token that proves you are logged in.
- **CORS** – browser rule that controls which websites may call an API.
- **JSX** – HTML-like syntax inside JavaScript used by React.
- **Hook** – React function starting with `use` (`useState`, `useEffect`).
