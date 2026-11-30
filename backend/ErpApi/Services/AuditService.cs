using System.Security.Claims;
using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.Models;

namespace ErpApi.Services;

// Writes the audit log ("who did what, when").
// Called EXPLICITLY from controllers after a successful change, e.g.
//     await _audit.LogAsync("Update", "Employee", emp.Id, "Salary 50,000 → 55,000");
// The user, their name and IP address are taken from the current request automatically.
public class AuditService
{
    private readonly AppDbContext _db;
    private readonly IHttpContextAccessor _http;

    public AuditService(AppDbContext db, IHttpContextAccessor http)
    {
        _db = db;
        _http = http;
    }

    public async Task LogAsync(string action, string entity, object? entityId, string summary,
        int? userId = null, string? userName = null)
    {
        var ctx = _http.HttpContext;
        var principal = ctx?.User;
        var id = userId ?? (principal?.Identity?.IsAuthenticated == true ? PermissionService.UserId(principal) : (int?)null);
        var name = userName
                   ?? principal?.FindFirstValue("fullName")
                   ?? principal?.Identity?.Name
                   ?? "System";

        _db.AuditLogs.Add(new AuditLog
        {
            UserId = id,
            UserName = name,
            Action = action,
            Entity = entity,
            EntityId = entityId?.ToString(),
            Summary = summary.Length > 1000 ? summary[..1000] : summary,
            IpAddress = ctx?.Connection.RemoteIpAddress?.ToString(),
        });
        await _db.SaveChangesAsync();
    }

    // "50000" -> "50,000" for readable summaries
    public static string Money(decimal value) => value.ToString("N0", new System.Globalization.CultureInfo("en-IN"));
}
