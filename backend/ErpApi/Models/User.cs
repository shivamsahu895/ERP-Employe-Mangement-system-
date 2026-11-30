namespace ErpApi.Models;

// A person who can log in to the system.
public class User
{
    public int Id { get; set; }
    public string Username { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;     // shown in the greeting, chat, etc.
    public string PasswordHash { get; set; } = string.Empty; // never store plain passwords!
    public string Role { get; set; } = "Employee";           // name of a row in the Roles table
    public int? EmployeeId { get; set; }                     // the employee record of this person (for "my leave")
    public Employee? Employee { get; set; }
    public string? AvatarFile { get; set; }                  // profile photo file name in Storage/avatars (null = initials)
    public bool IsActive { get; set; } = true;               // inactive users cannot log in
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    // Screen/action rights chosen by the admin (see Authorization/Permissions.cs).
    public List<UserPermission> Permissions { get; set; } = new();
}
