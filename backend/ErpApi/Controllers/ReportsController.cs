using ErpApi.Authorization;
using ErpApi.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// Reports & analytics: one call returns every number the Reports page needs for a month.
// Money figures (payroll trend, salary by department, average salary) are only included
// for users who also have "salary.view" – otherwise those fields are null.
[ApiController]
[Route("api/reports")]
[HasPermission(Permissions.ReportsView)]
public class ReportsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly PermissionService _permissions;

    public ReportsController(AppDbContext db, PermissionService permissions)
    {
        _db = db;
        _permissions = permissions;
    }

    // GET /api/reports/overview?month=10&year=2026
    [HttpGet("overview")]
    public async Task<IActionResult> Overview(int? month, int? year)
    {
        var m = month ?? DateTime.Today.Month;
        var y = year ?? DateTime.Today.Year;
        if (m < 1 || m > 12 || y < 2000) return BadRequest(new { message = "Invalid month or year" });

        var first = new DateTime(y, m, 1);
        var last = first.AddMonths(1).AddDays(-1);
        var canMoney = await _permissions.HasAnyAsync(User, Permissions.SalaryView);

        // ---- People ----
        var activeEmployees = await _db.Employees.CountAsync(e => e.Status == "Active");
        var newJoiners = await _db.Employees.CountAsync(e => e.DateOfJoining.Year == y);
        var headcount = await _db.Departments.OrderBy(d => d.Name)
            .Select(d => new { department = d.Name, count = d.Employees.Count(e => e.Status == "Active") }).ToListAsync();

        // ---- Attendance (one row per day of the month) ----
        var att = await _db.Attendances.Where(a => a.Date >= first && a.Date <= last)
            .GroupBy(a => new { a.Date, a.Status }).Select(g => new { g.Key.Date, g.Key.Status, Count = g.Count() }).ToListAsync();
        var daily = Enumerable.Range(0, (last - first).Days + 1).Select(i =>
        {
            var d = first.AddDays(i);
            int C(string s) => att.Where(a => a.Date == d && a.Status == s).Sum(a => a.Count);
            return new { date = d, present = C("Present"), absent = C("Absent"), leave = C("Leave"), halfDay = C("HalfDay") };
        }).ToList();
        int presentTotal = daily.Sum(d => d.present), absentTotal = daily.Sum(d => d.absent),
            leaveTotal = daily.Sum(d => d.leave), halfTotal = daily.Sum(d => d.halfDay);
        // Attendance rate = days worked / days that should have been worked (approved leave is not counted against it).
        var expected = presentTotal + absentTotal + halfTotal;
        double? attendanceRate = expected == 0 ? null : Math.Round((presentTotal + 0.5 * halfTotal) * 100.0 / expected, 1);

        // ---- Leave (whole year) ----
        var leaveRows = await _db.LeaveRequests.Where(r => r.StartDate.Year == y)
            .Select(r => new { r.Status, Type = r.LeaveType!.Name, r.Days }).ToListAsync();
        var leaveByType = leaveRows.Where(r => r.Status == "Approved").GroupBy(r => r.Type)
            .Select(g => new { type = g.Key, days = g.Sum(r => r.Days) }).OrderByDescending(x => x.days).ToList();
        var leaveByStatus = LeaveController.Statuses
            .Select(s => new { status = s, count = leaveRows.Count(r => r.Status == s) }).ToList();

        // ---- Tasks ----
        var tasks = await _db.Tasks.Select(t => new { t.Status, t.DueDate, Assignee = t.Assignee != null ? t.Assignee.FullName : "Unassigned" }).ToListAsync();
        var today = DateTime.Today;
        var tasksByStatus = TasksController.Statuses.Select(s => new { status = s, count = tasks.Count(t => t.Status == s) }).ToList();
        var tasksByAssignee = tasks.GroupBy(t => t.Assignee).Select(g => new
        {
            assignee = g.Key,
            todo = g.Count(t => t.Status == "Todo"),
            inProgress = g.Count(t => t.Status == "InProgress"),
            review = g.Count(t => t.Status == "Review"),
            done = g.Count(t => t.Status == "Done"),
            overdue = g.Count(t => t.Status != "Done" && t.DueDate < today)
        }).OrderByDescending(x => x.todo + x.inProgress + x.review + x.done).Take(8).ToList();
        var overdueTasks = tasks.Count(t => t.Status != "Done" && t.DueDate < today);
        double? completionRate = tasks.Count == 0 ? null : Math.Round(tasks.Count(t => t.Status == "Done") * 100.0 / tasks.Count, 1);

        // ---- Money (only with salary.view) ----
        object? payrollTrend = null, salaryByDepartment = null;
        decimal? avgSalary = null;
        if (canMoney)
        {
            var months = Enumerable.Range(0, 6).Select(i => first.AddMonths(-5 + i)).ToList();
            var sal = await _db.Salaries.Where(s => (s.Year * 12 + s.Month) >= (months[0].Year * 12 + months[0].Month)
                                                 && (s.Year * 12 + s.Month) <= (y * 12 + m))
                .Select(s => new { s.Year, s.Month, s.NetSalary, s.PaymentStatus }).ToListAsync();
            payrollTrend = months.Select(d => new
            {
                label = d.ToString("MMM yyyy"),
                net = sal.Where(s => s.Year == d.Year && s.Month == d.Month).Sum(s => s.NetSalary),
                paid = sal.Where(s => s.Year == d.Year && s.Month == d.Month && s.PaymentStatus == "Paid").Sum(s => s.NetSalary)
            }).ToList();
            salaryByDepartment = await _db.Salaries.Where(s => s.Month == m && s.Year == y)
                .GroupBy(s => s.Employee!.Department!.Name)
                .Select(g => new { department = g.Key, net = g.Sum(s => s.NetSalary) })
                .OrderByDescending(x => x.net).ToListAsync();
            avgSalary = await _db.Employees.Where(e => e.Status == "Active").Select(e => (decimal?)e.BasicSalary).AverageAsync();
        }

        return Ok(new
        {
            month = m,
            year = y,
            kpis = new
            {
                activeEmployees,
                newJoiners,
                attendanceRate,
                leaveDaysTaken = leaveByType.Sum(x => x.days),
                pendingLeave = leaveRows.Count(r => r.Status == "Pending"),
                openTasks = tasks.Count(t => t.Status != "Done"),
                overdueTasks,
                completionRate,
                averageSalary = avgSalary
            },
            headcount,
            attendance = new { daily, present = presentTotal, absent = absentTotal, leave = leaveTotal, halfDay = halfTotal },
            leaveByType,
            leaveByStatus,
            tasksByStatus,
            tasksByAssignee,
            payrollTrend,
            salaryByDepartment
        });
    }
}
