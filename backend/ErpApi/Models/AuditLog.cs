namespace ErpApi.Models;

// One line in the audit log: WHO did WHAT to WHICH record, WHEN, from WHERE.
// Rows are only ever added – never changed or deleted by the app.
public class AuditLog
{
    public long Id { get; set; }
    public DateTime At { get; set; } = DateTime.UtcNow;
    public int? UserId { get; set; }                  // null for failed logins of unknown users
    public string UserName { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty;   // Create, Update, Delete, Login, LoginFailed, Approve, ...
    public string Entity { get; set; } = string.Empty;   // Employee, User, Role, Salary, Leave, Document, ...
    public string? EntityId { get; set; }
    public string Summary { get; set; } = string.Empty;  // human-readable, e.g. "Salary 50,000 → 55,000"
    public string? IpAddress { get; set; }
}
