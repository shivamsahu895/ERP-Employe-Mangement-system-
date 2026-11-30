namespace ErpApi.Models;

// One right given to one user, e.g. (UserId 5, "employees.edit").
// A user's rights = all their rows in this table. Admins don't need rows: they have every right.
public class UserPermission
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User? User { get; set; }
    public string Permission { get; set; } = string.Empty;
}
