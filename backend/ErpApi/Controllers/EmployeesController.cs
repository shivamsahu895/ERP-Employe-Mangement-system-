using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Models;
using ErpApi.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

[ApiController]
[Route("api/[controller]")]
public class EmployeesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly NotificationService _notify;
    private readonly PermissionService _permissions;
    private readonly TeamService _team;
    private readonly AuditService _audit;

    public EmployeesController(AppDbContext db, NotificationService notify, PermissionService permissions, TeamService team, AuditService audit)
    {
        _db = db;
        _notify = notify;
        _permissions = permissions;
        _team = team;
        _audit = audit;
    }

    // May the logged-in user see / change basic salaries?
    private Task<bool> CanSeeSalary() => _permissions.HasAnyAsync(User, Permissions.EmployeesSalary);

    private IQueryable<Employee> WithDetails() => _db.Employees.Include(e => e.Department).Include(e => e.Manager);

    // GET /api/employees?search=ravi&departmentId=2
    [HttpGet]
    [HasPermission(Permissions.EmployeesView)]
    public async Task<ActionResult<IEnumerable<EmployeeDto>>> GetAll(string? search, int? departmentId)
    {
        var query = WithDetails();

        if (!string.IsNullOrWhiteSpace(search))
            query = query.Where(e => e.FirstName.Contains(search) || e.LastName.Contains(search)
                                     || e.Email.Contains(search) || e.Designation.Contains(search));
        if (departmentId.HasValue)
            query = query.Where(e => e.DepartmentId == departmentId);

        var list = await query.OrderBy(e => e.FirstName).ToListAsync();
        var showSalary = await CanSeeSalary();
        return list.Select(e => ToDto(e, showSalary)).ToList();
    }

    // GET /api/employees/3
    [HttpGet("{id}")]
    [HasPermission(Permissions.EmployeesView)]
    public async Task<ActionResult<EmployeeDto>> GetOne(int id)
    {
        var e = await WithDetails().FirstOrDefaultAsync(x => x.Id == id);
        return e == null ? NotFound() : ToDto(e, await CanSeeSalary());
    }

    // GET /api/employees/org-chart -> every active employee with their manager (the page builds the tree)
    [HttpGet("org-chart")]
    [HasPermission(Permissions.EmployeesView)]
    public async Task<List<OrgNodeDto>> OrgChart()
    {
        var users = await _db.Users.Where(u => u.EmployeeId != null)
            .Select(u => new { u.EmployeeId, u.Id, HasAvatar = u.AvatarFile != null }).ToListAsync();
        var emps = await _db.Employees.Include(e => e.Department).Where(e => e.Status == "Active").OrderBy(e => e.FirstName).ToListAsync();
        var activeIds = emps.Select(e => e.Id).ToHashSet();
        return emps.Select(e =>
        {
            var u = users.FirstOrDefault(x => x.EmployeeId == e.Id);
            // a manager who is inactive is not shown -> their reports appear at the top level
            var manager = e.ManagerId != null && activeIds.Contains(e.ManagerId.Value) ? e.ManagerId : null;
            return new OrgNodeDto(e.Id, $"{e.FirstName} {e.LastName}", e.Designation, e.Department!.Name, manager, u?.Id, u?.HasAvatar ?? false, e.Status);
        }).ToList();
    }

    // Checks shared by create and update. Returns an error message or null.
    private async Task<string?> Validate(EmployeeDto dto, int? id)
    {
        if (!await _db.Departments.AnyAsync(d => d.Id == dto.DepartmentId)) return "Department does not exist";
        if (await _db.Employees.AnyAsync(e => e.Email == dto.Email && e.Id != id)) return "An employee with this email already exists";
        if (dto.ManagerId != null)
        {
            if (!await _db.Employees.AnyAsync(e => e.Id == dto.ManagerId)) return "The selected manager does not exist";
            if (id != null && await _team.WouldCreateCycleAsync(id.Value, dto.ManagerId.Value))
                return "That would create a loop in the org chart (someone cannot report to themselves or to their own team)";
        }
        return null;
    }

    // POST /api/employees
    [HttpPost]
    [HasPermission(Permissions.EmployeesCreate)]
    public async Task<ActionResult<EmployeeDto>> Create(EmployeeDto dto)
    {
        if (await Validate(dto, null) is { } error)
            return error.Contains("email") ? Conflict(new { message = error }) : BadRequest(new { message = error });

        var emp = new Employee();
        Apply(emp, dto, await CanSeeSalary()); // without the salary right, salary starts at 0
        _db.Employees.Add(emp);
        await _db.SaveChangesAsync();
        await _notify.NotifyAllAsync("New employee",
            $"{emp.FirstName} {emp.LastName} joined as {emp.Designation}", "success", "/employees", Permissions.EmployeesView);
        await _audit.LogAsync("Create", "Employee", emp.Id, $"{emp.FirstName} {emp.LastName} ({emp.Designation})");
        dto.Id = emp.Id;
        return CreatedAtAction(nameof(GetOne), new { id = emp.Id }, dto);
    }

    // PUT /api/employees/3
    [HttpPut("{id}")]
    [HasPermission(Permissions.EmployeesEdit)]
    public async Task<IActionResult> Update(int id, EmployeeDto dto)
    {
        var emp = await _db.Employees.FindAsync(id);
        if (emp == null) return NotFound();
        if (await Validate(dto, id) is { } error)
            return error.Contains("email") ? Conflict(new { message = error }) : BadRequest(new { message = error });

        // Remember the old values so the audit log can say exactly what changed.
        var old = new { emp.FirstName, emp.LastName, emp.Email, emp.Designation, emp.Status, emp.DepartmentId, emp.BasicSalary, emp.ManagerId, emp.Phone };
        Apply(emp, dto, await CanSeeSalary()); // without the salary right, the old salary is kept
        await _db.SaveChangesAsync();

        var changes = new List<string>();
        void Diff(string label, object? a, object? b) { if (!Equals(a, b)) changes.Add($"{label}: {a ?? "–"} → {b ?? "–"}"); }
        Diff("Name", $"{old.FirstName} {old.LastName}", $"{emp.FirstName} {emp.LastName}");
        Diff("Email", old.Email, emp.Email);
        Diff("Phone", old.Phone, emp.Phone);
        Diff("Designation", old.Designation, emp.Designation);
        Diff("Status", old.Status, emp.Status);
        Diff("Department", old.DepartmentId, emp.DepartmentId);
        Diff("Manager", old.ManagerId, emp.ManagerId);
        if (old.BasicSalary != emp.BasicSalary) changes.Add($"Salary: {AuditService.Money(old.BasicSalary)} → {AuditService.Money(emp.BasicSalary)}");
        if (changes.Count > 0)
            await _audit.LogAsync("Update", "Employee", emp.Id, $"{emp.FirstName} {emp.LastName}: {string.Join("; ", changes)}");
        return NoContent();
    }

    // DELETE /api/employees/3
    // Also deletes their attendance, salary and leave rows. People who reported to them move up
    // to THEIR manager, so nobody disappears from the org chart.
    [HttpDelete("{id}")]
    [HasPermission(Permissions.EmployeesDelete)]
    public async Task<IActionResult> Delete(int id)
    {
        var emp = await _db.Employees.FindAsync(id);
        if (emp == null) return NotFound();

        foreach (var report in await _db.Employees.Where(e => e.ManagerId == id).ToListAsync())
            report.ManagerId = emp.ManagerId;
        _db.Attendances.RemoveRange(_db.Attendances.Where(a => a.EmployeeId == id));
        _db.Salaries.RemoveRange(_db.Salaries.Where(s => s.EmployeeId == id));
        _db.Employees.Remove(emp);
        await _db.SaveChangesAsync();
        await _notify.NotifyAllAsync("Employee removed", $"{emp.FirstName} {emp.LastName} was removed", "warning", "/employees", Permissions.EmployeesView);
        await _audit.LogAsync("Delete", "Employee", id, $"{emp.FirstName} {emp.LastName} ({emp.Designation})");
        return NoContent();
    }

    // Copy fields from the DTO into the database entity.
    private static void Apply(Employee e, EmployeeDto d, bool canChangeSalary)
    {
        e.FirstName = d.FirstName.Trim();
        e.LastName = d.LastName.Trim();
        e.Email = d.Email.Trim();
        e.Phone = d.Phone;
        e.Designation = d.Designation;
        e.DateOfJoining = d.DateOfJoining.Date;
        if (canChangeSalary) e.BasicSalary = d.BasicSalary ?? 0;
        e.Status = d.Status;
        e.DepartmentId = d.DepartmentId;
        e.ManagerId = d.ManagerId;
    }

    private static EmployeeDto ToDto(Employee e, bool showSalary) => new()
    {
        Id = e.Id,
        FirstName = e.FirstName,
        LastName = e.LastName,
        Email = e.Email,
        Phone = e.Phone,
        Designation = e.Designation,
        DateOfJoining = e.DateOfJoining,
        BasicSalary = showSalary ? e.BasicSalary : null, // hidden from users without the right
        Status = e.Status,
        DepartmentId = e.DepartmentId,
        DepartmentName = e.Department!.Name,
        ManagerId = e.ManagerId,
        ManagerName = e.Manager == null ? null : $"{e.Manager.FirstName} {e.Manager.LastName}",
    };
}
