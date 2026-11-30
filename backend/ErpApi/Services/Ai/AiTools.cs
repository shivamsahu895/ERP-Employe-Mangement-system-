using System.Security.Claims;
using System.Text.Json;
using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.Services;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Services.Ai;

// The "tools" the AI assistant may call to read ERP data.
//
// SECURITY – the most important part of the AI feature:
//  • A tool is only OFFERED to the AI if the logged-in user has the right for it.
//  • Every tool runs as the logged-in user and applies the same rules as the normal API
//    (e.g. salaries only with "employees.salary", documents by DocumentAccess).
//  • Tools only READ data. The assistant cannot create, change or delete anything.
// So the AI can never show a user something they couldn't already open themselves.
public class AiTools
{
    // One tool: name + description + JSON-schema properties + the code that runs it.
    public record ToolDef(
        string Name,
        string Description,
        Dictionary<string, object> Properties,
        string[] Required,
        Func<IReadOnlyDictionary<string, JsonElement>, Task<object>> Run);

    private readonly AppDbContext _db;
    private readonly PermissionService _permissions;
    private readonly TeamService _team;

    public AiTools(AppDbContext db, PermissionService permissions, TeamService team)
    {
        _db = db;
        _permissions = permissions;
        _team = team;
    }

    private const int MaxRows = 50; // keep tool results small

    // Small helpers to read tool inputs safely.
    private static string? Str(IReadOnlyDictionary<string, JsonElement> i, string k) =>
        i.TryGetValue(k, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
    private static int? Int(IReadOnlyDictionary<string, JsonElement> i, string k) =>
        i.TryGetValue(k, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var n) ? n : null;
    private static DateTime? Date(IReadOnlyDictionary<string, JsonElement> i, string k) =>
        DateTime.TryParse(Str(i, k), out var d) ? d.Date : null;

    private static Dictionary<string, object> Prop(string type, string description, string[]? @enum = null) =>
        @enum == null
            ? new() { ["type"] = type, ["description"] = description }
            : new() { ["type"] = type, ["description"] = description, ["enum"] = @enum };

    // Builds the list of tools THIS user may use.
    public async Task<List<ToolDef>> ForUserAsync(ClaimsPrincipal user)
    {
        var me = PermissionService.UserId(user);
        var rights = await _permissions.GetForUserAsync(me);
        bool Has(params string[] p) => p.Any(rights.Contains);
        var myEmp = await _db.Users.Where(u => u.Id == me).Select(u => u.EmployeeId).FirstOrDefaultAsync();
        var today = DateTime.Today;
        var tools = new List<ToolDef>();

        if (Has(Permissions.DashboardView))
            tools.Add(new("get_company_overview",
                "Company totals for today: active employees, departments, present/absent today, people on leave today.",
                new(), Array.Empty<string>(),
                async _ => new
                {
                    date = today.ToString("yyyy-MM-dd"),
                    activeEmployees = await _db.Employees.CountAsync(e => e.Status == "Active"),
                    departments = await _db.Departments.CountAsync(),
                    presentToday = await _db.Attendances.CountAsync(a => a.Date == today && a.Status == "Present"),
                    absentToday = await _db.Attendances.CountAsync(a => a.Date == today && a.Status == "Absent"),
                    onLeaveToday = await _db.LeaveRequests.CountAsync(r => r.Status == "Approved" && r.StartDate <= today && r.EndDate >= today),
                }));

        if (Has(Permissions.EmployeesView))
        {
            var withSalary = Has(Permissions.EmployeesSalary);
            tools.Add(new("search_employees",
                "Find employees by name/email/designation and/or department. Returns name, department, designation, status, joining date"
                + (withSalary ? " and monthly basic salary (INR)." : ". Salary is NOT available to this user."),
                new()
                {
                    ["query"] = Prop("string", "Part of a name, email or designation. Leave empty for everyone."),
                    ["department"] = Prop("string", "Department name, e.g. Engineering"),
                },
                Array.Empty<string>(),
                async i =>
                {
                    var q = _db.Employees.Include(e => e.Department).AsQueryable();
                    if (Str(i, "query") is { Length: > 0 } s)
                        q = q.Where(e => e.FirstName.Contains(s) || e.LastName.Contains(s) || e.Email.Contains(s) || e.Designation.Contains(s));
                    if (Str(i, "department") is { Length: > 0 } d) q = q.Where(e => e.Department!.Name.Contains(d));
                    var list = await q.OrderBy(e => e.FirstName).Take(MaxRows).ToListAsync();
                    return list.Select(e => new
                    {
                        name = $"{e.FirstName} {e.LastName}", email = e.Email, department = e.Department!.Name,
                        e.Designation, e.Status, joined = e.DateOfJoining.ToString("yyyy-MM-dd"),
                        basicSalary = withSalary ? e.BasicSalary : (decimal?)null,
                    });
                }));
        }

        if (Has(Permissions.DepartmentsView, Permissions.EmployeesView))
            tools.Add(new("list_departments", "All departments with their description and number of active employees.",
                new(), Array.Empty<string>(),
                async _ => await _db.Departments.OrderBy(d => d.Name)
                    .Select(d => new { d.Name, d.Description, activeEmployees = d.Employees.Count(e => e.Status == "Active") }).ToListAsync()));

        if (Has(Permissions.AttendanceView))
            tools.Add(new("get_attendance",
                "Attendance register for one date: every active employee with Present/Absent/Leave/HalfDay/Not Marked.",
                new() { ["date"] = Prop("string", "Date as YYYY-MM-DD. Defaults to today.") },
                Array.Empty<string>(),
                async i =>
                {
                    var day = Date(i, "date") ?? today;
                    var emps = await _db.Employees.Where(e => e.Status == "Active").OrderBy(e => e.FirstName).Take(MaxRows).ToListAsync();
                    var marks = await _db.Attendances.Where(a => a.Date == day).ToListAsync();
                    return new
                    {
                        date = day.ToString("yyyy-MM-dd"),
                        rows = emps.Select(e => new { name = $"{e.FirstName} {e.LastName}", status = marks.FirstOrDefault(m => m.EmployeeId == e.Id)?.Status ?? "Not Marked" })
                    };
                }));

        if (Has(Permissions.LeaveView))
        {
            tools.Add(new("get_my_leave",
                "The current user's own leave balance per leave type for this year and their recent leave requests.",
                new(), Array.Empty<string>(),
                async _ =>
                {
                    if (myEmp == null) return new { linked = false, note = "This login is not linked to an employee record, so it has no leave balance." };
                    var year = today.Year;
                    var types = await _db.LeaveTypes.Where(t => t.IsActive).ToListAsync();
                    var reqs = await _db.LeaveRequests.Include(r => r.LeaveType).Where(r => r.EmployeeId == myEmp && r.StartDate.Year == year).ToListAsync();
                    return new
                    {
                        linked = true,
                        year,
                        balances = types.Select(t =>
                        {
                            var used = reqs.Where(r => r.LeaveTypeId == t.Id && r.Status == "Approved").Sum(r => r.Days);
                            var pending = reqs.Where(r => r.LeaveTypeId == t.Id && r.Status == "Pending").Sum(r => r.Days);
                            return new { type = t.Name, paid = t.IsPaid, allowed = t.IsPaid ? t.DaysPerYear : (decimal?)null, used, pending, remaining = t.IsPaid ? t.DaysPerYear - used - pending : (decimal?)null };
                        }),
                        recentRequests = reqs.OrderByDescending(r => r.StartDate).Take(10).Select(r => new
                        { type = r.LeaveType!.Name, from = r.StartDate.ToString("yyyy-MM-dd"), to = r.EndDate.ToString("yyyy-MM-dd"), r.Days, r.Status })
                    };
                }));

            tools.Add(new("who_is_on_leave",
                "People with APPROVED leave on a given date (team calendar). Reasons are private and not included.",
                new() { ["date"] = Prop("string", "Date as YYYY-MM-DD. Defaults to today.") },
                Array.Empty<string>(),
                async i =>
                {
                    var day = Date(i, "date") ?? today;
                    var list = await _db.LeaveRequests.Include(r => r.Employee).Include(r => r.LeaveType)
                        .Where(r => r.Status == "Approved" && r.StartDate <= day && r.EndDate >= day).Take(MaxRows).ToListAsync();
                    return new { date = day.ToString("yyyy-MM-dd"), people = list.Select(r => new { name = $"{r.Employee!.FirstName} {r.Employee.LastName}", type = r.LeaveType!.Name, until = r.EndDate.ToString("yyyy-MM-dd") }) };
                }));
        }

        if (Has(Permissions.LeaveApprove, Permissions.LeaveManage))
            tools.Add(new("list_leave_requests",
                "Everyone's leave requests (for approvers). Filter by status.",
                new() { ["status"] = Prop("string", "Request status", new[] { "Pending", "Approved", "Rejected", "Cancelled" }) },
                Array.Empty<string>(),
                async i =>
                {
                    var q = _db.LeaveRequests.Include(r => r.Employee).Include(r => r.LeaveType).AsQueryable();
                    if (Str(i, "status") is { Length: > 0 } s) q = q.Where(r => r.Status == s);
                    var list = await q.OrderByDescending(r => r.AppliedAt).Take(MaxRows).ToListAsync();
                    return list.Select(r => new
                    {
                        employee = $"{r.Employee!.FirstName} {r.Employee.LastName}", type = r.LeaveType!.Name,
                        from = r.StartDate.ToString("yyyy-MM-dd"), to = r.EndDate.ToString("yyyy-MM-dd"), r.Days, r.Status, r.Reason
                    });
                }));

        if (Has(Permissions.TasksView))
        {
            var manager = Has(Permissions.TasksManage);
            tools.Add(new("list_tasks",
                "Tasks the user is involved in (assigned to them or created by them)" + (manager ? ", or ALL tasks with scope=all" : "") + ". Includes status, priority, due date, overdue flag.",
                new()
                {
                    ["scope"] = Prop("string", "mine = assigned to me, involved = assigned to or created by me" + (manager ? ", all = every task" : ""),
                        manager ? new[] { "mine", "involved", "all" } : new[] { "mine", "involved" }),
                    ["status"] = Prop("string", "Filter by status", new[] { "Todo", "InProgress", "Review", "Done" }),
                },
                Array.Empty<string>(),
                async i =>
                {
                    var q = _db.Tasks.Include(t => t.Assignee).Include(t => t.CreatedBy).AsQueryable();
                    q = Str(i, "scope") switch
                    {
                        "all" when manager => q,
                        "mine" => q.Where(t => t.AssigneeId == me),
                        _ => q.Where(t => t.AssigneeId == me || t.CreatedById == me),
                    };
                    if (Str(i, "status") is { Length: > 0 } s) q = q.Where(t => t.Status == s);
                    var list = await q.OrderBy(t => t.Status == "Done").ThenBy(t => t.DueDate).Take(MaxRows).ToListAsync();
                    return list.Select(t => new
                    {
                        t.Title, t.Status, t.Priority, due = t.DueDate?.ToString("yyyy-MM-dd"),
                        overdue = t.Status != "Done" && t.DueDate < today,
                        assignee = t.Assignee?.FullName ?? "Unassigned", createdBy = t.CreatedBy?.FullName
                    });
                }));
        }

        if (Has(Permissions.SalaryView))
            tools.Add(new("get_payroll_summary",
                "Payroll for a month: total net salary, paid vs pending, and the amount per employee (INR).",
                new()
                {
                    ["month"] = Prop("integer", "Month number 1-12. Defaults to the current month."),
                    ["year"] = Prop("integer", "Year, e.g. 2026. Defaults to the current year."),
                },
                Array.Empty<string>(),
                async i =>
                {
                    var m = Int(i, "month") ?? today.Month;
                    var y = Int(i, "year") ?? today.Year;
                    var rows = await _db.Salaries.Include(s => s.Employee).Where(s => s.Month == m && s.Year == y).ToListAsync();
                    return new
                    {
                        month = m, year = y, generated = rows.Count > 0,
                        totalNet = rows.Sum(r => r.NetSalary),
                        paid = rows.Where(r => r.PaymentStatus == "Paid").Sum(r => r.NetSalary),
                        pending = rows.Where(r => r.PaymentStatus != "Paid").Sum(r => r.NetSalary),
                        employees = rows.Take(MaxRows).Select(r => new { name = $"{r.Employee!.FirstName} {r.Employee.LastName}", r.BasicSalary, r.Allowances, r.Deductions, r.NetSalary, r.PaymentStatus })
                    };
                }));

        if (Has(Permissions.DocumentsView, Permissions.DocumentsManage))
        {
            var docManager = Has(Permissions.DocumentsManage);
            tools.Add(new("search_documents",
                "Search the documents this user is allowed to see (title, category, description). Returns metadata only, not the file contents.",
                new()
                {
                    ["query"] = Prop("string", "Words to look for in the title or description"),
                    ["category"] = Prop("string", "Category", DocumentsControllerCategories),
                },
                Array.Empty<string>(),
                async i =>
                {
                    var q = DocumentAccess.Visible(_db.Documents.Include(d => d.Employee), docManager, myEmp, me);
                    if (Str(i, "query") is { Length: > 0 } s) q = q.Where(d => d.Title.Contains(s) || (d.Description != null && d.Description.Contains(s)));
                    if (Str(i, "category") is { Length: > 0 } c) q = q.Where(d => d.Category == c);
                    var list = await q.OrderByDescending(d => d.UpdatedAt).Take(MaxRows).ToListAsync();
                    return list.Select(d => new
                    {
                        d.Id, d.Title, d.Category, d.Scope, employee = d.Employee == null ? null : $"{d.Employee.FirstName} {d.Employee.LastName}",
                        file = d.FileName, version = d.CurrentVersion, updated = d.UpdatedAt.ToString("yyyy-MM-dd"), expires = d.ExpiryDate?.ToString("yyyy-MM-dd"),
                        link = $"/documents?open={d.Id}"
                    });
                }));
        }

        // ---------- Holidays (everyone) ----------
        tools.Add(new("get_holidays",
            "Company holidays. Without a year: the next upcoming holidays. With a year: all holidays of that year.",
            new() { ["year"] = Prop("integer", "Year, e.g. 2026. Leave empty for upcoming holidays.") },
            Array.Empty<string>(),
            async i =>
            {
                var y = Int(i, "year");
                var q = y == null ? _db.Holidays.Where(h => h.Date >= today).OrderBy(h => h.Date).Take(10)
                                  : _db.Holidays.Where(h => h.Date.Year == y).OrderBy(h => h.Date);
                return (await q.ToListAsync()).Select(h => new { date = h.Date.ToString("yyyy-MM-dd"), day = h.Date.DayOfWeek.ToString(), h.Name, optional = h.IsOptional });
            }));

        if (Has(Permissions.SelfClock))
            tools.Add(new("get_my_attendance",
                "The current user's own attendance for a month: each day's status, check-in/out times, late days and totals.",
                new()
                {
                    ["month"] = Prop("integer", "Month 1-12. Defaults to the current month."),
                    ["year"] = Prop("integer", "Year. Defaults to the current year."),
                },
                Array.Empty<string>(),
                async i =>
                {
                    if (myEmp == null) return new { linked = false };
                    var m = Int(i, "month") ?? today.Month;
                    var y = Int(i, "year") ?? today.Year;
                    var rows = await _db.Attendances.Where(a => a.EmployeeId == myEmp && a.Date.Month == m && a.Date.Year == y).OrderBy(a => a.Date).ToListAsync();
                    return (object)new
                    {
                        linked = true, month = m, year = y,
                        days = rows.Select(a => new { date = a.Date.ToString("yyyy-MM-dd"), a.Status, checkIn = a.CheckIn?.ToString(@"hh\:mm"), checkOut = a.CheckOut?.ToString(@"hh\:mm"), late = a.IsLate }),
                        present = rows.Count(a => a.Status == "Present"), absent = rows.Count(a => a.Status == "Absent"),
                        halfDays = rows.Count(a => a.Status == "HalfDay"), lateDays = rows.Count(a => a.IsLate),
                    };
                }));

        if (Has(Permissions.SelfPayslips))
            tools.Add(new("get_my_payslips",
                "The current user's OWN salary per month (basic, allowances, deductions, net, paid or pending). Payslip PDFs are on /payslips.",
                new(), Array.Empty<string>(),
                async _ =>
                {
                    if (myEmp == null) return new { linked = false };
                    return (await _db.Salaries.Where(s => s.EmployeeId == myEmp).OrderByDescending(s => s.Year).ThenByDescending(s => s.Month).Take(12).ToListAsync())
                        .Select(s => new { month = $"{s.Year}-{s.Month:00}", s.BasicSalary, s.Allowances, s.Deductions, s.NetSalary, s.PaymentStatus });
                }));

        // Managers (people report to them in the org chart) get a team tool.
        var team = await _team.MyTeamAsync(me);
        if (team.Count > 0)
            tools.Add(new("get_my_team",
                "For managers: the people who report to the current user (directly or indirectly), with today's attendance and approved or pending leave in the next 7 days.",
                new(), Array.Empty<string>(),
                async _ =>
                {
                    var weekEnd = today.AddDays(7);
                    var emps = await _db.Employees.Include(e => e.Department).Where(e => team.Contains(e.Id)).OrderBy(e => e.FirstName).Take(MaxRows).ToListAsync();
                    var marks = await _db.Attendances.Where(a => a.Date == today && team.Contains(a.EmployeeId)).ToListAsync();
                    var leave = await _db.LeaveRequests.Include(r => r.LeaveType)
                        .Where(r => team.Contains(r.EmployeeId) && (r.Status == "Approved" || r.Status == "Pending") && r.StartDate <= weekEnd && r.EndDate >= today).ToListAsync();
                    return emps.Select(e => new
                    {
                        name = $"{e.FirstName} {e.LastName}", e.Designation, department = e.Department!.Name,
                        today = marks.FirstOrDefault(a => a.EmployeeId == e.Id)?.Status ?? "Not marked",
                        leave = leave.Where(r => r.EmployeeId == e.Id).Select(r => new { type = r.LeaveType!.Name, from = r.StartDate.ToString("yyyy-MM-dd"), to = r.EndDate.ToString("yyyy-MM-dd"), r.Status })
                    });
                }));

        if (Has(Permissions.AdminPanel))
            tools.Add(new("search_audit_log",
                "For admins: search the audit log (who did what and when). Newest first.",
                new()
                {
                    ["query"] = Prop("string", "Words in the summary or the person's name"),
                    ["entity"] = Prop("string", "Record type, e.g. Employee, User, Role, Salary, Leave, Document, Holiday, Attendance"),
                    ["days"] = Prop("integer", "Only the last N days (default 30)"),
                },
                Array.Empty<string>(),
                async i =>
                {
                    var since = DateTime.UtcNow.AddDays(-(Int(i, "days") ?? 30));
                    var q = _db.AuditLogs.Where(a => a.At >= since);
                    if (Str(i, "query") is { Length: > 0 } s) q = q.Where(a => a.Summary.Contains(s) || a.UserName.Contains(s));
                    if (Str(i, "entity") is { Length: > 0 } en) q = q.Where(a => a.Entity == en);
                    return (await q.OrderByDescending(a => a.Id).Take(MaxRows).ToListAsync())
                        .Select(a => new { at = a.At.ToLocalTime().ToString("yyyy-MM-dd HH:mm"), who = a.UserName, a.Action, a.Entity, a.Summary });
                }));

        return tools;
    }

    private static readonly string[] DocumentsControllerCategories = Controllers.DocumentsController.Categories;
}
