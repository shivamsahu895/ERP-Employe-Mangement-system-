namespace ErpApi.Models;

// One document (policy, contract, ID proof, certificate...). The file itself is stored on disk;
// this row holds the details. Every upload of a new file creates a DocumentVersion, so old
// versions are never lost.
public class Document
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Category { get; set; } = "Other";

    // Who may see it:
    //   "Company"  -> everyone with documents.view (policies, handbooks, forms)
    //   "Employee" -> that employee + document managers (contracts, ID proofs, payslips)
    //   "Private"  -> only the person who uploaded it + document managers
    public string Scope { get; set; } = "Company";
    public int? EmployeeId { get; set; }
    public Employee? Employee { get; set; }

    // The CURRENT version (copied here so lists don't need to look at the version table).
    public int CurrentVersion { get; set; } = 1;
    public string FileName { get; set; } = string.Empty;      // original name, e.g. "contract.pdf"
    public string StoredName { get; set; } = string.Empty;    // random name on disk, e.g. "4f1c...e2.pdf"
    public string ContentType { get; set; } = "application/octet-stream";
    public long SizeBytes { get; set; }

    public DateTime? ExpiryDate { get; set; }                  // e.g. passport / contract end
    public bool ExpiryReminderSent { get; set; }

    // Plain values (no foreign key) so the history survives if the user is deleted.
    public int UploadedById { get; set; }
    public string UploadedByName { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public List<DocumentVersion> Versions { get; set; } = new();
}

public class DocumentVersion
{
    public int Id { get; set; }
    public int DocumentId { get; set; }
    public Document? Document { get; set; }
    public int Version { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string StoredName { get; set; } = string.Empty;
    public string ContentType { get; set; } = "application/octet-stream";
    public long SizeBytes { get; set; }
    public string? Note { get; set; }                          // "what changed"
    public int UploadedById { get; set; }
    public string UploadedByName { get; set; } = string.Empty;
    public DateTime UploadedAt { get; set; } = DateTime.UtcNow;
}
