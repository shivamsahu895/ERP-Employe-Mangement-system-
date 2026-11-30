using ErpApi.Authorization;
using ErpApi.Data;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Services;

// BACKGROUND job: once an hour, finds documents that expire within 30 days (or already expired)
// and sends ONE reminder to the document managers and to the employee the document belongs to.
// Document.ExpiryReminderSent prevents repeats; changing the expiry date resets it.
public class DocumentExpiryService : BackgroundService
{
    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<DocumentExpiryService> _log;

    public DocumentExpiryService(IServiceScopeFactory scopes, ILogger<DocumentExpiryService> log)
    {
        _scopes = scopes;
        _log = log;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);
        while (!stoppingToken.IsCancellationRequested)
        {
            try { await Check(); }
            catch (Exception ex) { _log.LogError(ex, "Document expiry check failed"); }
            await Task.Delay(TimeSpan.FromHours(1), stoppingToken);
        }
    }

    private async Task Check()
    {
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var notify = scope.ServiceProvider.GetRequiredService<NotificationService>();
        var permissions = scope.ServiceProvider.GetRequiredService<PermissionService>();

        var limit = DateTime.Today.AddDays(30);
        var docs = await db.Documents.Include(d => d.Employee)
            .Where(d => !d.ExpiryReminderSent && d.ExpiryDate != null && d.ExpiryDate <= limit).ToListAsync();
        if (docs.Count == 0) return;

        var managers = await permissions.UsersWithAsync(Permissions.DocumentsManage);
        foreach (var d in docs)
        {
            var expired = d.ExpiryDate < DateTime.Today;
            var who = d.Employee == null ? "" : $" ({d.Employee.FirstName} {d.Employee.LastName})";
            var owners = d.EmployeeId == null ? new List<int>()
                : await db.Users.Where(u => u.EmployeeId == d.EmployeeId && u.IsActive).Select(u => u.Id).ToListAsync();
            await notify.NotifyUsersAsync(managers.Concat(owners),
                expired ? "⚠️ Document expired" : "⏳ Document expiring soon",
                $"\"{d.Title}\"{who} {(expired ? "expired on" : "expires on")} {d.ExpiryDate:dd MMM yyyy}",
                "warning", $"/documents?open={d.Id}");
            d.ExpiryReminderSent = true;
        }
        await db.SaveChangesAsync();
    }
}
