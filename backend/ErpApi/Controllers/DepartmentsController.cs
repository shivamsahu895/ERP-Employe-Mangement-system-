using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Models;
using ErpApi.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// Each action below says which right it needs.
[ApiController]
[Route("api/[controller]")]
public class DepartmentsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AuditService _audit;
    private readonly NotificationService _notify;

    public DepartmentsController(AppDbContext db, NotificationService notify, AuditService audit)
    {
        _audit = audit;
        _db = db;
        _notify = notify;
    }

    // GET /api/departments
    // Also allowed with "employees.view", because the Employees page needs the department list.
    [HttpGet]
    [HasPermission(Permissions.DepartmentsView, Permissions.EmployeesView)]
    public async Task<ActionResult<IEnumerable<DepartmentDto>>> GetAll() =>
        await _db.Departments.OrderBy(d => d.Name)
            .Select(d => new DepartmentDto
            {
                Id = d.Id,
                Name = d.Name,
                Description = d.Description,
                EmployeeCount = d.Employees.Count
            }).ToListAsync();

    // POST /api/departments
    [HttpPost]
    [HasPermission(Permissions.DepartmentsCreate)]
    public async Task<ActionResult<DepartmentDto>> Create(DepartmentDto dto)
    {
        if (await _db.Departments.AnyAsync(d => d.Name == dto.Name))
            return Conflict(new { message = "A department with this name already exists" });

        var dep = new Department { Name = dto.Name.Trim(), Description = dto.Description };
        _db.Departments.Add(dep);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Create", "Department", dep.Id, dep.Name);
        await _notify.NotifyAllAsync("New department", $"Department \"{dep.Name}\" was created", "info", "/departments", Permissions.DepartmentsView);
        dto.Id = dep.Id;
        return CreatedAtAction(nameof(GetAll), new { id = dep.Id }, dto);
    }

    // PUT /api/departments/5
    [HttpPut("{id}")]
    [HasPermission(Permissions.DepartmentsEdit)]
    public async Task<IActionResult> Update(int id, DepartmentDto dto)
    {
        var dep = await _db.Departments.FindAsync(id);
        if (dep == null) return NotFound();

        if (await _db.Departments.AnyAsync(d => d.Name == dto.Name && d.Id != id))
            return Conflict(new { message = "A department with this name already exists" });

        dep.Name = dto.Name.Trim();
        dep.Description = dto.Description;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Update", "Department", dep.Id, dep.Name);
        return NoContent();
    }

    // DELETE /api/departments/5
    [HttpDelete("{id}")]
    [HasPermission(Permissions.DepartmentsDelete)]
    public async Task<IActionResult> Delete(int id)
    {
        var dep = await _db.Departments.FindAsync(id);
        if (dep == null) return NotFound();

        if (await _db.Employees.AnyAsync(e => e.DepartmentId == id))
            return BadRequest(new { message = "Cannot delete: this department still has employees" });

        _db.Departments.Remove(dep);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Delete", "Department", id, dep.Name);
        return NoContent();
    }
}
