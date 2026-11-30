namespace ErpApi.Models;

// One message in the team chat.
public class ChatMessage
{
    public int Id { get; set; }
    public int SenderId { get; set; }
    public User? Sender { get; set; }

    public string Text { get; set; } = string.Empty;
    public DateTime SentAt { get; set; } = DateTime.UtcNow;
}
