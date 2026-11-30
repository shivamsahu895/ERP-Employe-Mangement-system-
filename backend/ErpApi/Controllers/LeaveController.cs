using System.Security.Claims;
using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Models;
using ErpApi.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// Leave management: types, balances, applying, approving, calendar.
//
// Business rules (all checked here on the server):
//  • Days are counted Monday–Friday, skipping company holidays; a half day = 0.5 (start and end must be the same day).
//  • A request may not overlap another pending/approved request of the same employee.
//  • Paid leave may not exceed the yearly allowance (approved + pending + this request).
//  • Approvers: users with "leave.approve" (everyone) OR the employee's managers in the org chart (their team only).
//  • Nobody approves their own leave (except the Admin).
//  • Approving marks the attendance register as "Leave" for those days.
//  • Unpaid leave is deducted when salaries are generated (see SalariesController).
[ApiController]
[Route("api/leave")]
public class LeaveController : ControllerBase
{
    public static readonly string[] Statuses = { "Pending", "Approved", "Rejected", "Cancelled" };

    private readonly AppDbContext _db;
    private readonly NotificationService _notify;
    private readonly PermissionService _permissions;
    private readonly WorkCalendar _calendar;
    private readonly TeamService _team;
    private readonly AuditService _audit;

    public LeaveController(AppDbContext db, NotificationService notify, PermissionService permissions,
        WorkCalendar calendar, TeamService team, AuditService audit)
    {
        _db = db;
        _notify = notify;
        _permissions = permissions;
        _calendar = calendar;
        _team = team;
        _audit = audit;
    }

    private int MyId => PermissionService.UserId(User);
    private string MyName => User.FindFirstValue("fullName") ?? User.Identity?.Name ?? "Unknown";
    private async Task<int?> MyEmployeeId() => await _db.Users.Where(u => u.Id == MyId).Select(u => u.EmployeeId).FirstOrDefaultAsync();

    // ---------- helpers ----------

    private IQueryable<LeaveRequest> RequestsWithDetails() =>
        _db.LeaveRequests.Include(r => r.Employee).ThenInclude(e => e!.Department).Include(r => r.LeaveType);

    private static LeaveRequestDto ToDto(LeaveRequest r) => new(
        r.Id, r.EmployeeId, $"{r.Employee!.FirstName} {r.Employee.LastName}", r.Employee.Department?.Name,
        r.LeaveTypeId, r.LeaveType!.Name, r.LeaveType.IsPaid,
        r.StartDate, r.EndDate, r.IsHalfDay, r.Days, r.Reason,
        r.Status, r.AppliedByName, r.AppliedAt, r.ReviewedByName, r.ReviewedAt, r.ReviewComment);

    private async Task<List<LeaveBalanceDto>> Balances(int employeeId, int year)
    {
        var types = await _db.LeaveTypes.Where(t => t.IsActive).OrderBy(t => t.Name).ToListAsync();
        var requests = await _db.LeaveRequests
            .Where(r => r.EmployeeId == employeeId && r.StartDate.Year == year && (r.Status == "Approved" || r.Status == "Pending"))
            .ToListAsync();

        return types.Select(t =>
        {
            var used = requests.Where(r => r.LeaveTypeId == t.Id && r.Status == "Approved").Sum(r => r.Days);
            var pending = requests.Where(r => r.LeaveTypeId == t.Id && r.Status == "Pending").Sum(r => r.Days);
            decimal? remaining = t.IsPaid ? t.DaysPerYear - used - pending : null; // null = unlimited
            return new LeaveBalanceDto(t.Id, t.Name, t.IsPaid, t.DaysPerYear, used, pending, remaining);
        }).ToList();
    }

    // Users who should hear about this employee's leave: their own login account(s).
    private Task<List<int>> UsersOfEmployee(int employeeId) =>
        _db.Users.Where(u => u.EmployeeId == employeeId && u.IsActive).Select(u => u.Id).ToListAsync();

    // ================= Leave types =================

    // GET /api/leave/types
    [HttpGet("types")]
    [HasPermission(Permissions.LeaveView)]
    public async Task<List<LeaveTypeDto>> Types(bool includeInactive = false) =>
        await _db.LeaveTypes.Where(t => includeInactive || t.IsActive).OrderBy(t => t.Name)
            .Select(t => new LeaveTypeDto(t.Id, t.Name, t.DaysPerYear, t.IsPaid, t.IsActive)).ToListAsync();

    // POST /api/leave/types
    [HttpPost("types")]
    [HasPermission(Permissions.LeaveManage)]
    public async Task<IActionResult> CreateType(SaveLeaveTypeRequest req)
    {
        if (await _db.LeaveTypes.AnyAsync(t => t.Name == req.Name.Trim()))
            return Conflict(new { message = "A leave type with this name already exists" });
        _db.LeaveTypes.Add(new LeaveType { Name = req.Name.Trim(), DaysPerYear = req.DaysPerYear, IsPaid = req.IsPaid, IsActive = req.IsActive });
        await _db.SaveChangesAsync();
        return NoContent();
    }

    // PUT /api/leave/types/3
    [HttpPut("types/{id}")]
    [HasPermission(Permissions.LeaveManage)]
    public async Task<IActionResult> UpdateType(int id, SaveLeaveTypeRequest req)
    {
        var t = await _db.LeaveTypes.FindAsync(id);
        if (t == null) return NotFound();
        if (await _db.LeaveTypes.AnyAsync(x => x.Name == req.Name.Trim() && x.Id != id))
            return Conflict(new { message = "A leave type with this name already exists" });
        t.Name = req.Name.Trim();
        t.DaysPerYear = req.DaysPerYear;
        t.IsPaid = req.IsPaid;
        t.IsActive = req.IsActive;
        await _db.SaveChangesAsync();
        return NoContent();
    }

    // DELETE /api/leave/types/3  (only if never used; otherwise deactivate it)
    [HttpDelete("types/{id}")]
    [HasPermission(Permissions.LeaveManage)]
    public async Task<IActionResult> DeleteType(int id)
    {
        var t = await _db.LeaveTypes.FindAsync(id);
        if (t == null) return NotFound();
        if (await _db.LeaveRequests.AnyAsync(r => r.LeaveTypeId == id))
            return BadRequest(new { message = "This type is already used by leave requests. Deactivate it instead." });
        _db.LeaveTypes.Remove(t);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    // ================= My leave =================

    // GET /api/leave/my?year=2026 -> my balances + my requests
    [HttpGet("my")]
    [HasPermission(Permissions.LeaveView)]
    public async Task<MyLeaveDto> My(int? year)
    {
        var y = year ?? DateTime.Today.Year;
        var empId = await MyEmployeeId();
        if (empId == null) return new MyLeaveDto(false, null, y, new(), new());

        var emp = await _db.Employees.FindAsync(empId);
        var requests = await RequestsWithDetails().Where(r => r.EmployeeId == empId)
            .OrderByDescending(r => r.StartDate).Take(100).ToListAsync();
        return new MyLeaveDto(true, $"{emp!.FirstName} {emp.LastName}", y, await Balances(empId.Value, y), requests.Select(ToDto).ToList());
    }

    // Can the logged-in user approve this employee's leave?
    // Yes with "leave.approve" (anyone) – or as their manager in the org chart (own team only).
    private async Task<bool> CanReviewAsync(int employeeId) =>
        await _permissions.HasAnyAsync(User, Permissions.LeaveApprove)
        || (await _team.MyTeamAsync(MyId)).Contains(employeeId);

    // GET /api/leave/balances/5?year=2026 -> balances of an employee (approvers, leave managers, their managers)
    [HttpGet("balances/{employeeId}")]
    [Authorize]
    public async Task<ActionResult<List<LeaveBalanceDto>>> EmployeeBalances(int employeeId, int? year)
    {
        if (!await _permissions.HasAnyAsync(User, Permissions.LeaveManage) && !await CanReviewAsync(employeeId)) return Forbid();
        return await Balances(employeeId, year ?? DateTime.Today.Year);
    }

    // ================= All requests (approvers) =================

    // GET /api/leave/requests?status=Pending&employeeId=3&year=2026
    // "leave.approve"/"leave.manage" see everyone; a manager sees only their team.
    [HttpGet("requests")]
    [Authorize]
    public async Task<ActionResult<List<LeaveRequestDto>>> Requests(string? status, int? employeeId, int? year)
    {
        var q = RequestsWithDetails();
        if (!await _permissions.HasAnyAsync(User, Permissions.LeaveApprove, Permissions.LeaveManage))
        {
            var team = await _team.MyTeamAsync(MyId);
            if (team.Count == 0) return Forbid();
            q = q.Where(r => team.Contains(r.EmployeeId));
        }
        if (!string.IsNullOrEmpty(status)) q = q.Where(r => r.Status == status);
        if (employeeId.HasValue) q = q.Where(r => r.EmployeeId == employeeId);
        if (year.HasValue) q = q.Where(r => r.StartDate.Year == year);
        var list = await q.OrderBy(r => r.Status == "Pending" ? 0 : 1).ThenByDescending(r => r.AppliedAt).Take(300).ToListAsync();
        return list.Select(ToDto).ToList();
    }

    // GET /api/leave/calendar?month=10&year=2026 -> approved + pending leave in that month (team calendar)
    [HttpGet("calendar")]
    [HasPermission(Permissions.LeaveView)]
    public async Task<List<LeaveRequestDto>> Calendar(int month, int year)
    {
        var first = new DateTime(year, month, 1);
        var last = first.AddMonths(1).AddDays(-1);
        var list = await RequestsWithDetails()
            .Where(r => (r.Status == "Approved" || r.Status == "Pending") && r.StartDate <= last && r.EndDate >= first)
            .OrderBy(r => r.StartDate).ToListAsync();
        // The calendar shows WHO is away and WHEN – the reason stays private.
        return list.Select(r => ToDto(r) with { Reason = null }).ToList();
    }

    // ================= Apply / review / cancel =================

    // POST /api/leave/requests
    [HttpPost("requests")]
    [HasPermission(Permissions.LeaveApply, Permissions.LeaveManage)]
    public async Task<IActionResult> Apply(ApplyLeaveRequest req)
    {
        var myEmp = await MyEmployeeId();
        var forEmployee = req.EmployeeId ?? myEmp;
        if (forEmployee == null)
            return BadRequest(new { message = "Your login is not linked to an employee record. Ask the administrator to link it." });

        var forSomeoneElse = forEmployee != myEmp;
        if (forSomeoneElse && !await _permissions.HasAnyAsync(User, Permissions.LeaveManage))
            return Forbid();
        if (!forSomeoneElse && !await _permissions.HasAnyAsync(User, Permissions.LeaveApply))
            return Forbid();

        var emp = await _db.Employees.FindAsync(forEmployee);
        if (emp == null) return BadRequest(new { message = "Employee does not exist" });
        var type = await _db.LeaveTypes.FirstOrDefaultAsync(t => t.Id == req.LeaveTypeId && t.IsActive);
        if (type == null) return BadRequest(new { message = "Please choose a valid leave type" });

        var start = req.StartDate.Date;
        var end = req.EndDate.Date;
        if (end < start) return BadRequest(new { message = "The end date cannot be before the start date" });
        if (req.IsHalfDay && start != end) return BadRequest(new { message = "A half day must start and end on the same date" });
        if (start.Year != end.Year) return BadRequest(new { message = "Please split leave that crosses into the next year" });

        var workingDays = (await _calendar.WorkingDaysAsync(start, end)).Count;
        if (workingDays == 0) return BadRequest(new { message = "The selected dates are only weekend days or holidays" });
        var days = req.IsHalfDay ? 0.5m : workingDays;

        var overlaps = await _db.LeaveRequests.AnyAsync(r => r.EmployeeId == emp.Id
            && (r.Status == "Pending" || r.Status == "Approved") && r.StartDate <= end && r.EndDate >= start);
        if (overlaps) return BadRequest(new { message = "These dates overlap another pending or approved leave request" });

        if (type.IsPaid)
        {
            var balance = (await Balances(emp.Id, start.Year)).First(b => b.LeaveTypeId == type.Id);
            if (days > balance.Remaining)
                return BadRequest(new { message = $"Not enough {type.Name} left: {balance.Remaining} day(s) remaining, {days} requested" });
        }

        var request = new LeaveRequest
        {
            EmployeeId = emp.Id,
            LeaveTypeId = type.Id,
            StartDate = start,
            EndDate = end,
            IsHalfDay = req.IsHalfDay,
            Days = days,
            Reason = req.Reason?.Trim(),
            AppliedByUserId = MyId,
            AppliedByName = MyName
        };
        _db.LeaveRequests.Add(request);
        await _db.SaveChangesAsync();

        // Tell everyone who can approve + the employee's direct manager (except the person applying).
        var approvers = (await _permissions.UsersWithAsync(Permissions.LeaveApprove))
            .Concat(await _team.DirectManagerUserIdsAsync(emp.Id)).Where(id => id != MyId);
        await _notify.NotifyUsersAsync(approvers, "🌴 New leave request",
            $"{emp.FirstName} {emp.LastName}: {type.Name}, {days} day(s) from {start:dd MMM}", "leave", "/leave?tab=approvals");
        await _audit.LogAsync("Create", "Leave", request.Id, $"{emp.FirstName} {emp.LastName}: {type.Name} {start:dd MMM yyyy} – {end:dd MMM yyyy} ({days} day(s))");
        return Ok(new { id = request.Id, days });
    }

    // POST /api/leave/requests/5/approve   { "comment": "Enjoy!" }
    [HttpPost("requests/{id}/approve")]
    [Authorize]
    public Task<IActionResult> Approve(int id, ReviewLeaveRequest req) => Review(id, true, req.Comment);

    // POST /api/leave/requests/5/reject   { "comment": "Busy week" }
    [HttpPost("requests/{id}/reject")]
    [Authorize]
    public Task<IActionResult> Reject(int id, ReviewLeaveRequest req) => Review(id, false, req.Comment);

    private async Task<IActionResult> Review(int id, bool approve, string? comment)
    {
        var r = await RequestsWithDetails().FirstOrDefaultAsync(x => x.Id == id);
        if (r == null) return NotFound();
        if (!await CanReviewAsync(r.EmployeeId)) return StatusCode(403, new { message = "Only leave approvers or this employee's manager can review this request" });
        if (r.Status != "Pending") return BadRequest(new { message = $"This request is already {r.Status.ToLower()}" });
        if (r.EmployeeId == await MyEmployeeId() && !await _permissions.HasAnyAsync(User, Permissions.AdminPanel))
            return BadRequest(new { message = "You cannot approve or reject your own leave" });

        r.Status = approve ? "Approved" : "Rejected";
        r.ReviewedByUserId = MyId;
        r.ReviewedByName = MyName;
        r.ReviewedAt = DateTime.UtcNow;
        r.ReviewComment = comment?.Trim();

        // Approved full days are written into the attendance register as "Leave".
        if (approve && !r.IsHalfDay)
        {
            var days = await _calendar.WorkingDaysAsync(r.StartDate, r.EndDate);
            var existing = await _db.Attendances.Where(a => a.EmployeeId == r.EmployeeId && a.Date >= r.StartDate && a.Date <= r.EndDate).ToListAsync();
            foreach (var day in days)
            {
                var a = existing.FirstOrDefault(x => x.Date == day);
                if (a == null) _db.Attendances.Add(new Attendance { EmployeeId = r.EmployeeId, Date = day, Status = "Leave" });
                else a.Status = "Leave";
            }
        }
        await _db.SaveChangesAsync();

        var who = (await UsersOfEmployee(r.EmployeeId)).Append(r.AppliedByUserId).Where(u => u != MyId);
        var note = string.IsNullOrWhiteSpace(r.ReviewComment) ? "" : $" – \"{r.ReviewComment}\"";
        await _notify.NotifyUsersAsync(who,
            approve ? "✅ Leave approved" : "❌ Leave rejected",
            $"{r.LeaveType!.Name} {r.StartDate:dd MMM} – {r.EndDate:dd MMM} ({r.Days} day(s)) by {MyName}{note}",
            approve ? "success" : "warning", "/leave");
        await _audit.LogAsync(approve ? "Approve" : "Reject", "Leave", r.Id,
            $"{r.Employee!.FirstName} {r.Employee.LastName}: {r.LeaveType.Name} {r.StartDate:dd MMM} – {r.EndDate:dd MMM}{note}");
        return NoContent();
    }

    // POST /api/leave/requests/5/cancel
    //  • the employee (or who applied) may cancel a PENDING request
    //  • "leave.manage" may also cancel an APPROVED request (attendance "Leave" marks are removed)
    [HttpPost("requests/{id}/cancel")]
    [HasPermission(Permissions.LeaveApply, Permissions.LeaveManage)]
    public async Task<IActionResult> Cancel(int id)
    {
        var r = await RequestsWithDetails().FirstOrDefaultAsync(x => x.Id == id);
        if (r == null) return NotFound();

        var isManager = await _permissions.HasAnyAsync(User, Permissions.LeaveManage);
        var isOwner = r.EmployeeId == await MyEmployeeId() || r.AppliedByUserId == MyId;

        if (r.Status == "Pending" && !(isOwner || isManager)) return Forbid();
        if (r.Status == "Approved" && !isManager)
            return BadRequest(new { message = "Approved leave can only be cancelled by HR / a leave manager" });
        if (r.Status is "Rejected" or "Cancelled") return BadRequest(new { message = $"This request is already {r.Status.ToLower()}" });

        if (r.Status == "Approved")
        {
            var marks = await _db.Attendances.Where(a => a.EmployeeId == r.EmployeeId && a.Status == "Leave"
                && a.Date >= r.StartDate && a.Date <= r.EndDate).ToListAsync();
            _db.Attendances.RemoveRange(marks);
        }
        r.Status = "Cancelled";
        r.ReviewedByUserId = MyId;
        r.ReviewedByName = MyName;
        r.ReviewedAt = DateTime.UtcNow;
        r.ReviewComment = null; // an earlier approval comment no longer applies
        await _db.SaveChangesAsync();

        var who = (await UsersOfEmployee(r.EmployeeId)).Append(r.AppliedByUserId).Where(u => u != MyId);
        await _notify.NotifyUsersAsync(who, "Leave cancelled", $"{r.LeaveType!.Name} {r.StartDate:dd MMM} – {r.EndDate:dd MMM} was cancelled by {MyName}", "info", "/leave");
        await _audit.LogAsync("Cancel", "Leave", r.Id, $"{r.Employee!.FirstName} {r.Employee.LastName}: {r.LeaveType.Name} {r.StartDate:dd MMM} – {r.EndDate:dd MMM}");
        return NoContent();
    }
}
