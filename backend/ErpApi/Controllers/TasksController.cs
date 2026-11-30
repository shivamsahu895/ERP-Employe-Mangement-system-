using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Models;
using ErpApi.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// Task management.
//  Who may do what with ONE task:
//   see it            -> assignee, creator, or "tasks.manage"
//   move its status   -> assignee, creator, or "tasks.manage"
//   edit / reassign   -> creator, or "tasks.manage"
//   delete            -> creator, or "tasks.manage"
[ApiController]
[Route("api/tasks")]
[HasPermission(Permissions.TasksView)]
public class TasksController : ControllerBase
{
    public static readonly string[] Statuses = { "Todo", "InProgress", "Review", "Done" };
    public static readonly string[] Priorities = { "Low", "Medium", "High", "Urgent" };
    private static readonly Dictionary<string, string> StatusNames = new()
    {
        ["Todo"] = "To do", ["InProgress"] = "In progress", ["Review"] = "Review", ["Done"] = "Done"
    };

    private readonly AppDbContext _db;
    private readonly NotificationService _notify;
    private readonly PermissionService _permissions;

    public TasksController(AppDbContext db, NotificationService notify, PermissionService permissions)
    {
        _db = db;
        _notify = notify;
        _permissions = permissions;
    }

    private int MyId => PermissionService.UserId(User);
    private Task<bool> IsManager() => _permissions.HasAnyAsync(User, Permissions.TasksManage);

    private static TaskDto ToDto(TaskItem t, int commentCount) => new(
        t.Id, t.Title, t.Description, t.Priority, t.Status, t.DueDate,
        t.AssigneeId, t.Assignee?.FullName, t.CreatedById, t.CreatedBy?.FullName ?? "Unknown",
        t.CreatedAt, t.UpdatedAt, t.CompletedAt,
        t.Status != "Done" && t.DueDate.HasValue && t.DueDate.Value.Date < DateTime.Today,
        commentCount);

    private IQueryable<TaskItem> WithPeople() => _db.Tasks.Include(t => t.Assignee).Include(t => t.CreatedBy);

    private async Task<string> MyName() => await _db.Users.Where(u => u.Id == MyId).Select(u => u.FullName).FirstAsync();

    // GET /api/tasks?scope=involved|mine|created|all&status=&priority=&assigneeId=&search=
    [HttpGet]
    public async Task<List<TaskDto>> GetAll(string? scope, string? status, string? priority, int? assigneeId, string? search)
    {
        var me = MyId;
        var q = WithPeople().AsQueryable();
        var manager = await IsManager();

        q = scope switch
        {
            "mine" => q.Where(t => t.AssigneeId == me),
            "created" => q.Where(t => t.CreatedById == me),
            "all" when manager => q,
            _ => q.Where(t => t.AssigneeId == me || t.CreatedById == me)   // "involved" (default)
        };
        if (!string.IsNullOrEmpty(status)) q = q.Where(t => t.Status == status);
        if (!string.IsNullOrEmpty(priority)) q = q.Where(t => t.Priority == priority);
        if (assigneeId.HasValue) q = q.Where(t => t.AssigneeId == assigneeId);
        if (!string.IsNullOrWhiteSpace(search)) q = q.Where(t => t.Title.Contains(search) || (t.Description != null && t.Description.Contains(search)));

        var list = await q.OrderBy(t => t.Status == "Done")
            .ThenBy(t => t.DueDate == null).ThenBy(t => t.DueDate)
            .Take(500)
            .Select(t => new { Task = t, Comments = t.Comments.Count })
            .ToListAsync();
        return list.Select(x => ToDto(x.Task, x.Comments)).ToList();
    }

    // GET /api/tasks/5 -> task + comments + what I may do with it
    [HttpGet("{id}")]
    public async Task<ActionResult<TaskDetailDto>> GetOne(int id)
    {
        var t = await WithPeople().FirstOrDefaultAsync(x => x.Id == id);
        if (t == null) return NotFound();
        var manager = await IsManager();
        if (!manager && t.AssigneeId != MyId && t.CreatedById != MyId) return Forbid();

        var comments = await _db.TaskComments.Where(c => c.TaskId == id).OrderBy(c => c.CreatedAt)
            .Select(c => new TaskCommentDto(c.Id, c.UserId, c.User!.FullName, c.Text, c.CreatedAt)).ToListAsync();
        var canEdit = manager || t.CreatedById == MyId;
        return new TaskDetailDto(ToDto(t, comments.Count), comments, canEdit, canEdit);
    }

    // GET /api/tasks/assignees -> people a task can be given to
    [HttpGet("assignees")]
    [HasPermission(Permissions.TasksCreate, Permissions.TasksManage)]
    public async Task<List<UserOption>> Assignees() =>
        await _db.Users.Where(u => u.IsActive).OrderBy(u => u.FullName)
            .Select(u => new UserOption(u.Id, u.FullName, u.Role)).ToListAsync();

    private IActionResult? Validate(SaveTaskRequest req)
    {
        if (!Priorities.Contains(req.Priority)) return BadRequest(new { message = "Priority must be Low, Medium, High or Urgent" });
        if (req.Status != null && !Statuses.Contains(req.Status)) return BadRequest(new { message = "Unknown status" });
        return null;
    }

    // POST /api/tasks
    [HttpPost]
    [HasPermission(Permissions.TasksCreate, Permissions.TasksManage)]
    public async Task<IActionResult> Create(SaveTaskRequest req)
    {
        if (Validate(req) is { } bad) return bad;
        if (req.AssigneeId.HasValue && !await _db.Users.AnyAsync(u => u.Id == req.AssigneeId && u.IsActive))
            return BadRequest(new { message = "The selected person does not exist or is disabled" });

        var t = new TaskItem
        {
            Title = req.Title.Trim(),
            Description = req.Description?.Trim(),
            Priority = req.Priority,
            Status = req.Status ?? "Todo",
            DueDate = req.DueDate?.Date,
            AssigneeId = req.AssigneeId,
            CreatedById = MyId
        };
        if (t.Status == "Done") t.CompletedAt = DateTime.UtcNow;
        _db.Tasks.Add(t);
        await _db.SaveChangesAsync();

        if (t.AssigneeId.HasValue && t.AssigneeId != MyId)
            await _notify.NotifyUsersAsync(new[] { t.AssigneeId.Value }, "📋 New task for you",
                $"{await MyName()} assigned you \"{t.Title}\"{(t.DueDate.HasValue ? $" – due {t.DueDate:dd MMM}" : "")}", "task", $"/tasks?open={t.Id}");
        return Ok(new { id = t.Id });
    }

    // PUT /api/tasks/5 -> edit everything (creator or manager)
    [HttpPut("{id}")]
    public async Task<IActionResult> Update(int id, SaveTaskRequest req)
    {
        if (Validate(req) is { } bad) return bad;
        var t = await _db.Tasks.FindAsync(id);
        if (t == null) return NotFound();
        if (!await IsManager() && t.CreatedById != MyId) return Forbid();
        if (req.AssigneeId.HasValue && !await _db.Users.AnyAsync(u => u.Id == req.AssigneeId && u.IsActive))
            return BadRequest(new { message = "The selected person does not exist or is disabled" });

        var newAssignee = req.AssigneeId.HasValue && req.AssigneeId != t.AssigneeId ? req.AssigneeId : null;
        if (t.DueDate != req.DueDate?.Date) t.ReminderSent = false; // new due date -> remind again

        t.Title = req.Title.Trim();
        t.Description = req.Description?.Trim();
        t.Priority = req.Priority;
        t.DueDate = req.DueDate?.Date;
        t.AssigneeId = req.AssigneeId;
        if (req.Status != null) SetStatus(t, req.Status);
        t.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        if (newAssignee.HasValue && newAssignee != MyId)
            await _notify.NotifyUsersAsync(new[] { newAssignee.Value }, "📋 Task assigned to you",
                $"{await MyName()} assigned you \"{t.Title}\"", "task", $"/tasks?open={t.Id}");
        return NoContent();
    }

    private static void SetStatus(TaskItem t, string status)
    {
        if (t.Status == status) return;
        t.Status = status;
        t.CompletedAt = status == "Done" ? DateTime.UtcNow : null;
    }

    // PATCH /api/tasks/5/status { "status": "InProgress" } -> used by drag & drop on the board
    [HttpPatch("{id}/status")]
    public async Task<IActionResult> ChangeStatus(int id, ChangeTaskStatusRequest req)
    {
        if (!Statuses.Contains(req.Status)) return BadRequest(new { message = "Unknown status" });
        var t = await _db.Tasks.FindAsync(id);
        if (t == null) return NotFound();
        if (!await IsManager() && t.AssigneeId != MyId && t.CreatedById != MyId) return Forbid();
        if (t.Status == req.Status) return NoContent();

        SetStatus(t, req.Status);
        t.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        // Tell the other people involved.
        var who = new[] { t.CreatedById, t.AssigneeId ?? 0 }.Where(u => u != 0 && u != MyId);
        await _notify.NotifyUsersAsync(who, req.Status == "Done" ? "✅ Task completed" : "Task moved",
            $"{await MyName()} moved \"{t.Title}\" to {StatusNames[req.Status]}", req.Status == "Done" ? "success" : "task", $"/tasks?open={t.Id}");
        return NoContent();
    }

    // DELETE /api/tasks/5
    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(int id)
    {
        var t = await _db.Tasks.FindAsync(id);
        if (t == null) return NotFound();
        if (!await IsManager() && t.CreatedById != MyId) return Forbid();
        _db.TaskComments.RemoveRange(_db.TaskComments.Where(c => c.TaskId == id));
        _db.Tasks.Remove(t);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    // POST /api/tasks/5/comments { "text": "Done the first part" }
    [HttpPost("{id}/comments")]
    public async Task<IActionResult> AddComment(int id, AddCommentRequest req)
    {
        var t = await _db.Tasks.FindAsync(id);
        if (t == null) return NotFound();
        if (!await IsManager() && t.AssigneeId != MyId && t.CreatedById != MyId) return Forbid();

        _db.TaskComments.Add(new TaskComment { TaskId = id, UserId = MyId, Text = req.Text.Trim() });
        t.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        var who = new[] { t.CreatedById, t.AssigneeId ?? 0 }.Where(u => u != 0 && u != MyId);
        await _notify.NotifyUsersAsync(who, "💬 New comment on a task",
            $"{await MyName()} on \"{t.Title}\": {(req.Text.Length > 80 ? req.Text[..80] + "…" : req.Text)}", "task", $"/tasks?open={t.Id}");
        return NoContent();
    }
}
