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

// Role management (Admin Panel → Roles). A role is a named set of rights.
//  • "Admin" is a system role: always every right, cannot be renamed, limited or deleted.
//  • Other roles can be created, renamed, given rights and deleted (when nobody uses them).
//  • Changing a role's rights updates every user in that role immediately.
[ApiController]
[Route("api/roles")]
[HasPermission(Permissions.AdminPanel)]
public class RolesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AuditService _audit;
    private readonly IHubContext<ChatHub> _hub;

    public RolesController(AppDbContext db, IHubContext<ChatHub> hub, AuditService audit)
    {
        _audit = audit;
        _db = db;
        _hub = hub;
    }

    // Tell every open browser of the role's users to reload their rights.
    private async Task PushToRole(string roleName)
    {
        var ids = await _db.Users.Where(u => u.Role == roleName).Select(u => u.Id.ToString()).ToListAsync();
        if (ids.Count > 0) await _hub.Clients.Users(ids).SendAsync("PermissionsChanged");
    }

    // Rights must exist; any action on a screen also gets that screen's "view" right.
    private static (HashSet<string>? rights, string? error) Clean(IEnumerable<string> requested)
    {
        var unknown = requested.Where(p => !Permissions.Assignable.Contains(p)).ToList();
        if (unknown.Any()) return (null, "Unknown rights: " + string.Join(", ", unknown));
        var set = requested.ToHashSet();
        foreach (var p in set.ToList())
        {
            var view = p.Split('.')[0] + ".view";
            if (Permissions.Assignable.Contains(view)) set.Add(view);
        }
        return (set, null);
    }

    // GET /api/roles
    [HttpGet]
    public async Task<List<RoleDto>> GetAll()
    {
        var roles = await _db.Roles.Include(r => r.Permissions).OrderByDescending(r => r.IsSystem).ThenBy(r => r.Name).ToListAsync();
        var counts = await _db.Users.GroupBy(u => u.Role).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count);
        return roles.Select(r => new RoleDto(r.Id, r.Name, r.Description, r.IsSystem, counts.GetValueOrDefault(r.Name),
            r.Name == "Admin" ? Permissions.Assignable.OrderBy(p => p).ToList() : r.Permissions.Select(p => p.Permission).OrderBy(p => p).ToList())).ToList();
    }

    // POST /api/roles
    [HttpPost]
    public async Task<IActionResult> Create(SaveRoleRequest req)
    {
        var name = req.Name.Trim();
        if (await _db.Roles.AnyAsync(r => r.Name == name)) return Conflict(new { message = "A role with this name already exists" });
        var (rights, error) = Clean(req.Permissions);
        if (error != null) return BadRequest(new { message = error });

        var role = new Role { Name = name, Description = req.Description?.Trim(), Permissions = rights!.Select(p => new RolePermission { Permission = p }).ToList() };
        _db.Roles.Add(role);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Create", "Role", role.Id, $"{role.Name}: {role.Permissions.Count} rights");
        return Ok(new { id = role.Id });
    }

    // PUT /api/roles/5
    [HttpPut("{id}")]
    public async Task<IActionResult> Update(int id, SaveRoleRequest req)
    {
        var role = await _db.Roles.Include(r => r.Permissions).FirstOrDefaultAsync(r => r.Id == id);
        if (role == null) return NotFound();
        if (role.IsSystem) return BadRequest(new { message = "The Admin role always has full access and cannot be changed" });

        var name = req.Name.Trim();
        if (await _db.Roles.AnyAsync(r => r.Name == name && r.Id != id)) return Conflict(new { message = "A role with this name already exists" });
        var (rights, error) = Clean(req.Permissions);
        if (error != null) return BadRequest(new { message = error });

        // Renaming: users store the role NAME, so move them to the new name too.
        if (role.Name != name)
        {
            var users = await _db.Users.Where(u => u.Role == role.Name).ToListAsync();
            users.ForEach(u => u.Role = name);
            role.Name = name;
        }
        role.Description = req.Description?.Trim();

        _db.RolePermissions.RemoveRange(role.Permissions.Where(p => !rights!.Contains(p.Permission)));
        var existing = role.Permissions.Select(p => p.Permission).ToHashSet();
        foreach (var p in rights!.Where(p => !existing.Contains(p)))
            _db.RolePermissions.Add(new RolePermission { RoleId = id, Permission = p });

        await _db.SaveChangesAsync();
        await _audit.LogAsync("Update", "Role", role.Id, $"{role.Name}: {rights!.Count} rights ({string.Join(", ", rights.OrderBy(p => p))})");
        await PushToRole(role.Name);
        return NoContent();
    }

    // DELETE /api/roles/5
    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(int id)
    {
        var role = await _db.Roles.FindAsync(id);
        if (role == null) return NotFound();
        if (role.IsSystem) return BadRequest(new { message = "The Admin role cannot be deleted" });
        var users = await _db.Users.CountAsync(u => u.Role == role.Name);
        if (users > 0) return BadRequest(new { message = $"{users} user(s) still have this role. Move them to another role first." });
        _db.Roles.Remove(role);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Delete", "Role", id, role.Name);
        return NoContent();
    }
}
