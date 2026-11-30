using ErpApi.Authorization;
using ErpApi.Models;

namespace ErpApi.Data;

// Inserts starter data the first time the app runs.
public static class DbSeeder
{
    // Batches of rights added by later app versions (by screen prefix).
    // Upgrade 1 -> version 2: leave, tasks, reports.  Upgrade 2 -> version 3: documents, AI.  Upgrade 3 -> version 4: self-service.
    // To add a future batch, append a new line here.
    private static readonly List<string[]> RightsUpgrades = new()
    {
        new[] { "leave.", "tasks.", "reports." },
        new[] { "documents.", "ai." },
        new[] { "self." },                     // version 4: clock-in, own payslips
    };

    private static void SetRightsVersion(AppDbContext db, SystemSetting? row, int version)
    {
        if (row == null) db.SystemSettings.Add(new SystemSetting { Key = "RoleRightsVersion", Value = version.ToString() });
        else row.Value = version.ToString();
    }

    public static void Seed(AppDbContext db)
    {
        if (!db.Users.Any())
        {
            db.Users.Add(new User
            {
                Username = "admin",
                FullName = "Shivam Kumar Sahu",
                PasswordHash = BCrypt.Net.BCrypt.HashPassword("Admin@123"),
                Role = "Admin"
            });
        }
        else
        {
            // Databases created before FullName/IsActive existed: fill in the admin's details once.
            var admin = db.Users.FirstOrDefault(u => u.Username == "admin" && u.FullName == "");
            if (admin != null)
            {
                admin.FullName = "Shivam Kumar Sahu";
                admin.IsActive = true;
                admin.CreatedAt = DateTime.UtcNow;
            }
        }

        if (!db.Departments.Any())
        {
            db.Departments.AddRange(
                new Department { Name = "Human Resources", Description = "People and hiring" },
                new Department { Name = "Engineering", Description = "Software development" },
                new Department { Name = "Finance", Description = "Accounts and payroll" });
            db.SaveChanges();

            var hr = db.Departments.First(d => d.Name == "Human Resources").Id;
            var eng = db.Departments.First(d => d.Name == "Engineering").Id;
            var fin = db.Departments.First(d => d.Name == "Finance").Id;

            db.Employees.AddRange(
                new Employee { FirstName = "Asha", LastName = "Patel", Email = "asha@example.com", Phone = "9000000001", Designation = "HR Manager", DateOfJoining = new DateTime(2022, 1, 10), BasicSalary = 50000, DepartmentId = hr },
                new Employee { FirstName = "Ravi", LastName = "Kumar", Email = "ravi@example.com", Phone = "9000000002", Designation = "Software Engineer", DateOfJoining = new DateTime(2022, 6, 1), BasicSalary = 70000, DepartmentId = eng },
                new Employee { FirstName = "Meera", LastName = "Shah", Email = "meera@example.com", Phone = "9000000003", Designation = "Accountant", DateOfJoining = new DateTime(2023, 3, 15), BasicSalary = 45000, DepartmentId = fin });
        }

        // Roles: Admin (all rights, locked) + HR + Employee with their standard rights.
        var versionRow = db.SystemSettings.Find("RoleRightsVersion");
        if (!db.Roles.Any())
        {
            db.Roles.Add(new Role { Name = "Admin", Description = "System Master – full access to everything", IsSystem = true });
            foreach (var (name, rights) in Permissions.RoleTemplates)
            {
                db.Roles.Add(new Role
                {
                    Name = name,
                    Description = name == "HR" ? "HR Manager – people, attendance, leave and payroll" : "Regular employee – mostly view-only",
                    Permissions = rights.Select(p => new RolePermission { Permission = p }).ToList()
                });
            }
            SetRightsVersion(db, versionRow, RightsUpgrades.Count + 1);
        }
        else
        {
            // When a new version of the app adds screens, the built-in HR / Employee roles get the new
            // standard rights ONCE. The stored version number makes sure a right the admin removed on
            // purpose is never added back on the next start.
            var current = versionRow != null ? int.Parse(versionRow.Value)
                : db.RolePermissions.Any(p => p.Permission.StartsWith("leave.")) ? 2 : 1; // databases from before this setting existed
            for (var v = current; v <= RightsUpgrades.Count; v++)
            {
                var prefixes = RightsUpgrades[v - 1];
                foreach (var (name, rights) in Permissions.RoleTemplates)
                {
                    var role = db.Roles.Where(r => r.Name == name).Select(r => new { r.Id, Has = r.Permissions.Select(p => p.Permission).ToList() }).FirstOrDefault();
                    if (role == null) continue;
                    foreach (var p in rights.Where(p => prefixes.Any(p.StartsWith) && !role.Has.Contains(p)))
                        db.RolePermissions.Add(new RolePermission { RoleId = role.Id, Permission = p });
                }
            }
            SetRightsVersion(db, versionRow, RightsUpgrades.Count + 1);
        }

        // Leave types with yearly allowances.
        if (!db.LeaveTypes.Any())
        {
            db.LeaveTypes.AddRange(
                new LeaveType { Name = "Casual Leave", DaysPerYear = 12 },
                new LeaveType { Name = "Sick Leave", DaysPerYear = 10 },
                new LeaveType { Name = "Earned Leave", DaysPerYear = 15 },
                new LeaveType { Name = "Unpaid Leave", DaysPerYear = 0, IsPaid = false });
        }

        // Fixed-date national holidays for this year (HR adds festivals like Diwali in Leave -> Holidays).
        if (!db.Holidays.Any())
        {
            var y = DateTime.Today.Year;
            db.Holidays.AddRange(
                new Holiday { Date = new DateTime(y, 1, 26), Name = "Republic Day" },
                new Holiday { Date = new DateTime(y, 8, 15), Name = "Independence Day" },
                new Holiday { Date = new DateTime(y, 10, 2), Name = "Gandhi Jayanti" },
                new Holiday { Date = new DateTime(y, 12, 25), Name = "Christmas" });
        }

        db.SaveChanges();
    }
}
