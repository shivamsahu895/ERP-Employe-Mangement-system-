using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

[ApiController]
[Route("api/[controller]")]
[HasPermission(Permissions.DashboardView)]
public class DashboardController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly PermissionService _permissions;

    public DashboardController(AppDbContext db, PermissionService permissions)
    {
        _db = db;
        _permissions = permissions;
    }

    // GET /api/dashboard/summary
    [HttpGet("summary")]
    public async Task<DashboardSummary> Summary()
    {
        var today = DateTime.Today;

        // Payroll money is only included for users allowed to see salaries.
        decimal? payroll = null;
        if (await _permissions.HasAnyAsync(User, Permissions.SalaryView))
            payroll = await _db.Salaries.Where(s => s.Month == today.Month && s.Year == today.Year)
                .SumAsync(s => (decimal?)s.NetSalary) ?? 0;

        // Extra widgets, each only for users with the matching right.
        var me = PermissionService.UserId(User);
        int? pendingLeave = await _permissions.HasAnyAsync(User, Permissions.LeaveApprove)
            ? await _db.LeaveRequests.CountAsync(r => r.Status == "Pending") : null;
        int? myOpen = null, myOverdue = null;
        if (await _permissions.HasAnyAsync(User, Permissions.TasksView))
        {
            myOpen = await _db.Tasks.CountAsync(t => t.AssigneeId == me && t.Status != "Done");
            myOverdue = await _db.Tasks.CountAsync(t => t.AssigneeId == me && t.Status != "Done" && t.DueDate < today);
        }
        var onLeaveToday = await _db.LeaveRequests.CountAsync(r => r.Status == "Approved" && r.StartDate <= today && r.EndDate >= today);

        return new DashboardSummary(
            TotalEmployees: await _db.Employees.CountAsync(e => e.Status == "Active"),
            TotalDepartments: await _db.Departments.CountAsync(),
            PresentToday: await _db.Attendances.CountAsync(a => a.Date == today && a.Status == "Present"),
            AbsentToday: await _db.Attendances.CountAsync(a => a.Date == today && a.Status == "Absent"),
            PayrollThisMonth: payroll,
            EmployeesByDepartment: await _db.Departments
                .Select(d => new DepartmentCount(d.Name, d.Employees.Count)).ToListAsync(),
            OnLeaveToday: onLeaveToday,
            PendingLeaveApprovals: pendingLeave,
            MyOpenTasks: myOpen,
            MyOverdueTasks: myOverdue);
    }
}
