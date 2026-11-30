namespace ErpApi.Models;

// One notification for one user (the bell icon in the header).
public class Notification
{
    public int Id { get; set; }
    public int UserId { get; set; }                       // who receives it
    public User? User { get; set; }

    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string Type { get; set; } = "info";            // info / success / warning / announcement
    public string? Link { get; set; }                     // page to open when clicked, e.g. "/employees"
    public bool IsRead { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
