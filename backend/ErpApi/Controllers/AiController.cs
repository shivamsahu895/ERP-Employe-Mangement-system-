using System.Security.Claims;
using Anthropic.Exceptions;
using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Services;
using ErpApi.Services.Ai;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// AI assistant endpoints.
//   GET  /api/ai/status          -> is AI set up? may I use it?
//   POST /api/ai/chat            -> ask a question (the AI reads ERP data through permission-checked tools)
//   POST /api/ai/documents/{id}  -> summarize / ask about one document the user can see
[ApiController]
[Route("api/ai")]
public class AiController : ControllerBase
{
    private readonly AiService _ai;
    private readonly AiTools _tools;
    private readonly PermissionService _permissions;
    private readonly AppDbContext _db;
    private readonly DocumentStorage _storage;
    private readonly ILogger<AiController> _log;

    public AiController(AiService ai, AiTools tools, PermissionService permissions, AppDbContext db, DocumentStorage storage, ILogger<AiController> log)
    {
        _ai = ai;
        _tools = tools;
        _permissions = permissions;
        _db = db;
        _storage = storage;
        _log = log;
    }

    private int MyId => PermissionService.UserId(User);

    [HttpGet("status")]
    [Authorize]
    public async Task<AiStatus> Status() =>
        new(_ai.Configured, _ai.Model, await _permissions.HasAnyAsync(User, Permissions.AiUse));

    // Checks shared by both AI endpoints. Returns an error result, or null when OK.
    private IActionResult? Guard()
    {
        if (!_ai.Configured)
            return StatusCode(503, new { message = "The AI assistant is not set up yet. An administrator must add an Anthropic API key (see docs/11)." });
        if (!_ai.TryUse(MyId))
            return StatusCode(429, new { message = "You're asking very fast – please wait a few minutes (limit: 20 questions per 5 minutes)." });
        return null;
    }

    // The instructions Claude gets for this user. Built from the user's REAL rights, so the
    // assistant only points people to screens they can open.
    private async Task<string> SystemPrompt(string? page)
    {
        var me = await _db.Users.Where(u => u.Id == MyId).Select(u => new { u.FullName, u.Role, u.EmployeeId }).FirstAsync();
        var rights = await _permissions.GetForUserAsync(MyId);
        var screens = new List<string>();
        void S(string right, string text) { if (rights.Contains(right)) screens.Add(text); }
        S(Permissions.DashboardView, "Dashboard (/) – company totals");
        S(Permissions.EmployeesView, "Employees (/employees)" + (rights.Contains(Permissions.EmployeesCreate) ? " – can add" : "") + (rights.Contains(Permissions.EmployeesEdit) ? ", edit" : ""));
        S(Permissions.DepartmentsView, "Departments (/departments)");
        S(Permissions.AttendanceView, "Attendance (/attendance)" + (rights.Contains(Permissions.AttendanceMark) ? " – can mark attendance" : " – view only"));
        S(Permissions.SalaryView, "Salary & Payroll (/salary)");
        S(Permissions.LeaveView, "Leave (/leave) – balance, team calendar" + (rights.Contains(Permissions.LeaveApply) ? ", apply with “+ Apply for leave”" : "") + (rights.Contains(Permissions.LeaveApprove) ? ", Approvals tab" : ""));
        S(Permissions.TasksView, "Tasks (/tasks) – board" + (rights.Contains(Permissions.TasksCreate) ? ", create with “+ New task”" : ""));
        S(Permissions.ReportsView, "Reports & Analytics (/reports)");
        S(Permissions.DocumentsView, "Documents (/documents)" + (rights.Contains(Permissions.DocumentsUpload) ? " – can upload own files" : ""));
        S(Permissions.ChatUse, "Team Chat (/chat)");
        S(Permissions.AdminPanel, "Admin Panel (/admin) – users, roles & permissions, announcements");

        var lines = new List<string>
        {
            "You are the built-in assistant of ERP.hub, a company ERP (employees, departments, attendance, leave, tasks, payroll, documents).",
            $"You are talking to {me.FullName} (role: {me.Role}{(me.EmployeeId == null ? ", login not linked to an employee record" : "")}). Today is {DateTime.Today:dddd, d MMMM yyyy}. Currency is Indian Rupees (₹).",
            $"The user is currently on page: {page ?? "unknown"}.",
            "",
            "Screens this user can open (navigation is the ☰ menu at the top left):",
        };
        lines.AddRange(screens.Select(s => "- " + s));
        lines.AddRange(new[]
        {
            "",
            "Rules:",
            "- For any company data (people, numbers, dates, balances, tasks, payroll, documents) call a tool. Never guess or invent data.",
            "- You can only see what the tools return. If no tool covers a question, say the user's account doesn't have access to that information, and suggest asking an administrator.",
            "- You can only read data. To change something, tell the user which screen and button to use – never claim you changed anything.",
            "- Be concise: short paragraphs or bullet lists, plain language. Use markdown bold for key numbers. Mention a page path like /leave when it helps.",
            "- Personal data is sensitive: only share what the user asked for.",
        });
        return string.Join("\n", lines);
    }

    [HttpPost("chat")]
    [HasPermission(Permissions.AiUse)]
    public async Task<IActionResult> Chat(AiChatRequest req)
    {
        if (Guard() is { } stop) return stop;

        // Only user/assistant turns, last 20, must end with the user's question.
        var history = req.Messages.Where(m => m.Role is "user" or "assistant" && !string.IsNullOrWhiteSpace(m.Content)).TakeLast(20).ToList();
        while (history.Count > 0 && history[0].Role != "user") history.RemoveAt(0);
        if (history.Count == 0 || history[^1].Role != "user") return BadRequest(new { message = "Please type a question" });

        return await CallAi(async () => Ok(await _ai.ChatAsync(await SystemPrompt(req.Page), history, await _tools.ForUserAsync(User))));
    }

    [HttpPost("documents/{id}")]
    [HasPermission(Permissions.AiUse)]
    public async Task<IActionResult> AskDocument(int id, AiDocumentRequest req)
    {
        if (!await _permissions.HasAnyAsync(User, Permissions.DocumentsView, Permissions.DocumentsManage)) return Forbid();
        var manager = await _permissions.HasAnyAsync(User, Permissions.DocumentsManage);
        var myEmp = await _db.Users.Where(u => u.Id == MyId).Select(u => u.EmployeeId).FirstAsync();
        var doc = await DocumentAccess.Visible(_db.Documents, manager, myEmp, MyId).FirstOrDefaultAsync(d => d.Id == id);
        if (doc == null) return NotFound();
        if (!AiService.CanRead(doc.ContentType))
            return BadRequest(new { message = "AI can read PDF, image and text files. For Word/Excel/PowerPoint, upload a PDF version." });
        if (!_storage.Exists(doc.StoredName)) return NotFound(new { message = "The file is missing on the server" });
        if (Guard() is { } stop) return stop;

        const string system = "You help employees understand company documents. Answer only from the document. Be concise and use short bullet lists. If something is not in the document, say so.";
        return await CallAi(async () => Ok(new { answer = await _ai.AskDocumentAsync(system, _storage.PathOf(doc.StoredName), doc.ContentType, doc.Title, req.Question) }));
    }

    // Turns Anthropic API errors into friendly messages (most specific first).
    private async Task<IActionResult> CallAi(Func<Task<IActionResult>> action)
    {
        try
        {
            return await action();
        }
        catch (AnthropicUnauthorizedException)
        {
            return StatusCode(503, new { message = "The AI API key is invalid. An administrator must update it." });
        }
        catch (AnthropicRateLimitException)
        {
            return StatusCode(429, new { message = "The AI service is busy right now. Please try again in a minute." });
        }
        catch (Anthropic5xxException ex)
        {
            _log.LogWarning(ex, "Anthropic server error");
            return StatusCode(502, new { message = "The AI service had a temporary problem. Please try again." });
        }
        catch (AnthropicIOException ex)
        {
            _log.LogWarning(ex, "Cannot reach Anthropic");
            return StatusCode(502, new { message = "Cannot reach the AI service. Check the server's internet connection." });
        }
        catch (AnthropicApiException ex)
        {
            _log.LogError(ex, "Anthropic API error");
            return StatusCode(502, new { message = "The AI service rejected the request." });
        }
    }
}
