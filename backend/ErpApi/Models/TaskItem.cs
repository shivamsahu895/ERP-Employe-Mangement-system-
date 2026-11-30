namespace ErpApi.Models;

// One task on the task board. (Named TaskItem because "Task" already means something in C#.)
public class TaskItem
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Priority { get; set; } = "Medium";   // Low / Medium / High / Urgent
    public string Status { get; set; } = "Todo";       // Todo / InProgress / Review / Done
    public DateTime? DueDate { get; set; }

    public int? AssigneeId { get; set; }               // the user who must do it (null = unassigned)
    public User? Assignee { get; set; }
    public int CreatedById { get; set; }               // the user who created it
    public User? CreatedBy { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAt { get; set; }
    public bool ReminderSent { get; set; }             // "due soon / overdue" reminder already sent?

    public List<TaskComment> Comments { get; set; } = new();
}

public class TaskComment
{
    public int Id { get; set; }
    public int TaskId { get; set; }
    public TaskItem? Task { get; set; }
    public int UserId { get; set; }
    public User? User { get; set; }
    public string Text { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
