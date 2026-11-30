using System.Security.Claims;
using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class NotificationsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly NotificationService _notify;

    public NotificationsController(AppDbContext db, NotificationService notify)
    {
        _db = db;
        _notify = notify;
    }

    // The logged-in user's Id, read from the JWT.
    private int UserId => int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

    // GET /api/notifications -> my latest 30 + unread count
    [HttpGet]
    public async Task<NotificationList> Mine()
    {
        var mine = _db.Notifications.Where(n => n.UserId == UserId);
        var items = await mine.OrderByDescending(n => n.CreatedAt).Take(30).ToListAsync();
        return new NotificationList(
            await mine.CountAsync(n => !n.IsRead),
            items.Select(NotificationService.ToDto).ToList());
    }

    // GET /api/notifications/page?unreadOnly=true&type=leave&page=1&pageSize=20 -> Notification Center
    [HttpGet("page")]
    public async Task<NotificationPage> Page(bool unreadOnly = false, string? type = null, int page = 1, int pageSize = 20)
    {
        pageSize = Math.Clamp(pageSize, 5, 100);
        page = Math.Max(1, page);
        var mine = _db.Notifications.Where(n => n.UserId == UserId);
        var q = mine;
        if (unreadOnly) q = q.Where(n => !n.IsRead);
        if (!string.IsNullOrEmpty(type)) q = q.Where(n => n.Type == type);

        var items = await q.OrderByDescending(n => n.CreatedAt).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        return new NotificationPage(await q.CountAsync(), await mine.CountAsync(n => !n.IsRead), items.Select(NotificationService.ToDto).ToList());
    }

    // DELETE /api/notifications/5
    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(int id)
    {
        var n = await _db.Notifications.FirstOrDefaultAsync(x => x.Id == id && x.UserId == UserId);
        if (n == null) return NotFound();
        _db.Notifications.Remove(n);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    // DELETE /api/notifications/read -> remove all notifications I have already read
    [HttpDelete("read")]
    public async Task<IActionResult> ClearRead()
    {
        _db.Notifications.RemoveRange(_db.Notifications.Where(n => n.UserId == UserId && n.IsRead));
        await _db.SaveChangesAsync();
        return NoContent();
    }

    // POST /api/notifications/5/read
    [HttpPost("{id}/read")]
    public async Task<IActionResult> MarkRead(int id)
    {
        var n = await _db.Notifications.FirstOrDefaultAsync(x => x.Id == id && x.UserId == UserId);
        if (n == null) return NotFound();
        n.IsRead = true;
        await _db.SaveChangesAsync();
        return NoContent();
    }

    // POST /api/notifications/read-all
    [HttpPost("read-all")]
    public async Task<IActionResult> MarkAllRead()
    {
        var unread = await _db.Notifications.Where(n => n.UserId == UserId && !n.IsRead).ToListAsync();
        unread.ForEach(n => n.IsRead = true);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    // POST /api/notifications/announce  (Admin only) -> sends a notification to everybody
    [HttpPost("announce")]
    [HasPermission(Permissions.AdminPanel)]
    public async Task<IActionResult> Announce(AnnouncementRequest req)
    {
        await _notify.NotifyAllAsync("📢 " + req.Title.Trim(), req.Message.Trim(), "announcement");
        return NoContent();
    }
}
