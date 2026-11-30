using ErpApi.Data;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Services;

// Org chart helper: who reports to whom.
// A user is a MANAGER when the employee record linked to their login has people reporting to it.
// Managers automatically get extra abilities for THEIR team only (approve leave, see team attendance) –
// no role change needed.
public class TeamService
{
    private readonly AppDbContext _db;
    private Dictionary<int, int?>? _managers; // employeeId -> managerId (loaded once per request)

    public TeamService(AppDbContext db) => _db = db;

    private async Task<Dictionary<int, int?>> Managers() =>
        _managers ??= await _db.Employees.ToDictionaryAsync(e => e.Id, e => e.ManagerId);

    public Task<int?> MyEmployeeIdAsync(int userId) =>
        _db.Users.Where(u => u.Id == userId).Select(u => u.EmployeeId).FirstOrDefaultAsync();

    // Everyone below this employee in the org chart (direct AND indirect reports).
    public async Task<HashSet<int>> ReportsOfAsync(int managerEmployeeId)
    {
        var map = await Managers();
        var result = new HashSet<int>();
        var queue = new Queue<int>(new[] { managerEmployeeId });
        while (queue.Count > 0)
        {
            var current = queue.Dequeue();
            foreach (var (emp, mgr) in map)
                if (mgr == current && result.Add(emp)) queue.Enqueue(emp);
        }
        return result;
    }

    // The team of the logged-in user (empty when they manage nobody or have no employee record).
    public async Task<HashSet<int>> MyTeamAsync(int userId)
    {
        var me = await MyEmployeeIdAsync(userId);
        return me == null ? new HashSet<int>() : await ReportsOfAsync(me.Value);
    }

    public async Task<bool> IsManagerAsync(int userId) => (await MyTeamAsync(userId)).Count > 0;

    // Would "employee reports to manager" create a loop (A -> B -> A)?
    public async Task<bool> WouldCreateCycleAsync(int employeeId, int newManagerId)
    {
        if (employeeId == newManagerId) return true;
        var map = await Managers();
        var seen = new HashSet<int>();
        int? current = newManagerId;
        while (current != null && seen.Add(current.Value))
        {
            if (current == employeeId) return true;
            current = map.TryGetValue(current.Value, out var next) ? next : null;
        }
        return false;
    }

    // Login(s) of the DIRECT manager of an employee – told about that employee's leave requests.
    // (Higher managers can still approve, they just aren't notified, to avoid flooding them.)
    public async Task<List<int>> DirectManagerUserIdsAsync(int employeeId)
    {
        var map = await Managers();
        var manager = map.TryGetValue(employeeId, out var m) ? m : null;
        if (manager == null) return new List<int>();
        return await _db.Users.Where(u => u.IsActive && u.EmployeeId == manager).Select(u => u.Id).ToListAsync();
    }
}
