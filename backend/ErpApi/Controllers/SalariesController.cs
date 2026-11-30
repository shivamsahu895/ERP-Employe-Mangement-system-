using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Models;
using ErpApi.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

[ApiController]
[Route("api/[controller]")]
public class SalariesController : ControllerBase
{
    private const int WorkingDaysInMonth = 30; // simple rule used for deductions

    private readonly AppDbContext _db;
    private readonly NotificationService _notify;
    private readonly WorkCalendar _calendar;
    private readonly AuditService _audit;

    public SalariesController(AppDbContext db, NotificationService notify, WorkCalendar calendar, AuditService audit)
    {
        _db = db;
        _notify = notify;
        _calendar = calendar;
        _audit = audit;
    }

    // GET /api/salaries?month=10&year=2026
    [HttpGet]
    [HasPermission(Permissions.SalaryView)]
    public async Task<ActionResult<IEnumerable<SalaryDto>>> Get(int month, int year) =>
        await _db.Salaries.Where(s => s.Month == month && s.Year == year)
            .OrderBy(s => s.Employee!.FirstName)
            .Select(s => new SalaryDto
            {
                Id = s.Id,
                EmployeeId = s.EmployeeId,
                EmployeeName = s.Employee!.FirstName + " " + s.Employee.LastName,
                Month = s.Month,
                Year = s.Year,
                BasicSalary = s.BasicSalary,
                Allowances = s.Allowances,
                Deductions = s.Deductions,
                NetSalary = s.NetSalary,
                PaymentStatus = s.PaymentStatus,
                PaidOn = s.PaidOn
            }).ToListAsync();

    // POST /api/salaries/generate  { "month": 10, "year": 2026 }
    // Creates a salary row for each active employee who does not have one yet.
    // Deduction = (basic / 30) * (absent days + 0.5 * half days)
    [HttpPost("generate")]
    [HasPermission(Permissions.SalaryGenerate)]
    public async Task<IActionResult> Generate(GenerateSalaryRequest req)
    {
        if (req.Month < 1 || req.Month > 12 || req.Year < 2000)
            return BadRequest(new { message = "Invalid month or year" });

        var existing = await _db.Salaries.Where(s => s.Month == req.Month && s.Year == req.Year)
            .Select(s => s.EmployeeId).ToListAsync();
        var employees = await _db.Employees
            .Where(e => e.Status == "Active" && !existing.Contains(e.Id)).ToListAsync();

        var attendance = await _db.Attendances
            .Where(a => a.Date.Month == req.Month && a.Date.Year == req.Year).ToListAsync();

        // Approved UNPAID leave touching this month is also deducted.
        var monthStart = new DateTime(req.Year, req.Month, 1);
        var monthEnd = monthStart.AddMonths(1).AddDays(-1);
        var unpaid = await _db.LeaveRequests
            .Where(r => r.Status == "Approved" && !r.LeaveType!.IsPaid && r.StartDate <= monthEnd && r.EndDate >= monthStart)
            .ToListAsync();
        var holidays = await _calendar.HolidaysAsync(monthStart, monthEnd); // holidays are never deducted

        foreach (var emp in employees)
        {
            var mine = attendance.Where(a => a.EmployeeId == emp.Id).ToList();
            var unpaidDays = unpaid.Where(r => r.EmployeeId == emp.Id).Sum(r => r.IsHalfDay
                ? 0.5m
                : WorkCalendar.WorkingDays(r.StartDate < monthStart ? monthStart : r.StartDate, r.EndDate > monthEnd ? monthEnd : r.EndDate, holidays).Count());
            var lostDays = mine.Count(a => a.Status == "Absent") + 0.5m * mine.Count(a => a.Status == "HalfDay") + unpaidDays;
            var deduction = Math.Round(emp.BasicSalary / WorkingDaysInMonth * lostDays, 2);

            _db.Salaries.Add(new Salary
            {
                EmployeeId = emp.Id,
                Month = req.Month,
                Year = req.Year,
                BasicSalary = emp.BasicSalary,
                Allowances = 0,
                Deductions = deduction,
                NetSalary = emp.BasicSalary - deduction
            });
        }
        await _db.SaveChangesAsync();

        if (employees.Count > 0)
        {
            var monthName = new DateTime(req.Year, req.Month, 1).ToString("MMMM yyyy");
            await _notify.NotifyAllAsync("Salaries generated",
                $"{employees.Count} salary record(s) created for {monthName}", "success", "/salary", Permissions.SalaryView);
            await _audit.LogAsync("Generate", "Salary", $"{req.Year}-{req.Month:00}", $"{employees.Count} salary record(s) generated for {monthName}");
        }
        return Ok(new { created = employees.Count });
    }

    // PUT /api/salaries/5  -> edit allowances / deductions, net is recalculated
    [HttpPut("{id}")]
    [HasPermission(Permissions.SalaryEdit)]
    public async Task<IActionResult> Update(int id, SalaryDto dto)
    {
        var s = await _db.Salaries.FindAsync(id);
        if (s == null) return NotFound();
        if (s.PaymentStatus == "Paid") return BadRequest(new { message = "Paid salary cannot be edited" });

        var before = $"allowances {AuditService.Money(s.Allowances)}, deductions {AuditService.Money(s.Deductions)}";
        s.Allowances = dto.Allowances;
        s.Deductions = dto.Deductions;
        s.NetSalary = s.BasicSalary + s.Allowances - s.Deductions;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Update", "Salary", s.Id, $"{s.Year}-{s.Month:00}: {before} → allowances {AuditService.Money(s.Allowances)}, deductions {AuditService.Money(s.Deductions)}");
        return NoContent();
    }

    // POST /api/salaries/5/pay
    [HttpPost("{id}/pay")]
    [HasPermission(Permissions.SalaryPay)]
    public async Task<IActionResult> Pay(int id)
    {
        var s = await _db.Salaries.Include(x => x.Employee).FirstOrDefaultAsync(x => x.Id == id);
        if (s == null) return NotFound();
        s.PaymentStatus = "Paid";
        s.PaidOn = DateTime.UtcNow;
        await _db.SaveChangesAsync();
        await _notify.NotifyAllAsync("Salary paid",
            $"{s.Employee!.FirstName} {s.Employee.LastName} was paid {s.NetSalary:N2}", "success", "/salary", Permissions.SalaryView);

        // Tell the employee their payslip is ready (self-service /payslips).
        var month = new DateTime(s.Year, s.Month, 1).ToString("MMMM yyyy");
        var owners = await _db.Users.Where(u => u.EmployeeId == s.EmployeeId && u.IsActive).Select(u => u.Id).ToListAsync();
        await _notify.NotifyUsersAsync(owners, "💰 Your payslip is ready", $"Salary for {month} has been paid – download your payslip", "success", "/payslips");
        await _audit.LogAsync("Pay", "Salary", s.Id, $"{s.Employee.FirstName} {s.Employee.LastName} paid ₹{AuditService.Money(s.NetSalary)} for {month}");
        return NoContent();
    }
}
