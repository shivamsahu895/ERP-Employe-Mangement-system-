using System.Security.Claims;
using ErpApi.Data;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Authorization;

// Answers "does this user have this right?".
//   Effective rights = rights of the user's ROLE  +  extra rights given to the USER.
//   Admin role = every right. Disabled / deleted user = no rights.
// It reads the DATABASE (not the login token), so when the admin changes a role, someone's rights,
// disables them or changes their role, it takes effect on their very next request.
public class PermissionService
{
    private readonly AppDbContext _db;
    private readonly Dictionary<int, HashSet<string>> _cache = new(); // one lookup per user per request

    public PermissionService(AppDbContext db) => _db = db;

    public async Task<HashSet<string>> GetForUserAsync(int userId)
    {
        if (_cache.TryGetValue(userId, out var cached)) return cached;

        var user = await _db.Users.AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new { u.Role, u.IsActive, Extra = u.Permissions.Select(p => p.Permission).ToList() })
            .FirstOrDefaultAsync();

        HashSet<string> result;
        if (user == null || !user.IsActive) result = new HashSet<string>();                 // no rights at all
        else if (user.Role == "Admin") result = new HashSet<string>(Permissions.AdminAll);   // everything
        else
        {
            var fromRole = await _db.RolePermissions.AsNoTracking()
                .Where(p => p.Role!.Name == user.Role)
                .Select(p => p.Permission).ToListAsync();
            result = fromRole.Concat(user.Extra).ToHashSet();
        }

        _cache[userId] = result;
        return result;
    }

    // True if the logged-in user has AT LEAST ONE of the given rights.
    public async Task<bool> HasAnyAsync(ClaimsPrincipal principal, params string[] permissions)
    {
        var mine = await GetForUserAsync(UserId(principal));
        return permissions.Any(mine.Contains);
    }

    // Ids of all active users who have a right (admins included) – used to send notifications.
    public async Task<List<int>> UsersWithAsync(string permission) =>
        await _db.Users
            .Where(u => u.IsActive && (u.Role == "Admin"
                        || u.Permissions.Any(p => p.Permission == permission)
                        || _db.RolePermissions.Any(rp => rp.Role!.Name == u.Role && rp.Permission == permission)))
            .Select(u => u.Id).ToListAsync();

    public static int UserId(ClaimsPrincipal principal) =>
        int.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;
}
