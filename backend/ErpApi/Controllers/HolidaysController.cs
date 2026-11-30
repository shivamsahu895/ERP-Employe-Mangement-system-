using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Models;
using ErpApi.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// Company holiday calendar. Everyone logged in can see it; "leave.manage" (HR) maintains it.
// Holidays are skipped by WorkCalendar when counting leave days and salary deductions.
[ApiController]
[Route("api/holidays")]
public class HolidaysController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AuditService _audit;
    private readonly NotificationService _notify;

    public HolidaysController(AppDbContext db, AuditService audit, NotificationService notify)
    {
        _db = db;
        _audit = audit;
        _notify = notify;
    }

    // GET /api/holidays?year=2026   (or ?upcoming=3 for the next 3 from today)
    [HttpGet]
    [Authorize]
    public async Task<List<HolidayDto>> Get(int? year, int? upcoming)
    {
        var q = _db.Holidays.AsQueryable();
        if (upcoming.HasValue) q = q.Where(h => h.Date >= DateTime.Today).OrderBy(h => h.Date).Take(Math.Clamp(upcoming.Value, 1, 20));
        else q = q.Where(h => h.Date.Year == (year ?? DateTime.Today.Year)).OrderBy(h => h.Date);
        return await q.Select(h => new HolidayDto(h.Id, h.Date, h.Name, h.IsOptional)).ToListAsync();
    }

    [HttpPost]
    [HasPermission(Permissions.LeaveManage)]
    public async Task<IActionResult> Create(SaveHolidayRequest req)
    {
        var date = req.Date.Date;
        if (await _db.Holidays.AnyAsync(h => h.Date == date)) return Conflict(new { message = "There is already a holiday on this date" });
        var h = new Holiday { Date = date, Name = req.Name.Trim(), IsOptional = req.IsOptional };
        _db.Holidays.Add(h);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Create", "Holiday", h.Id, $"{h.Name} on {h.Date:dd MMM yyyy}{(h.IsOptional ? " (optional)" : "")}");
        if (date >= DateTime.Today)
            await _notify.NotifyAllAsync("🎉 New holiday", $"{h.Name} – {h.Date:dddd, dd MMM yyyy}{(h.IsOptional ? " (optional)" : "")}", "info", "/leave?tab=holidays");
        return Ok(new { id = h.Id });
    }

    [HttpPut("{id}")]
    [HasPermission(Permissions.LeaveManage)]
    public async Task<IActionResult> Update(int id, SaveHolidayRequest req)
    {
        var h = await _db.Holidays.FindAsync(id);
        if (h == null) return NotFound();
        var date = req.Date.Date;
        if (await _db.Holidays.AnyAsync(x => x.Date == date && x.Id != id)) return Conflict(new { message = "There is already a holiday on this date" });
        var before = $"{h.Name} {h.Date:dd MMM}";
        h.Date = date;
        h.Name = req.Name.Trim();
        h.IsOptional = req.IsOptional;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Update", "Holiday", h.Id, $"{before} → {h.Name} {h.Date:dd MMM yyyy}");
        return NoContent();
    }

    [HttpDelete("{id}")]
    [HasPermission(Permissions.LeaveManage)]
    public async Task<IActionResult> Delete(int id)
    {
        var h = await _db.Holidays.FindAsync(id);
        if (h == null) return NotFound();
        _db.Holidays.Remove(h);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Delete", "Holiday", id, $"{h.Name} on {h.Date:dd MMM yyyy}");
        return NoContent();
    }
}
