using ErpApi.Data;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Services;

// A BACKGROUND job: runs inside the API all the time (not on a request).
// Every 15 minutes it looks for unfinished tasks that are due today/tomorrow or already overdue,
// and sends ONE reminder notification to the assignee (TaskItem.ReminderSent stops repeats).
public class TaskReminderService : BackgroundService
{
    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<TaskReminderService> _log;

    public TaskReminderService(IServiceScopeFactory scopes, ILogger<TaskReminderService> log)
    {
        _scopes = scopes;
        _log = log;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await Task.Delay(TimeSpan.FromSeconds(20), stoppingToken); // let the app finish starting
        while (!stoppingToken.IsCancellationRequested)
        {
            try { await SendReminders(); }
            catch (Exception ex) { _log.LogError(ex, "Task reminder run failed"); }
            await Task.Delay(TimeSpan.FromMinutes(15), stoppingToken);
        }
    }

    private async Task SendReminders()
    {
        // Background services are singletons; database classes are "scoped",
        // so we create a scope to get a fresh DbContext for each run.
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var notify = scope.ServiceProvider.GetRequiredService<NotificationService>();

        var tomorrow = DateTime.Today.AddDays(1);
        var due = await db.Tasks
            .Where(t => !t.ReminderSent && t.Status != "Done" && t.AssigneeId != null && t.DueDate != null && t.DueDate <= tomorrow)
            .ToListAsync();

        foreach (var t in due)
        {
            var overdue = t.DueDate!.Value.Date < DateTime.Today;
            var when = overdue ? $"was due {t.DueDate:dd MMM}" : t.DueDate.Value.Date == DateTime.Today ? "is due today" : "is due tomorrow";
            await notify.NotifyUsersAsync(new[] { t.AssigneeId!.Value },
                overdue ? "⏰ Task overdue" : "⏰ Task due soon", $"\"{t.Title}\" {when}", overdue ? "warning" : "task", $"/tasks?open={t.Id}");
            t.ReminderSent = true;
        }
        if (due.Count > 0) await db.SaveChangesAsync();
    }
}
