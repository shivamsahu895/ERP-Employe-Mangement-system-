using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Models;
using ErpApi.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// Clock-in / clock-out for employees themselves ("self.clock" right, login linked to an employee).
//
// Rules:
//  • One check-in per working day. Not possible on weekends, company holidays or approved leave.
//  • Late = checked in after WorkStart + LateAfterMinutes (appsettings "Attendance").
//  • At check-out the hours are calculated; fewer than HalfDayHours -> the day counts as HalfDay.
//  • If HR already marked the day, HR's decision wins and clocking is blocked.
// Times use the server's local clock (one office / one time zone).
[ApiController]
[Route("api/attendance/me")]
[HasPermission(Permissions.SelfClock)]
public class SelfAttendanceController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly WorkCalendar _calendar;
    private readonly TimeSpan _workStart;
    private readonly int _lateAfter;
    private readonly double _halfDayHours;

    public SelfAttendanceController(AppDbContext db, WorkCalendar calendar, IConfiguration config)
    {
        _db = db;
        _calendar = calendar;
        _workStart = TimeSpan.TryParse(config["Attendance:WorkStart"], out var ws) ? ws : new TimeSpan(9, 30, 0);
        _lateAfter = config.GetValue<int?>("Attendance:LateAfterMinutes") ?? 15;
        _halfDayHours = config.GetValue<double?>("Attendance:HalfDayHours") ?? 4;
    }

    private Task<int?> MyEmployeeId() =>
        _db.Users.Where(u => u.Id == PermissionService.UserId(User)).Select(u => u.EmployeeId).FirstOrDefaultAsync();

    private static double? Hours(Attendance a) =>
        a.CheckIn != null && a.CheckOut != null ? Math.Round((a.CheckOut.Value - a.CheckIn.Value).TotalHours, 2) : null;

    // Why can't I clock in today? (null = I can)
    private async Task<(string? Reason, string? Holiday, bool OnLeave)> Blocker(int employeeId, DateTime day)
    {
        if (WorkCalendar.IsWeekend(day)) return ("Today is a weekend – no clock-in needed", null, false);
        var holiday = await _calendar.HolidayNameAsync(day);
        if (holiday != null) return ($"Today is a holiday ({holiday})", holiday, false);
        var onLeave = await _db.LeaveRequests.AnyAsync(r => r.EmployeeId == employeeId && r.Status == "Approved"
            && !r.IsHalfDay && r.StartDate <= day && r.EndDate >= day);
        return onLeave ? ("You are on approved leave today", null, true) : (null, null, false);
    }

    // GET /api/attendance/me/today
    [HttpGet("today")]
    public async Task<TodayAttendanceDto> Today()
    {
        var today = DateTime.Today;
        var emp = await MyEmployeeId();
        var ws = _workStart.ToString(@"hh\:mm");
        if (emp == null) return new TodayAttendanceDto(false, today, false, null, false, null, null, null, false, null, ws);

        var (reason, holiday, onLeave) = await Blocker(emp.Value, today);
        var a = await _db.Attendances.FirstOrDefaultAsync(x => x.EmployeeId == emp && x.Date == today);
        return new TodayAttendanceDto(true, today, reason == null, holiday, onLeave,
            a?.CheckIn, a?.CheckOut, a?.Status, a?.IsLate ?? false, a == null ? null : Hours(a), ws);
    }

    // POST /api/attendance/me/check-in
    [HttpPost("check-in")]
    public async Task<IActionResult> CheckIn()
    {
        var emp = await MyEmployeeId();
        if (emp == null) return BadRequest(new { message = "Your login is not linked to an employee record" });
        var now = DateTime.Now;
        var today = now.Date;

        var (reason, _, _) = await Blocker(emp.Value, today);
        if (reason != null) return BadRequest(new { message = reason });

        var existing = await _db.Attendances.FirstOrDefaultAsync(a => a.EmployeeId == emp && a.Date == today);
        if (existing?.CheckIn != null) return BadRequest(new { message = $"You already checked in at {existing.CheckIn:hh\\:mm}" });
        if (existing != null && existing.Source == "HR")
            return BadRequest(new { message = $"HR already marked you as {existing.Status} today" });

        var late = now.TimeOfDay > _workStart.Add(TimeSpan.FromMinutes(_lateAfter));
        var record = existing ?? new Attendance { EmployeeId = emp.Value, Date = today };
        record.Status = "Present";
        record.CheckIn = new TimeSpan(now.Hour, now.Minute, now.Second);
        record.IsLate = late;
        record.Source = "Self";
        if (existing == null) _db.Attendances.Add(record);
        await _db.SaveChangesAsync();
        return Ok(new { checkIn = record.CheckIn, isLate = late });
    }

    // POST /api/attendance/me/check-out
    [HttpPost("check-out")]
    public async Task<IActionResult> CheckOut()
    {
        var emp = await MyEmployeeId();
        if (emp == null) return BadRequest(new { message = "Your login is not linked to an employee record" });
        var now = DateTime.Now;
        var a = await _db.Attendances.FirstOrDefaultAsync(x => x.EmployeeId == emp && x.Date == now.Date);
        if (a?.CheckIn == null) return BadRequest(new { message = "Please check in first" });
        if (a.CheckOut != null) return BadRequest(new { message = $"You already checked out at {a.CheckOut:hh\\:mm}" });
        if (a.Source == "HR") return BadRequest(new { message = $"HR already marked you as {a.Status} today" });

        a.CheckOut = new TimeSpan(now.Hour, now.Minute, now.Second);
        var hours = Hours(a) ?? 0;
        a.Status = hours < _halfDayHours ? "HalfDay" : "Present";
        await _db.SaveChangesAsync();
        return Ok(new { checkOut = a.CheckOut, hours, status = a.Status });
    }

    // GET /api/attendance/me?month=10&year=2026 -> my month
    [HttpGet]
    public async Task<ActionResult<MyAttendanceDto>> Month(int? month, int? year)
    {
        var emp = await MyEmployeeId();
        if (emp == null) return BadRequest(new { message = "Your login is not linked to an employee record" });
        var m = month ?? DateTime.Today.Month;
        var y = year ?? DateTime.Today.Year;
        var rows = await _db.Attendances.Where(a => a.EmployeeId == emp && a.Date.Month == m && a.Date.Year == y)
            .OrderBy(a => a.Date).ToListAsync();
        var days = rows.Select(a => new MyAttendanceDay(a.Date, a.Status, a.CheckIn, a.CheckOut, Hours(a), a.IsLate, a.Source)).ToList();
        return new MyAttendanceDto(m, y, days,
            rows.Count(a => a.Status == "Present"), rows.Count(a => a.Status == "Absent"),
            rows.Count(a => a.Status == "Leave"), rows.Count(a => a.Status == "HalfDay"),
            rows.Count(a => a.IsLate), Math.Round(days.Sum(d => d.Hours ?? 0), 2));
    }
}
