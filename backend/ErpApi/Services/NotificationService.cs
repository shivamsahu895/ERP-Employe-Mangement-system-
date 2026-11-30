using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Hubs;
using ErpApi.Models;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Services;

// Saves notifications in the database AND pushes them live to the browsers through SignalR.
//
// Three ways to choose who receives a notification:
//   NotifyAllAsync(...)                       -> every active user
//   NotifyAllAsync(..., requiredPermission)   -> only users who have that right (admins included)
//   NotifyUsersAsync(userIds, ...)            -> exactly these users (e.g. the task assignee)
public class NotificationService
{
    private readonly AppDbContext _db;
    private readonly IHubContext<ChatHub> _hub; // lets normal code (not the hub itself) send to browsers
    private readonly PermissionService _permissions;

    public NotificationService(AppDbContext db, IHubContext<ChatHub> hub, PermissionService permissions)
    {
        _db = db;
        _hub = hub;
        _permissions = permissions;
    }

    public async Task NotifyAllAsync(string title, string message, string type = "info", string? link = null,
        string? requiredPermission = null)
    {
        var userIds = requiredPermission == null
            ? await _db.Users.Where(u => u.IsActive).Select(u => u.Id).ToListAsync()
            : await _permissions.UsersWithAsync(requiredPermission);

        await NotifyUsersAsync(userIds, title, message, type, link);
    }

    public async Task NotifyUsersAsync(IEnumerable<int> userIds, string title, string message, string type = "info", string? link = null)
    {
        var items = userIds.Distinct().Select(id => new Notification
        {
            UserId = id,
            Title = title,
            Message = message,
            Type = type,
            Link = link
        }).ToList();
        if (items.Count == 0) return;

        _db.Notifications.AddRange(items);
        await _db.SaveChangesAsync();

        // Clients.User("5") = every open tab of the user whose NameIdentifier claim is 5.
        foreach (var n in items)
            await _hub.Clients.User(n.UserId.ToString()).SendAsync("ReceiveNotification", ToDto(n));
    }

    public static NotificationDto ToDto(Notification n) =>
        new(n.Id, n.Title, n.Message, n.Type, n.Link, n.IsRead, n.CreatedAt);
}
