using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// Admin Panel → Audit log: read-only history of who did what.
[ApiController]
[Route("api/audit")]
[HasPermission(Permissions.AdminPanel)]
public class AuditController : ControllerBase
{
    private readonly AppDbContext _db;
    public AuditController(AppDbContext db) => _db = db;

    // GET /api/audit?search=&entity=&action=&userId=&from=&to=&page=1&pageSize=50
    [HttpGet]
    public async Task<AuditPage> Get(string? search, string? entity, string? action, int? userId,
        DateTime? from, DateTime? to, int page = 1, int pageSize = 50)
    {
        pageSize = Math.Clamp(pageSize, 10, 500);
        page = Math.Max(1, page);
        var q = _db.AuditLogs.AsQueryable();
        if (!string.IsNullOrWhiteSpace(search)) q = q.Where(a => a.Summary.Contains(search) || a.UserName.Contains(search));
        if (!string.IsNullOrEmpty(entity)) q = q.Where(a => a.Entity == entity);
        if (!string.IsNullOrEmpty(action)) q = q.Where(a => a.Action == action);
        if (userId.HasValue) q = q.Where(a => a.UserId == userId);
        // "from" / "to" are local dates from the date pickers; At is stored in UTC.
        if (from.HasValue) q = q.Where(a => a.At >= from.Value.Date.ToUniversalTime());
        if (to.HasValue) q = q.Where(a => a.At < to.Value.Date.AddDays(1).ToUniversalTime());

        var total = await q.CountAsync();
        var items = await q.OrderByDescending(a => a.Id).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(a => new AuditDto(a.Id, a.At, a.UserId, a.UserName, a.Action, a.Entity, a.EntityId, a.Summary, a.IpAddress))
            .ToListAsync();
        return new AuditPage(total, items);
    }

    // GET /api/audit/filters -> values for the drop-downs
    [HttpGet("filters")]
    public async Task<IActionResult> Filters() => Ok(new
    {
        entities = await _db.AuditLogs.Select(a => a.Entity).Distinct().OrderBy(x => x).ToListAsync(),
        actions = await _db.AuditLogs.Select(a => a.Action).Distinct().OrderBy(x => x).ToListAsync(),
    });
}
