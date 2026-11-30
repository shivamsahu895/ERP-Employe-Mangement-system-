using System.Security.Claims;
using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly TokenService _tokens;
    private readonly PermissionService _permissions;
    private readonly AuditService _audit;
    private readonly TeamService _team;

    private readonly LoginThrottle _throttle;

    public AuthController(AppDbContext db, TokenService tokens, PermissionService permissions, AuditService audit, TeamService team, LoginThrottle throttle)
    {
        _throttle = throttle;
        _audit = audit;
        _team = team;
        _db = db;
        _tokens = tokens;
        _permissions = permissions;
    }

    // POST /api/auth/login  (public - no token needed)
    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<ActionResult<LoginResponse>> Login(LoginRequest request)
    {
        // Brute-force protection: too many wrong passwords for this username or from this IP -> wait.
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString();
        if (_throttle.RetryAfterSeconds(request.Username, ip) is { } wait)
        {
            Response.Headers["Retry-After"] = wait.ToString();
            return StatusCode(429, new { message = $"Too many failed login attempts. Please try again in {Math.Ceiling(wait / 60.0)} minute(s)." });
        }

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Username == request.Username);

        // Same message for both cases so attackers cannot tell which part was wrong.
        if (user == null || !BCrypt.Net.BCrypt.Verify(request.Password, user.PasswordHash))
        {
            var lockedNow = _throttle.RecordFailure(request.Username, ip);
            await _audit.LogAsync(lockedNow ? "LoginBlocked" : "LoginFailed", "User", user?.Id,
                lockedNow ? $"Login locked after repeated failures for \"{request.Username}\"" : $"Failed login for \"{request.Username}\"",
                user?.Id, user?.FullName ?? request.Username);
            return Unauthorized(new { message = "Invalid username or password" });
        }
        _throttle.RecordSuccess(request.Username);

        if (!user.IsActive)
        {
            await _audit.LogAsync("LoginFailed", "User", user.Id, "Login refused – account disabled", user.Id, user.FullName);
            return Unauthorized(new { message = "This account is disabled. Contact the administrator." });
        }

        var rights = await _permissions.GetForUserAsync(user.Id);
        await _audit.LogAsync("Login", "User", user.Id, "Signed in", user.Id, user.FullName);
        return new LoginResponse(_tokens.CreateToken(user), user.Id, user.Username, user.FullName, user.Role, rights.OrderBy(p => p));
    }

    // GET /api/auth/me -> fresh name, role and rights of the logged-in user.
    // React calls this on start-up and whenever the admin changes this user's rights.
    [HttpGet("me")]
    [Authorize]
    public async Task<ActionResult<MeResponse>> Me()
    {
        var id = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var user = await _db.Users.FindAsync(id);
        if (user == null || !user.IsActive) return Unauthorized(new { message = "Account not found or disabled" });

        var rights = await _permissions.GetForUserAsync(id);
        return new MeResponse(user.Id, user.Username, user.FullName, user.Role, rights.OrderBy(p => p),
            user.EmployeeId, await _team.IsManagerAsync(id), user.AvatarFile != null);
    }
}
