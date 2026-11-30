using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// Payslips.
//   GET /api/payslips/my          my own salary months ("self.payslips")
//   GET /api/payslips/{id}/pdf    PDF – my own with "self.payslips", anyone's with "salary.view"
[ApiController]
[Route("api/payslips")]
[Authorize]
public class PayslipsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly PermissionService _permissions;
    private readonly WorkCalendar _calendar;
    private readonly IConfiguration _config;

    public PayslipsController(AppDbContext db, PermissionService permissions, WorkCalendar calendar, IConfiguration config)
    {
        _db = db;
        _permissions = permissions;
        _calendar = calendar;
        _config = config;
    }

    private Task<int?> MyEmployeeId() =>
        _db.Users.Where(u => u.Id == PermissionService.UserId(User)).Select(u => u.EmployeeId).FirstOrDefaultAsync();

    [HttpGet("my")]
    [HasPermission(Permissions.SelfPayslips)]
    public async Task<ActionResult<List<PayslipDto>>> My()
    {
        var emp = await MyEmployeeId();
        if (emp == null) return BadRequest(new { message = "Your login is not linked to an employee record" });
        return await _db.Salaries.Where(s => s.EmployeeId == emp)
            .OrderByDescending(s => s.Year).ThenByDescending(s => s.Month)
            .Select(s => new PayslipDto(s.Id, s.Month, s.Year, s.BasicSalary, s.Allowances, s.Deductions, s.NetSalary, s.PaymentStatus, s.PaidOn))
            .ToListAsync();
    }

    [HttpGet("{id}/pdf")]
    public async Task<IActionResult> Pdf(int id)
    {
        var s = await _db.Salaries.Include(x => x.Employee).ThenInclude(e => e!.Department).FirstOrDefaultAsync(x => x.Id == id);
        if (s == null) return NotFound();

        var hr = await _permissions.HasAnyAsync(User, Permissions.SalaryView);
        var own = s.EmployeeId == await MyEmployeeId() && await _permissions.HasAnyAsync(User, Permissions.SelfPayslips);
        if (!hr && !own) return NotFound(); // don't even reveal that the payslip exists

        // Attendance + unpaid leave of that month for the summary box.
        var first = new DateTime(s.Year, s.Month, 1);
        var last = first.AddMonths(1).AddDays(-1);
        var marks = await _db.Attendances.Where(a => a.EmployeeId == s.EmployeeId && a.Date >= first && a.Date <= last).ToListAsync();
        var unpaid = await _db.LeaveRequests.Where(r => r.EmployeeId == s.EmployeeId && r.Status == "Approved"
            && !r.LeaveType!.IsPaid && r.StartDate <= last && r.EndDate >= first).ToListAsync();
        var holidays = await _calendar.HolidaysAsync(first, last);
        var unpaidDays = unpaid.Sum(r => r.IsHalfDay ? 0.5m
            : WorkCalendar.WorkingDays(r.StartDate < first ? first : r.StartDate, r.EndDate > last ? last : r.EndDate, holidays).Count());

        var bytes = PayslipPdf.Build(s, s.Employee!, _config["Company:Name"] ?? "ERP.hub",
            new PayslipPdf.AttendanceSummary(marks.Count(a => a.Status == "Present"), marks.Count(a => a.Status == "Absent"),
                marks.Count(a => a.Status == "Leave"), marks.Count(a => a.Status == "HalfDay"), unpaidDays));
        var name = $"payslip-{s.Employee!.FirstName}-{s.Employee.LastName}-{s.Year}-{s.Month:00}.pdf".ToLowerInvariant();
        return File(bytes, "application/pdf", name);
    }
}
