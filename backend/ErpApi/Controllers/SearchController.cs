using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// Global search (Ctrl+K). Each group is only searched when the user has the right to open it,
// and documents/tasks use the same visibility rules as their own pages – search never leaks data.
[ApiController]
[Route("api/search")]
[Authorize]
public class SearchController : ControllerBase
{
    private const int PerGroup = 5;
    private readonly AppDbContext _db;
    private readonly PermissionService _permissions;

    public SearchController(AppDbContext db, PermissionService permissions)
    {
        _db = db;
        _permissions = permissions;
    }

    // GET /api/search?q=ravi
    [HttpGet]
    public async Task<List<SearchHit>> Search(string? q)
    {
        var text = (q ?? "").Trim();
        if (text.Length < 2) return new List<SearchHit>();
        var me = PermissionService.UserId(User);
        var rights = await _permissions.GetForUserAsync(me);
        bool Has(params string[] p) => p.Any(rights.Contains);
        var hits = new List<SearchHit>();

        if (Has(Permissions.EmployeesView))
            hits.AddRange((await _db.Employees.Include(e => e.Department)
                .Where(e => e.FirstName.Contains(text) || e.LastName.Contains(text) || e.Email.Contains(text) || e.Designation.Contains(text)
                            || (e.FirstName + " " + e.LastName).Contains(text))
                .OrderBy(e => e.FirstName).Take(PerGroup).ToListAsync())
                .Select(e => new SearchHit("Employee", $"{e.FirstName} {e.LastName}", $"{e.Designation} · {e.Department!.Name}", $"/employees?search={Uri.EscapeDataString(e.FirstName)}")));

        if (Has(Permissions.DepartmentsView))
            hits.AddRange(await _db.Departments.Where(d => d.Name.Contains(text))
                .OrderBy(d => d.Name).Take(PerGroup)
                .Select(d => new SearchHit("Department", d.Name, d.Description, "/departments")).ToListAsync());

        if (Has(Permissions.DocumentsView, Permissions.DocumentsManage))
        {
            var myEmp = await _db.Users.Where(u => u.Id == me).Select(u => u.EmployeeId).FirstOrDefaultAsync();
            hits.AddRange((await DocumentAccess.Visible(_db.Documents, Has(Permissions.DocumentsManage), myEmp, me)
                .Where(d => d.Title.Contains(text) || d.FileName.Contains(text) || (d.Description != null && d.Description.Contains(text)))
                .OrderByDescending(d => d.UpdatedAt).Take(PerGroup).ToListAsync())
                .Select(d => new SearchHit("Document", d.Title, $"{d.Category} · {d.FileName}", $"/documents?open={d.Id}")));
        }

        if (Has(Permissions.TasksView))
        {
            var all = Has(Permissions.TasksManage);
            hits.AddRange((await _db.Tasks.Include(t => t.Assignee)
                .Where(t => all || t.AssigneeId == me || t.CreatedById == me)
                .Where(t => t.Title.Contains(text) || (t.Description != null && t.Description.Contains(text)))
                .OrderBy(t => t.Status == "Done").ThenByDescending(t => t.UpdatedAt).Take(PerGroup).ToListAsync())
                .Select(t => new SearchHit("Task", t.Title, $"{t.Status} · {t.Assignee?.FullName ?? "Unassigned"}", $"/tasks?open={t.Id}")));
        }

        hits.AddRange((await _db.Holidays.Where(h => h.Name.Contains(text)).OrderBy(h => h.Date).Take(PerGroup).ToListAsync())
            .Select(h => new SearchHit("Holiday", h.Name, h.Date.ToString("dddd, dd MMM yyyy"), "/leave?tab=holidays")));

        return hits;
    }
}
