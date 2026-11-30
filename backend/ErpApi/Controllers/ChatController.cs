using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// Chat history comes from a normal GET request; NEW messages arrive live through ChatHub.
[ApiController]
[Route("api/[controller]")]
[HasPermission(Permissions.ChatUse)]
public class ChatController : ControllerBase
{
    private readonly AppDbContext _db;
    public ChatController(AppDbContext db) => _db = db;

    // GET /api/chat/messages -> the latest 50 messages, oldest first
    [HttpGet("messages")]
    public async Task<List<ChatMessageDto>> Messages()
    {
        var latest = await _db.ChatMessages
            .OrderByDescending(m => m.SentAt)
            .Take(50)
            .Select(m => new ChatMessageDto(m.Id, m.SenderId, m.Sender!.FullName, m.Text, m.SentAt))
            .ToListAsync();
        latest.Reverse();
        return latest;
    }
}
