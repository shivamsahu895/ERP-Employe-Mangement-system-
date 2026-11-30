namespace ErpApi.Models;

// A role = a named bundle of rights, e.g. "HR" or a custom "Accountant".
// Every user has one role (User.Role holds the role's Name).
// A user's rights = their role's rights + any extra rights given to that user only.
public class Role
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public bool IsSystem { get; set; }          // "Admin": cannot be renamed, limited or deleted
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public List<RolePermission> Permissions { get; set; } = new();
}

public class RolePermission
{
    public int Id { get; set; }
    public int RoleId { get; set; }
    public Role? Role { get; set; }
    public string Permission { get; set; } = string.Empty;
}
