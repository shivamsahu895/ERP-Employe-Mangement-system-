# 03 – Backend Explained (ASP.NET Core, .NET 6)

Folder: `backend/ErpApi`. Read the files in this order. Each snippet is followed by a plain-English explanation.

## The big idea

A **Web API** is a program that waits for HTTP requests (like `GET /api/employees`) and answers with JSON. It never draws web pages; React does that.

```
Request ─▶ Program.cs pipeline ─▶ Controller ─▶ AppDbContext ─▶ SQL Server
Response ◀────────────────────── Controller ◀───────────────────┘
```

## 1. Models – the database tables

`Models/Employee.cs`

```csharp
public class Employee
{
    public int Id { get; set; }
    public string FirstName { get; set; } = string.Empty;
    public decimal BasicSalary { get; set; }
    public int DepartmentId { get; set; }          // foreign key
    public Department? Department { get; set; }   // navigation property
    public List<Attendance> Attendances { get; set; } = new();
}
```

- **One class = one table. One property = one column.**
- `Id` is automatically the primary key (EF Core convention: a property called `Id`).
- `string.Empty` avoids "null" warnings; `string?` means the column may be empty (NULL).
- `DepartmentId` stores the number; `Department` lets C# code jump to the full department object.
- Other models: `Department`, `Attendance`, `Salary`, `User` (same pattern).

## 2. AppDbContext – the database gateway

`Data/AppDbContext.cs`

```csharp
public DbSet<Employee> Employees => Set<Employee>();

protected override void OnModelCreating(ModelBuilder b)
{
    b.Entity<Employee>().HasIndex(e => e.Email).IsUnique();
    b.Entity<Attendance>().HasIndex(a => new { a.EmployeeId, a.Date }).IsUnique();
    b.Entity<Employee>().Property(e => e.BasicSalary).HasPrecision(18, 2);
    b.Entity<Employee>().HasOne(e => e.Department).WithMany(d => d.Employees)
        .HasForeignKey(e => e.DepartmentId).OnDelete(DeleteBehavior.Restrict);
}
```

- Each `DbSet<T>` = a table you can query: `_db.Employees.Where(...)`.
- `OnModelCreating` adds rules: unique email, one attendance row per employee per day, money columns with 2 decimals, and **Restrict** = you cannot delete a department that still has employees.

## 3. DbSeeder – starter data

`Data/DbSeeder.cs` adds the `admin` user (password stored as a **BCrypt hash**, never plain text) plus 3 departments and 3 employees – only when the tables are empty.

```csharp
PasswordHash = BCrypt.Net.BCrypt.HashPassword("Admin@123")
```

## 4. DTOs – what goes over the wire

`DTOs/Dtos.cs`

```csharp
public class EmployeeDto
{
    [Required, MaxLength(100)] public string FirstName { get; set; } = string.Empty;
    [Required, EmailAddress]   public string Email { get; set; } = string.Empty;
    public string? DepartmentName { get; set; }   // extra info for display
}
```

- A **DTO** (Data Transfer Object) is the shape of the JSON. We don't return `Employee` directly because it would leak internal fields (e.g. password hashes in `User`) and create endless loops (Employee → Department → Employees → ...).
- `[Required]`, `[EmailAddress]`, `[MaxLength]` are **validation**: `[ApiController]` automatically replies `400 Bad Request` if they fail.

## 5. TokenService – making the JWT

`Services/TokenService.cs`

A **JWT** is a signed text token. After login the server gives it to the browser; the browser sends it back with every request to prove who it is.

```csharp
var claims = new[] {
    new Claim(ClaimTypes.Name, user.Username),
    new Claim(ClaimTypes.Role, user.Role) };
var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_config["Jwt:Key"]!));
var token = new JwtSecurityToken(issuer, audience, claims,
    expires: DateTime.UtcNow.AddHours(8),
    signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));
```

- **Claims** = facts inside the token (name, role).
- The token is **signed** with the secret `Jwt:Key` from `appsettings.json`; nobody can fake one without that key.
- Expires after 8 hours.

## 6. Program.cs – wiring everything

`Program.cs` runs first. Top half = "register services"; bottom half = "request pipeline".

| Section | Code | Meaning |
|---|---|---|
| Database | `AddDbContext<AppDbContext>(... UseSqlServer ...)` | Connect to SQL Server |
| Services | `AddScoped<TokenService>()` | Create one TokenService per request when asked for |
| JWT | `AddAuthentication().AddJwtBearer(...)` | Check the `Authorization: Bearer <token>` header |
| CORS | `AddCors(... WithOrigins("http://localhost:5173") ...)` | Browsers block calls between different addresses; this allows our React site |
| Swagger | `AddSwaggerGen` | Test page at `/swagger` with an *Authorize* button |
| Startup | `db.Database.Migrate(); DbSeeder.Seed(db);` | Create DB and sample data |
| Pipeline | `UseCors → UseAuthentication → UseAuthorization → MapControllers` | **Order matters.** |

## 7. Controllers – the endpoints

A controller is a class whose methods answer URLs.

```csharp
[ApiController]
[Route("api/[controller]")]     // -> /api/employees
[Authorize]                     // must be logged in
public class EmployeesController : ControllerBase
{
    private readonly AppDbContext _db;
    public EmployeesController(AppDbContext db) => _db = db;   // dependency injection

    [HttpGet]                                   // GET /api/employees
    public async Task<ActionResult<IEnumerable<EmployeeDto>>> GetAll(string? search, int? departmentId)
    {
        var query = _db.Employees.Include(e => e.Department).AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
            query = query.Where(e => e.FirstName.Contains(search) || ...);
        return await query.OrderBy(e => e.FirstName).Select(e => ToDto(e)).ToListAsync();
    }
}
```

- `[Route("api/[controller]")]` – `[controller]` becomes the class name without "Controller".
- **Dependency injection**: we just ask for `AppDbContext` in the constructor and ASP.NET gives it to us.
- `Include(...)` also loads the department (a SQL JOIN). `Where(...)` becomes a SQL `WHERE`. EF Core writes the SQL for you.
- `async/await` – the server does not sit idle waiting for the database.
- `search` and `departmentId` come from the URL: `/api/employees?search=ravi&departmentId=2`.

HTTP verbs used: **GET** read, **POST** create, **PUT** update, **DELETE** remove.

### What each controller does

| Controller | Highlights |
|---|---|
| `AuthController` | `POST /login` – finds user, `BCrypt.Verify(password, hash)`, returns JWT. `[AllowAnonymous]` makes it public. |
| `DepartmentsController` | CRUD; blocks duplicate names; refuses delete if employees exist. |
| `EmployeesController` | CRUD; search and department filter; duplicate-email check; deleting an employee also deletes their attendance/salary rows. |
| `AttendanceController` | `GET ?date=` returns **every active employee** with their status for that day ("Not Marked" if none). `POST` is an **upsert**: update the row if it exists, otherwise insert. |
| `SalariesController` | `POST /generate` makes a row for each active employee without one this month. `PUT` edits allowances/deductions. `POST /{id}/pay` marks paid. |
| `DashboardController` | `GET /summary` runs counts and sums for the dashboard. |

### Salary calculation (SalariesController.Generate)

```csharp
var lostDays  = absentDays + 0.5m * halfDays;
var deduction = Math.Round(emp.BasicSalary / 30 * lostDays, 2);
NetSalary     = emp.BasicSalary - deduction;      // allowances start at 0, editable later
```

Example: basic 70,000, 1 absent day → 70,000 / 30 × 1 = 2,333.33 deduction → net 67,666.67.

## 8. Settings

`appsettings.json` has three blocks: `ConnectionStrings` (DB), `Jwt` (secret key, issuer, audience) and `Cors` (allowed website addresses). **Change `Jwt:Key` to your own long random string** before real use.

## 9. Try it with Swagger

1. `dotnet run --urls http://localhost:5000`, open http://localhost:5000/swagger.
2. Open `POST /api/auth/login` → *Try it out* → body `{"username":"admin","password":"Admin@123"}` → Execute.
3. Copy the `token` value, click **Authorize** (top right), paste it, confirm.
4. Now try `GET /api/employees`.

Next: [04 – Frontend explained](04-frontend-explained.md)
