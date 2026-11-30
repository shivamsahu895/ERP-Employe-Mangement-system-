using System.Security.Claims;
using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Models;
using ErpApi.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Controllers;

// Document management: upload, version history, preview/download, delete.
//
// Who sees a document:
//   Company  scope -> everyone with documents.view
//   Employee scope -> that employee (their linked login) + documents.manage
//   Private  scope -> the uploader + documents.manage
// Who changes it (new version, edit details, delete): the uploader or documents.manage.
[ApiController]
[Route("api/documents")]
[HasPermission(Permissions.DocumentsView, Permissions.DocumentsManage)]
public class DocumentsController : ControllerBase
{
    public static readonly string[] Categories =
        { "Policy", "Handbook", "Contract", "Offer Letter", "Payslip", "ID Proof", "Certificate", "Form", "Other" };
    public static readonly string[] Scopes = { "Company", "Employee", "Private" };

    private readonly AppDbContext _db;
    private readonly AuditService _audit;
    private readonly DocumentStorage _storage;
    private readonly PermissionService _permissions;
    private readonly NotificationService _notify;

    public DocumentsController(AppDbContext db, DocumentStorage storage, PermissionService permissions, NotificationService notify, AuditService audit)
    {
        _audit = audit;
        _db = db;
        _storage = storage;
        _permissions = permissions;
        _notify = notify;
    }

    private int MyId => PermissionService.UserId(User);
    private string MyName => User.FindFirstValue("fullName") ?? User.Identity?.Name ?? "Unknown";
    private Task<bool> IsManager() => _permissions.HasAnyAsync(User, Permissions.DocumentsManage);
    private Task<bool> CanUpload() => _permissions.HasAnyAsync(User, Permissions.DocumentsUpload, Permissions.DocumentsManage);
    private Task<int?> MyEmployeeId() => _db.Users.Where(u => u.Id == MyId).Select(u => u.EmployeeId).FirstAsync();

    // Documents this user may see (used by the list AND by every single-document action).
    private IQueryable<Document> Visible(bool manager, int? myEmp) =>
        DocumentAccess.Visible(_db.Documents.Include(d => d.Employee), manager, myEmp, MyId);

    private DocumentDto ToDto(Document d, bool manager)
    {
        var today = DateTime.Today;
        return new DocumentDto(d.Id, d.Title, d.Description, d.Category, d.Scope,
            d.EmployeeId, d.Employee == null ? null : $"{d.Employee.FirstName} {d.Employee.LastName}",
            d.CurrentVersion, d.FileName, d.ContentType, d.SizeBytes,
            d.ExpiryDate, d.ExpiryDate < today, d.ExpiryDate >= today && d.ExpiryDate <= today.AddDays(30),
            d.UploadedById, d.UploadedByName, d.CreatedAt, d.UpdatedAt,
            manager || d.UploadedById == MyId);
    }

    private async Task<(Document? Doc, bool Manager)> Find(int id)
    {
        var manager = await IsManager();
        var doc = await Visible(manager, await MyEmployeeId()).FirstOrDefaultAsync(d => d.Id == id);
        return (doc, manager);
    }

    // GET /api/documents/meta -> categories, scopes, limits (for the upload form)
    [HttpGet("meta")]
    public IActionResult Meta() => Ok(new
    {
        categories = Categories,
        scopes = Scopes,
        maxSizeMb = _storage.MaxBytes / 1024 / 1024,
        allowedExtensions = DocumentStorage.AllowedTypes.Keys
    });

    // GET /api/documents?view=all|company|mine|employees&category=&search=&employeeId=
    [HttpGet]
    public async Task<List<DocumentDto>> GetAll(string? view, string? category, string? search, int? employeeId)
    {
        var manager = await IsManager();
        var myEmp = await MyEmployeeId();
        var me = MyId;
        var q = Visible(manager, myEmp);

        q = view switch
        {
            "company" => q.Where(d => d.Scope == "Company"),
            "mine" => q.Where(d => (d.Scope == "Employee" && myEmp != null && d.EmployeeId == myEmp) || (d.Scope == "Private" && d.UploadedById == me)),
            "employees" when manager => q.Where(d => d.Scope == "Employee"),
            _ => q
        };
        if (!string.IsNullOrEmpty(category)) q = q.Where(d => d.Category == category);
        if (employeeId.HasValue) q = q.Where(d => d.EmployeeId == employeeId);
        if (!string.IsNullOrWhiteSpace(search))
            q = q.Where(d => d.Title.Contains(search) || d.FileName.Contains(search) || (d.Description != null && d.Description.Contains(search)));

        var list = await q.OrderByDescending(d => d.UpdatedAt).Take(500).ToListAsync();
        return list.Select(d => ToDto(d, manager)).ToList();
    }

    // GET /api/documents/5 -> details + version history
    [HttpGet("{id}")]
    public async Task<ActionResult<DocumentDetailDto>> GetOne(int id)
    {
        var (doc, manager) = await Find(id);
        if (doc == null) return NotFound();
        var versions = await _db.DocumentVersions.Where(v => v.DocumentId == id).OrderByDescending(v => v.Version)
            .Select(v => new DocumentVersionDto(v.Version, v.FileName, v.ContentType, v.SizeBytes, v.Note, v.UploadedByName, v.UploadedAt))
            .ToListAsync();
        return new DocumentDetailDto(ToDto(doc, manager), versions);
    }

    // GET /api/documents/5/file?version=2&inline=true -> the file itself (preview or download)
    [HttpGet("{id}/file")]
    public async Task<IActionResult> Download(int id, int? version, bool inline = false)
    {
        var (doc, _) = await Find(id);
        if (doc == null) return NotFound();

        string stored = doc.StoredName, name = doc.FileName, type = doc.ContentType;
        if (version.HasValue && version != doc.CurrentVersion)
        {
            var v = await _db.DocumentVersions.FirstOrDefaultAsync(x => x.DocumentId == id && x.Version == version);
            if (v == null) return NotFound();
            (stored, name, type) = (v.StoredName, v.FileName, v.ContentType);
        }
        if (!_storage.Exists(stored)) return NotFound(new { message = "The file is missing on the server" });

        if (inline)
        {
            // "inline" lets the browser show PDFs / images instead of downloading them.
            Response.Headers["Content-Disposition"] = $"inline; filename=\"{Uri.EscapeDataString(name)}\"";
            return PhysicalFile(_storage.PathOf(stored), type, enableRangeProcessing: true);
        }
        return PhysicalFile(_storage.PathOf(stored), type, name, enableRangeProcessing: true);
    }

    // POST /api/documents   (multipart/form-data: File, Title, Description, Category, Scope, EmployeeId, ExpiryDate)
    [HttpPost]
    [RequestSizeLimit(30 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 30 * 1024 * 1024)]
    public async Task<IActionResult> Upload([FromForm] UploadDocumentForm form)
    {
        if (_storage.Validate(form.File) is { } bad) return BadRequest(new { message = bad });
        if (!Categories.Contains(form.Category)) return BadRequest(new { message = "Unknown category" });
        if (!Scopes.Contains(form.Scope)) return BadRequest(new { message = "Scope must be Company, Employee or Private" });

        var manager = await IsManager();
        var myEmp = await MyEmployeeId();
        int? employeeId = null;

        switch (form.Scope)
        {
            case "Company":
                if (!manager) return StatusCode(403, new { message = "Only document managers can publish company documents" });
                break;
            case "Employee":
                employeeId = form.EmployeeId ?? myEmp;
                if (employeeId == null) return BadRequest(new { message = "Choose the employee this document belongs to" });
                if (!await _db.Employees.AnyAsync(e => e.Id == employeeId)) return BadRequest(new { message = "Employee does not exist" });
                if (employeeId != myEmp && !manager) return StatusCode(403, new { message = "You can only upload documents for yourself" });
                if (employeeId == myEmp && !await CanUpload()) return Forbid();
                break;
            case "Private":
                if (!await CanUpload()) return Forbid();
                break;
        }

        var (stored, type) = await _storage.SaveAsync(form.File!);
        var doc = new Document
        {
            Title = form.Title.Trim(),
            Description = form.Description?.Trim(),
            Category = form.Category,
            Scope = form.Scope,
            EmployeeId = employeeId,
            FileName = Path.GetFileName(form.File!.FileName),
            StoredName = stored,
            ContentType = type,
            SizeBytes = form.File.Length,
            ExpiryDate = form.ExpiryDate?.Date,
            UploadedById = MyId,
            UploadedByName = MyName,
        };
        doc.Versions.Add(new DocumentVersion
        {
            Version = 1, FileName = doc.FileName, StoredName = stored, ContentType = type, SizeBytes = doc.SizeBytes,
            Note = "First upload", UploadedById = MyId, UploadedByName = MyName
        });
        _db.Documents.Add(doc);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Upload", "Document", doc.Id, $"{doc.Title} ({doc.Category}, {doc.Scope}) – {doc.FileName}");

        // Tell the people who should know.
        if (doc.Scope == "Company")
            await _notify.NotifyAllAsync("📄 New company document", $"{doc.Title} ({doc.Category}) was published by {MyName}", "document", $"/documents?open={doc.Id}", Permissions.DocumentsView);
        else if (doc.Scope == "Employee" && employeeId != myEmp)
        {
            var owners = await _db.Users.Where(u => u.EmployeeId == employeeId && u.IsActive).Select(u => u.Id).ToListAsync();
            await _notify.NotifyUsersAsync(owners, "📄 New document for you", $"{MyName} added \"{doc.Title}\" ({doc.Category}) to your files", "document", $"/documents?open={doc.Id}");
        }
        return Ok(new { id = doc.Id });
    }

    // POST /api/documents/5/versions   (multipart: File, Note) -> upload a newer file, keep the old one
    [HttpPost("{id}/versions")]
    [RequestSizeLimit(30 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 30 * 1024 * 1024)]
    public async Task<IActionResult> NewVersion(int id, [FromForm] NewVersionForm form)
    {
        var (doc, manager) = await Find(id);
        if (doc == null) return NotFound();
        if (!manager && !(doc.UploadedById == MyId && await CanUpload())) return Forbid();
        if (_storage.Validate(form.File) is { } bad) return BadRequest(new { message = bad });

        var (stored, type) = await _storage.SaveAsync(form.File!);
        doc.CurrentVersion++;
        doc.FileName = Path.GetFileName(form.File!.FileName);
        doc.StoredName = stored;
        doc.ContentType = type;
        doc.SizeBytes = form.File.Length;
        doc.UpdatedAt = DateTime.UtcNow;
        _db.DocumentVersions.Add(new DocumentVersion
        {
            DocumentId = id, Version = doc.CurrentVersion, FileName = doc.FileName, StoredName = stored, ContentType = type,
            SizeBytes = doc.SizeBytes, Note = form.Note?.Trim(), UploadedById = MyId, UploadedByName = MyName
        });
        await _db.SaveChangesAsync();
        await _audit.LogAsync("NewVersion", "Document", doc.Id, $"{doc.Title} → version {doc.CurrentVersion} ({doc.FileName})");

        if (doc.Scope == "Company")
            await _notify.NotifyAllAsync("📄 Document updated", $"{doc.Title} – version {doc.CurrentVersion}{(string.IsNullOrWhiteSpace(form.Note) ? "" : $": {form.Note}")}", "document", $"/documents?open={doc.Id}", Permissions.DocumentsView);
        return Ok(new { version = doc.CurrentVersion });
    }

    // PUT /api/documents/5 -> edit title / description / category / expiry
    [HttpPut("{id}")]
    public async Task<IActionResult> Update(int id, UpdateDocumentRequest req)
    {
        var (doc, manager) = await Find(id);
        if (doc == null) return NotFound();
        if (!manager && doc.UploadedById != MyId) return Forbid();
        if (!Categories.Contains(req.Category)) return BadRequest(new { message = "Unknown category" });

        if (doc.ExpiryDate != req.ExpiryDate?.Date) doc.ExpiryReminderSent = false; // new date -> remind again
        doc.Title = req.Title.Trim();
        doc.Description = req.Description?.Trim();
        doc.Category = req.Category;
        doc.ExpiryDate = req.ExpiryDate?.Date;
        doc.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Update", "Document", doc.Id, $"{doc.Title} ({doc.Category})");
        return NoContent();
    }

    // DELETE /api/documents/5 -> removes the document, all its versions and their files
    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(int id)
    {
        var (doc, manager) = await Find(id);
        if (doc == null) return NotFound();
        if (!manager && doc.UploadedById != MyId) return Forbid();

        var versions = await _db.DocumentVersions.Where(v => v.DocumentId == id).ToListAsync();
        _db.DocumentVersions.RemoveRange(versions);
        _db.Documents.Remove(doc);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Delete", "Document", id, $"{doc.Title} – {versions.Count} version(s)");
        foreach (var v in versions) _storage.Delete(v.StoredName); // files go after the database rows are gone
        return NoContent();
    }
}
