using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Models;
using ErpApi.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// The attendance REGISTER (HR / managers). Employees clock in themselves in SelfAttendanceController.
[ApiController]
[Route("api/[controller]")]
public class AttendanceController : ControllerBase
{
    private static readonly string[] ValidStatuses = { "Present", "Absent", "Leave", "HalfDay" };

    private readonly AppDbContext _db;
    private readonly PermissionService _permissions;
    private readonly TeamService _team;
    private readonly WorkCalendar _calendar;
    private readonly AuditService _audit;

    public AttendanceController(AppDbContext db, PermissionService permissions, TeamService team, WorkCalendar calendar, AuditService audit)
    {
        _db = db;
        _permissions = permissions;
        _team = team;
        _calendar = calendar;
        _audit = audit;
    }

    // GET /api/attendance?date=2026-10-05
    // "attendance.view" -> every active employee; a manager without it -> only their team.
    // Status is "Not Marked" if nothing saved yet; "Holiday" on company holidays.
    [HttpGet]
    [Authorize]
    public async Task<ActionResult<IEnumerable<AttendanceDto>>> GetByDate(DateTime date)
    {
        var day = date.Date;
        var q = _db.Employees.Where(e => e.Status == "Active");
        if (!await _permissions.HasAnyAsync(User, Permissions.AttendanceView))
        {
            var team = await _team.MyTeamAsync(PermissionService.UserId(User));
            if (team.Count == 0) return Forbid();
            q = q.Where(e => team.Contains(e.Id));
        }
        var employees = await q.OrderBy(e => e.FirstName).ToListAsync();
        var records = await _db.Attendances.Where(a => a.Date == day).ToListAsync();
        var holiday = await _calendar.HolidayNameAsync(day);

        return employees.Select(e =>
        {
            var r = records.FirstOrDefault(x => x.EmployeeId == e.Id);
            return new AttendanceDto
            {
                Id = r?.Id ?? 0,
                EmployeeId = e.Id,
                EmployeeName = e.FirstName + " " + e.LastName,
                Date = day,
                Status = r?.Status ?? (holiday != null ? "Holiday" : "Not Marked"),
                CheckIn = r?.CheckIn,
                CheckOut = r?.CheckOut,
                IsLate = r?.IsLate ?? false,
                Source = r?.Source,
                HolidayName = holiday,
            };
        }).ToList();
    }

    // POST /api/attendance  -> creates the record, or updates it if one already exists for that day.
    // HR's decision wins over a self clock-in (Source becomes "HR"); clock times are kept unless HR sends new ones.
    [HttpPost]
    [HasPermission(Permissions.AttendanceMark)]
    public async Task<IActionResult> Mark(AttendanceDto dto)
    {
        if (!ValidStatuses.Contains(dto.Status))
            return BadRequest(new { message = "Status must be Present, Absent, Leave or HalfDay" });
        var emp = await _db.Employees.FindAsync(dto.EmployeeId);
        if (emp == null) return BadRequest(new { message = "Employee does not exist" });

        var day = dto.Date.Date;
        var rec = await _db.Attendances.FirstOrDefaultAsync(a => a.EmployeeId == dto.EmployeeId && a.Date == day);
        var before = rec?.Status ?? "Not Marked";
        if (rec == null)
        {
            rec = new Attendance { EmployeeId = dto.EmployeeId, Date = day };
            _db.Attendances.Add(rec);
        }
        rec.Status = dto.Status;
        rec.CheckIn = dto.CheckIn ?? rec.CheckIn;
        rec.CheckOut = dto.CheckOut ?? rec.CheckOut;
        rec.Source = "HR";
        await _db.SaveChangesAsync();
        if (before != dto.Status)
            await _audit.LogAsync("Mark", "Attendance", rec.Id, $"{emp.FirstName} {emp.LastName} {day:dd MMM yyyy}: {before} → {dto.Status}");
        return NoContent();
    }

    // GET /api/attendance/monthly?month=10&year=2026 -> counts per employee
    [HttpGet("monthly")]
    [HasPermission(Permissions.AttendanceView)]
    public async Task<IActionResult> Monthly(int month, int year)
    {
        var rows = await _db.Attendances
            .Where(a => a.Date.Month == month && a.Date.Year == year)
            .GroupBy(a => new { a.EmployeeId, a.Employee!.FirstName, a.Employee.LastName })
            .Select(g => new
            {
                employeeId = g.Key.EmployeeId,
                employeeName = g.Key.FirstName + " " + g.Key.LastName,
                present = g.Count(a => a.Status == "Present"),
                absent = g.Count(a => a.Status == "Absent"),
                leave = g.Count(a => a.Status == "Leave"),
                halfDay = g.Count(a => a.Status == "HalfDay"),
                late = g.Count(a => a.IsLate)
            }).ToListAsync();
        return Ok(rows);
    }
}
