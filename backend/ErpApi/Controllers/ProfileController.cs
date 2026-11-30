using System.Text.RegularExpressions;
using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// "My Profile" – every logged-in user manages THEIR OWN account here (no special right needed).
//   GET    /api/profile            my details (+ my employee record, incl. my own salary)
//   PUT    /api/profile            update my phone number
//   POST   /api/profile/password   change my password (needs the current one)
//   POST   /api/profile/photo      upload a profile photo (png / jpg / webp, max 2 MB)
//   DELETE /api/profile/photo      remove it
//   GET    /api/users/{id}/avatar  anyone logged in can SEE a profile photo
[ApiController]
[Authorize]
public class ProfileController : ControllerBase
{
    private static readonly Dictionary<string, string> PhotoTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".png"] = "image/png", [".jpg"] = "image/jpeg", [".jpeg"] = "image/jpeg", [".webp"] = "image/webp",
    };
    private const long MaxPhotoBytes = 2 * 1024 * 1024;

    private readonly AppDbContext _db;
    private readonly AuditService _audit;
    private readonly TeamService _team;
    private readonly string _avatarFolder;

    public ProfileController(AppDbContext db, AuditService audit, TeamService team, IWebHostEnvironment env, IConfiguration config)
    {
        _db = db;
        _audit = audit;
        _team = team;
        var folder = config["Documents:AvatarPath"] ?? "Storage/avatars";
        _avatarFolder = Path.IsPathRooted(folder) ? folder : Path.Combine(env.ContentRootPath, folder);
        Directory.CreateDirectory(_avatarFolder);
    }

    private int MyId => PermissionService.UserId(User);

    [HttpGet("api/profile")]
    public async Task<ActionResult<ProfileDto>> Get()
    {
        var u = await _db.Users.Include(x => x.Employee).ThenInclude(e => e!.Department)
            .Include(x => x.Employee).ThenInclude(e => e!.Manager)
            .FirstOrDefaultAsync(x => x.Id == MyId);
        if (u == null) return NotFound();
        var e = u.Employee;
        return new ProfileDto(u.Id, u.Username, u.FullName, u.Role, u.AvatarFile != null, u.CreatedAt,
            e?.Id, e?.Email, e?.Phone, e?.Designation, e?.Department?.Name, e?.DateOfJoining,
            e?.BasicSalary, // your OWN salary is always visible to you
            e?.Manager == null ? null : $"{e.Manager.FirstName} {e.Manager.LastName}",
            (await _team.MyTeamAsync(MyId)).Count);
    }

    [HttpPut("api/profile")]
    public async Task<IActionResult> Update(UpdateProfileRequest req)
    {
        var u = await _db.Users.Include(x => x.Employee).FirstAsync(x => x.Id == MyId);
        if (u.Employee == null) return BadRequest(new { message = "Your login is not linked to an employee record" });
        var phone = req.Phone?.Trim();
        if (!string.IsNullOrEmpty(phone) && !Regex.IsMatch(phone, @"^[0-9+\-\s()]{6,20}$"))
            return BadRequest(new { message = "Please enter a valid phone number" });
        var old = u.Employee.Phone;
        u.Employee.Phone = string.IsNullOrEmpty(phone) ? null : phone;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Update", "Profile", u.Id, $"Phone {old ?? "–"} → {u.Employee.Phone ?? "–"}");
        return NoContent();
    }

    [HttpPost("api/profile/password")]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest req)
    {
        var u = await _db.Users.FirstAsync(x => x.Id == MyId);
        if (!BCrypt.Net.BCrypt.Verify(req.CurrentPassword, u.PasswordHash))
        {
            await _audit.LogAsync("PasswordFailed", "Profile", u.Id, "Wrong current password when changing password");
            return BadRequest(new { message = "Your current password is not correct" });
        }
        // Password rule: at least 8 characters with a letter and a number.
        if (req.NewPassword.Length < 8 || !req.NewPassword.Any(char.IsLetter) || !req.NewPassword.Any(char.IsDigit))
            return BadRequest(new { message = "The new password needs at least 8 characters, including a letter and a number" });
        if (BCrypt.Net.BCrypt.Verify(req.NewPassword, u.PasswordHash))
            return BadRequest(new { message = "The new password must be different from the current one" });

        u.PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.NewPassword);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("ChangePassword", "Profile", u.Id, "Changed own password");
        return NoContent();
    }

    [HttpPost("api/profile/photo")]
    [RequestSizeLimit(5 * 1024 * 1024)]
    public async Task<IActionResult> UploadPhoto(IFormFile? file)
    {
        if (file == null || file.Length == 0) return BadRequest(new { message = "Please choose a photo" });
        if (file.Length > MaxPhotoBytes) return BadRequest(new { message = "The photo is too large (max 2 MB)" });
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (!PhotoTypes.ContainsKey(ext)) return BadRequest(new { message = "Use a PNG, JPG or WEBP image" });
        if (!DocumentStorage.ContentMatchesExtension(file, ext)) return BadRequest(new { message = "This file is not a real PNG, JPG or WEBP image" });

        var u = await _db.Users.FirstAsync(x => x.Id == MyId);
        var stored = $"{Guid.NewGuid():N}{ext}";
        await using (var stream = System.IO.File.Create(Path.Combine(_avatarFolder, stored)))
            await file.CopyToAsync(stream);
        DeleteFile(u.AvatarFile);
        u.AvatarFile = stored;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Update", "Profile", u.Id, "Changed profile photo");
        return NoContent();
    }

    [HttpDelete("api/profile/photo")]
    public async Task<IActionResult> DeletePhoto()
    {
        var u = await _db.Users.FirstAsync(x => x.Id == MyId);
        DeleteFile(u.AvatarFile);
        u.AvatarFile = null;
        await _db.SaveChangesAsync();
        return NoContent();
    }

    // Profile photos are visible to every logged-in user (chat, org chart, ...).
    [HttpGet("api/users/{id}/avatar")]
    [ResponseCache(Duration = 300, Location = ResponseCacheLocation.Client)]
    public async Task<IActionResult> Avatar(int id)
    {
        var file = await _db.Users.Where(u => u.Id == id).Select(u => u.AvatarFile).FirstOrDefaultAsync();
        if (file == null) return NotFound();
        var path = Path.Combine(_avatarFolder, Path.GetFileName(file));
        if (!System.IO.File.Exists(path)) return NotFound();
        return PhysicalFile(path, PhotoTypes[Path.GetExtension(file)]);
    }

    private void DeleteFile(string? stored)
    {
        if (stored == null) return;
        var path = Path.Combine(_avatarFolder, Path.GetFileName(stored));
        if (System.IO.File.Exists(path)) System.IO.File.Delete(path);
    }
}
