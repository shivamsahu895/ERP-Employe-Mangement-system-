# 02 – Database Setup & Connection

## 1. What is SQL Server Express?

A free version of Microsoft SQL Server. One computer can run several *instances*. Ours is named **SQLEXPRESS**, so its full name is `YOUR-PC-NAME\SQLEXPRESS` (or `.\SQLEXPRESS` / `localhost\SQLEXPRESS` locally).

Check that it is running:

```powershell
Get-Service MSSQL*            # Status should be Running
sqlcmd -L                     # lists servers
sqlcmd -S .\SQLEXPRESS -E -Q "SELECT @@VERSION"   # -E = use my Windows login
```

## 2. The connection string

A connection string tells the app *which* server and database to use and *how to log in*. It lives in
[backend/ErpApi/appsettings.json](../backend/ErpApi/appsettings.json):

```json
"ConnectionStrings": {
  "DefaultConnection": "Server=localhost\\SQLEXPRESS;Database=ErpDb;Trusted_Connection=True;TrustServerCertificate=True;"
}
```

| Part | Meaning |
|---|---|
| `Server=localhost\\SQLEXPRESS` | Which SQL Server. `\\` is just `\` written inside JSON. |
| `Database=ErpDb` | Database name. It is **created automatically** if missing. |
| `Trusted_Connection=True` | Log in with your Windows account (no password in the file). |
| `TrustServerCertificate=True` | Accept SQL Server's self-signed certificate (fine for local development). |

**Using a username/password instead** (SQL authentication):

```
Server=localhost\\SQLEXPRESS;Database=ErpDb;User Id=sa;Password=YourPassword;TrustServerCertificate=True;
```

**Different PC name or default instance?** Change `Server=` (e.g. `Server=localhost;` for a default instance).

## 3. How the code uses it

In [Program.cs](../backend/ErpApi/Program.cs):

```csharp
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection")));
```

- `AddDbContext<AppDbContext>` registers our database class so controllers can ask for it.
- `UseSqlServer(...)` says "use SQL Server" and passes the connection string read from `appsettings.json`.

## 4. How the tables get created (Code-First)

We never write `CREATE TABLE` ourselves. We write C# classes ([Models/](../backend/ErpApi/Models)) and EF Core generates the SQL.

1. **Models** describe tables – e.g. `Employee` → table `Employees`.
2. **`AppDbContext`** lists them as `DbSet<...>` properties.
3. **A migration** is a generated C# file that holds the "create/alter tables" steps:

```powershell
cd backend/ErpApi
dotnet ef migrations add InitialCreate    # generates files in Migrations/
```

4. **Applying it** creates/updates the real database. Our app does this at start-up in `Program.cs`:

```csharp
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.Migrate();     // create DB + tables if needed
    DbSeeder.Seed(db);         // insert admin user + sample data if empty
}
```

You can also apply it by hand: `dotnet ef database update`.

### When you change a model
Example: add `Address` to `Employee`. Then run:

```powershell
dotnet ef migrations add AddEmployeeAddress
dotnet run          # Migrate() applies it
```

## 5. The tables

```
Departments 1 ──── * Employees 1 ──── * Attendances
                         1
                         └──── * Salaries
Users  (separate: logins)
```

| Table | Main columns |
|---|---|
| `Users` | Id, Username (unique), PasswordHash, Role |
| `Departments` | Id, Name (unique), Description |
| `Employees` | Id, FirstName, LastName, Email (unique), Phone, Designation, DateOfJoining, BasicSalary, Status, **DepartmentId** (FK) |
| `Attendances` | Id, **EmployeeId** (FK), Date, Status, CheckIn, CheckOut – unique per (employee, date) |
| `Salaries` | Id, **EmployeeId** (FK), Month, Year, BasicSalary, Allowances, Deductions, NetSalary, PaymentStatus, PaidOn – unique per (employee, month, year) |

*FK = foreign key: a column that points to a row in another table. It stops you from creating an employee for a department that doesn't exist.*

## 6. Look at the data yourself

```powershell
sqlcmd -S .\SQLEXPRESS -E -d ErpDb -Q "SELECT * FROM Employees"
```

Or open **SSMS** → connect to `.\SQLEXPRESS` → Databases → ErpDb → Tables.

## 7. Starting over with a clean database

If you want to reset everything (this **deletes all data**):

```powershell
cd backend/ErpApi
dotnet ef database drop
dotnet run        # recreates and re-seeds
```

Next: [03 – Backend explained](03-backend-explained.md)
