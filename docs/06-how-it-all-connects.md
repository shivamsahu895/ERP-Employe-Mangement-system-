# 06 – How Everything Connects

## Example: you click **Save** on a new employee

```
 1. Employees.jsx       save() → api.post('/employees', body)
 2. api/client.js       interceptor adds  Authorization: Bearer <JWT>
 3. Browser             POST http://localhost:5000/api/employees   (JSON body)
 4. ASP.NET Core        CORS check: is http://localhost:5173 allowed?      (Program.cs)
 5.                     Authentication: is the JWT valid and not expired?  (Program.cs)
 6.                     Routing: /api/employees + POST → EmployeesController.Create
 7.                     Validation: [Required], [EmailAddress] on EmployeeDto
 8. Controller          checks department exists + email not duplicated
 9. EF Core             _db.Employees.Add(emp); SaveChangesAsync()
10. SQL Server          INSERT INTO Employees (...) VALUES (...)
11. Controller          returns 201 Created + JSON
12. Employees.jsx       closes the modal and calls load() to refresh the list
```

## Example: logging in

1. `Login.jsx` → `login(username, password)` in `AuthContext`.
2. `POST /api/auth/login` (no token needed).
3. `AuthController` loads the user from SQL Server, `BCrypt.Verify` compares the password with the stored hash.
4. `TokenService` creates a signed JWT valid for 8 hours.
5. React saves it in `localStorage` and the user in state → `navigate('/')`.
6. From now on every request carries the token. If it expires, the server returns 401 and the interceptor redirects to `/login`.

## The three addresses that must agree

| Setting | File | Value |
|---|---|---|
| API address React calls | `frontend/.env` → `VITE_API_URL` | `http://localhost:5000/api` |
| Port the API listens on | `dotnet run --urls ...` | `http://localhost:5000` |
| Website address the API trusts | `appsettings.json` → `Cors:AllowedOrigins` | `http://localhost:5173` |

If you change one, change the matching one(s).

## Where data lives

- **Database**: permanent data (employees, salaries...).
- **localStorage in the browser**: only the JWT and the user's name/role.
- **React state**: temporary data on screen; lost on refresh and reloaded from the API.

## Security notes (what is and isn't done)

- Passwords are hashed with BCrypt; plain passwords are never stored.
- Endpoints are protected with `[Authorize]`; only login is public.
- Every endpoint is protected by a **user right** (for example `employees.edit`). The admin assigns rights per user, and requests without the right get 403. See [chapter 09](09-user-rights-permissions.md).
- Disabled accounts cannot log in.

## Live updates (SignalR)

Besides normal HTTP requests, every logged-in browser keeps one open connection to `http://localhost:5000/hubs/chat`. The server uses it to push chat messages, notifications and the online users list instantly. See [chapter 08](08-realtime-chat-notifications-admin.md).
- The JWT secret in `appsettings.json` is a placeholder. For real use keep secrets in environment variables or *user-secrets* (`dotnet user-secrets`).
