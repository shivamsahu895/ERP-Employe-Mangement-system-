namespace ErpApi.Services;

// Saves uploaded files on the server's disk and reads them back.
// Security rules:
//  • Files are saved under a RANDOM name (GUID) – never the user's file name – so nobody can
//    overwrite another file or use tricks like "..\..\appsettings.json".
//  • The folder is NOT inside wwwroot, so files can't be opened by URL; they are only served
//    through DocumentsController after the user's rights are checked.
//  • Only known file types and a maximum size are accepted.
public class DocumentStorage
{
    // Allowed extensions and the content type we send back when downloading.
    public static readonly Dictionary<string, string> AllowedTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".pdf"] = "application/pdf",
        [".png"] = "image/png",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".webp"] = "image/webp",
        [".txt"] = "text/plain",
        [".csv"] = "text/csv",
        [".md"] = "text/markdown",
        [".docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        [".xlsx"] = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        [".pptx"] = "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    };

    public long MaxBytes { get; }
    private readonly string _root;

    public DocumentStorage(IConfiguration config, IWebHostEnvironment env)
    {
        var folder = config["Documents:StoragePath"] ?? "Storage/documents";
        _root = Path.IsPathRooted(folder) ? folder : Path.Combine(env.ContentRootPath, folder);
        Directory.CreateDirectory(_root);
        MaxBytes = (config.GetValue<int?>("Documents:MaxSizeMb") ?? 10) * 1024L * 1024L;
    }

    // Returns an error message, or null when the file is acceptable.
    public string? Validate(IFormFile? file)
    {
        if (file == null || file.Length == 0) return "Please choose a file";
        if (file.Length > MaxBytes) return $"The file is too large (max {MaxBytes / 1024 / 1024} MB)";
        var ext = Path.GetExtension(file.FileName);
        if (!AllowedTypes.ContainsKey(ext))
            return "This file type is not allowed. Allowed: " + string.Join(", ", AllowedTypes.Keys);
        if (!ContentMatchesExtension(file, ext))
            return $"The file content does not match a real {ext.TrimStart('.').ToUpperInvariant()} file";
        return null;
    }

    // Checks the first bytes ("magic numbers") of the file, so a renamed file
    // (e.g. a program called "invoice.pdf") is rejected. Used for documents AND profile photos.
    public static bool ContentMatchesExtension(IFormFile file, string extension)
    {
        var head = new byte[8192];
        int read;
        using (var s = file.OpenReadStream()) read = s.Read(head, 0, head.Length);
        bool StartsWith(params byte[] sig) => read >= sig.Length && sig.Select((b, i) => head[i] == b).All(x => x);

        switch (extension.ToLowerInvariant())
        {
            case ".pdf": return StartsWith(0x25, 0x50, 0x44, 0x46, 0x2D);                       // "%PDF-"
            case ".png": return StartsWith(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A);
            case ".jpg":
            case ".jpeg": return StartsWith(0xFF, 0xD8, 0xFF);
            case ".webp": return StartsWith(0x52, 0x49, 0x46, 0x46)                               // "RIFF"
                                 && read >= 12 && head[8] == 0x57 && head[9] == 0x45 && head[10] == 0x42 && head[11] == 0x50; // "WEBP"
            case ".docx":
            case ".xlsx":
            case ".pptx": return StartsWith(0x50, 0x4B, 0x03, 0x04);                            // ZIP ("PK")
            case ".txt":
            case ".csv":
            case ".md": return !head.Take(read).Contains((byte)0);                              // text files have no NUL bytes
            default: return false;
        }
    }

    // Saves the upload and returns (storedName, contentType).
    public async Task<(string StoredName, string ContentType)> SaveAsync(IFormFile file)
    {
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        var stored = $"{Guid.NewGuid():N}{ext}";
        await using var stream = File.Create(Path.Combine(_root, stored));
        await file.CopyToAsync(stream);
        return (stored, AllowedTypes[ext]);
    }

    public string PathOf(string storedName)
    {
        // Path.GetFileName strips any folder parts, so a stored name can never point outside _root.
        return Path.Combine(_root, Path.GetFileName(storedName));
    }

    public bool Exists(string storedName) => File.Exists(PathOf(storedName));

    public void Delete(string storedName)
    {
        var path = PathOf(storedName);
        if (File.Exists(path)) File.Delete(path);
    }
}
