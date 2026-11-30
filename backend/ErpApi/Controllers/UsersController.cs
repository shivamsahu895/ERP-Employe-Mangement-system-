using System.Security.Claims;
using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Hubs;
using ErpApi.Models;
using ErpApi.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// Admin panel: manage who can log in and WHAT each user may see and do.
// Only users with the "admin.panel" right (= the Admin role) may call these.
//   A user's rights = rights of their ROLE (Admin Panel → Roles) + EXTRA rights given here.
[ApiController]
[Route("api/[controller]")]
[HasPermission(Permissions.AdminPanel)]
public class UsersController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AuditService _audit;
    private readonly IHubContext<ChatHub> _hub;

    public UsersController(AppDbContext db, IHubContext<ChatHub> hub, AuditService audit)
    {
        _audit = audit;
        _db = db;
        _hub = hub;
    }

    private int MyId => int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

    // Tell that user's open browser tabs to reload their rights (menu updates instantly).
    private Task PushRightsChanged(int userId) =>
        _hub.Clients.User(userId.ToString()).SendAsync("PermissionsChanged");

    private Task<bool> RoleExists(string role) => _db.Roles.AnyAsync(r => r.Name == role);

    private async Task<string?> CheckEmployeeLink(int? employeeId, int? userId)
    {
        if (employeeId == null) return null;
        if (!await _db.Employees.AnyAsync(e => e.Id == employeeId)) return "That employee does not exist";
        if (await _db.Users.AnyAsync(u => u.EmployeeId == employeeId && u.Id != userId))
            return "That employee is already linked to another login";
        return null;
    }

    // GET /api/users
    [HttpGet]
    public async Task<List<UserDto>> GetAll()
    {
        var rolePerms = await _db.RolePermissions.Select(p => new { p.Role!.Name, p.Permission }).ToListAsync();
        var users = await _db.Users.OrderBy(u => u.FullName)
            .Select(u => new
            {
                u.Id, u.Username, u.FullName, u.Role, u.IsActive, u.CreatedAt, u.EmployeeId,
                EmployeeName = u.Employee != null ? u.Employee.FirstName + " " + u.Employee.LastName : null,
                Extra = u.Permissions.Select(p => p.Permission).ToList()
            }).ToListAsync();

        return users.Select(u =>
        {
            var fromRole = rolePerms.Where(p => p.Name == u.Role).Select(p => p.Permission).ToHashSet();
            var extra = u.Extra.Where(p => !fromRole.Contains(p)).ToList();
            var total = u.Role == "Admin" ? Permissions.AdminAll.Count : fromRole.Count + extra.Count;
            return new UserDto(u.Id, u.Username, u.FullName, u.Role, u.IsActive, u.CreatedAt, total,
                u.Role == "Admin" ? 0 : extra.Count, u.EmployeeId, u.EmployeeName);
        }).ToList();
    }

    // GET /api/users/stats -> numbers for the admin panel cards
    [HttpGet("stats")]
    public async Task<IActionResult> Stats() => Ok(new
    {
        totalUsers = await _db.Users.CountAsync(),
        activeUsers = await _db.Users.CountAsync(u => u.IsActive),
        admins = await _db.Users.CountAsync(u => u.Role == "Admin"),
        roles = await _db.Roles.CountAsync(),
        onlineNow = ChatHub.OnlineCount,
        chatMessages = await _db.ChatMessages.CountAsync()
    });

    // POST /api/users  -> the new user gets the rights of their role
    [HttpPost]
    public async Task<IActionResult> Create(CreateUserRequest req)
    {
        if (!await RoleExists(req.Role)) return BadRequest(new { message = "Please choose an existing role" });
        if (await _db.Users.AnyAsync(u => u.Username == req.Username.Trim()))
            return Conflict(new { message = "This username is already taken" });
        if (await CheckEmployeeLink(req.EmployeeId, null) is { } linkError) return BadRequest(new { message = linkError });

        var user = new User
        {
            Username = req.Username.Trim(),
            FullName = req.FullName.Trim(),
            Role = req.Role,
            EmployeeId = req.EmployeeId,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.Password)
        };
        _db.Users.Add(user);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Create", "User", user.Id, $"{user.FullName} (@{user.Username}), role {user.Role}");
        return Ok(new { id = user.Id });
    }

    // PUT /api/users/5
    [HttpPut("{id}")]
    public async Task<IActionResult> Update(int id, UpdateUserRequest req)
    {
        if (!await RoleExists(req.Role)) return BadRequest(new { message = "Please choose an existing role" });
        var user = await _db.Users.FindAsync(id);
        if (user == null) return NotFound();

        // Protect against locking yourself out.
        if (id == MyId && (!req.IsActive || req.Role != "Admin"))
            return BadRequest(new { message = "You cannot disable your own account or remove your own Admin role" });
        if (await CheckEmployeeLink(req.EmployeeId, id) is { } linkError) return BadRequest(new { message = linkError });

        user.FullName = req.FullName.Trim();
        user.Role = req.Role;
        user.IsActive = req.IsActive;
        user.EmployeeId = req.EmployeeId;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Update", "User", id, $"{user.FullName}: role {user.Role}, {(user.IsActive ? "active" : "disabled")}, employee link {(user.EmployeeId?.ToString() ?? "none")}");
        await PushRightsChanged(id); // role / active status changes what they can do
        return NoContent();
    }

    // POST /api/users/5/reset-password
    [HttpPost("{id}/reset-password")]
    public async Task<IActionResult> ResetPassword(int id, ResetPasswordRequest req)
    {
        var user = await _db.Users.FindAsync(id);
        if (user == null) return NotFound();
        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.NewPassword);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("ResetPassword", "User", id, $"Password reset for {user.FullName}");
        return NoContent();
    }

    // DELETE /api/users/5
    // Notifications, chat messages and rights are deleted automatically (cascade).
    // Tasks are kept: tasks they created move to the admin deleting them, tasks assigned to them become unassigned.
    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(int id)
    {
        if (id == MyId) return BadRequest(new { message = "You cannot delete your own account" });
        var user = await _db.Users.FindAsync(id);
        if (user == null) return NotFound();

        foreach (var t in await _db.Tasks.Where(t => t.CreatedById == id || t.AssigneeId == id).ToListAsync())
        {
            if (t.CreatedById == id) t.CreatedById = MyId;
            if (t.AssigneeId == id) t.AssigneeId = null;
        }
        _db.TaskComments.RemoveRange(_db.TaskComments.Where(c => c.UserId == id));
        _db.Users.Remove(user);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Delete", "User", id, $"{user.FullName} (@{user.Username})");
        await PushRightsChanged(id);
        return NoContent();
    }

    // ===================== RIGHTS (menu / screen permissions) =====================

    // GET /api/users/permission-catalog -> every screen with its possible actions + presets
    [HttpGet("permission-catalog")]
    public IActionResult Catalog() => Ok(new
    {
        modules = Permissions.Modules,
        templates = Permissions.RoleTemplates
    });

    // GET /api/users/5/permissions -> rights from the role + extra rights of this user
    [HttpGet("{id}/permissions")]
    public async Task<ActionResult<UserPermissionsDto>> GetPermissions(int id)
    {
        var user = await _db.Users.Include(u => u.Permissions).FirstOrDefaultAsync(u => u.Id == id);
        if (user == null) return NotFound();

        var isAdmin = user.Role == "Admin";
        var fromRole = isAdmin
            ? Permissions.Assignable.ToList()
            : await _db.RolePermissions.Where(p => p.Role!.Name == user.Role).Select(p => p.Permission).ToListAsync();
        var extra = isAdmin ? new List<string>() : user.Permissions.Select(p => p.Permission).Where(p => !fromRole.Contains(p)).ToList();
        return new UserPermissionsDto(user.Id, user.FullName, user.Role, isAdmin, fromRole.OrderBy(p => p).ToList(), extra.OrderBy(p => p).ToList());
    }

    // PUT /api/users/5/permissions  { "permissions": ["reports.view", ...] }
    // Sets the EXTRA rights of this user (rights already in their role are ignored).
    [HttpPut("{id}/permissions")]
    public async Task<IActionResult> SetPermissions(int id, UpdatePermissionsRequest req)
    {
        var user = await _db.Users.Include(u => u.Permissions).FirstOrDefaultAsync(u => u.Id == id);
        if (user == null) return NotFound();
        if (user.Role == "Admin")
            return BadRequest(new { message = "Admins always have full access. Change the role first to limit this user." });

        var unknown = req.Permissions.Where(p => !Permissions.Assignable.Contains(p)).ToList();
        if (unknown.Any())
            return BadRequest(new { message = "Unknown rights: " + string.Join(", ", unknown) });

        var fromRole = (await _db.RolePermissions.Where(p => p.Role!.Name == user.Role).Select(p => p.Permission).ToListAsync()).ToHashSet();
        var wanted = req.Permissions.ToHashSet();

        // Rule: any action on a screen also needs that screen's "view" right.
        foreach (var p in wanted.ToList())
        {
            var view = p.Split('.')[0] + ".view";
            if (Permissions.Assignable.Contains(view)) wanted.Add(view);
        }
        wanted.ExceptWith(fromRole); // only store what the role does not already give

        _db.UserPermissions.RemoveRange(user.Permissions.Where(p => !wanted.Contains(p.Permission)));
        var existing = user.Permissions.Select(p => p.Permission).ToHashSet();
        foreach (var p in wanted.Where(p => !existing.Contains(p)))
            _db.UserPermissions.Add(new UserPermission { UserId = id, Permission = p });

        await _db.SaveChangesAsync();
        await _audit.LogAsync("Rights", "User", id, $"{user.FullName}: extra rights = {(wanted.Count == 0 ? "none" : string.Join(", ", wanted.OrderBy(p => p)))}");
        await PushRightsChanged(id);
        return NoContent();
    }
}
