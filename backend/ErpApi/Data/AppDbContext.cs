using ErpApi.Models;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Data;

// DbContext = the bridge between C# classes and SQL Server tables.
public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    // Each DbSet becomes a table.
    public DbSet<User> Users => Set<User>();
    public DbSet<Department> Departments => Set<Department>();
    public DbSet<Employee> Employees => Set<Employee>();
    public DbSet<Attendance> Attendances => Set<Attendance>();
    public DbSet<Salary> Salaries => Set<Salary>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<ChatMessage> ChatMessages => Set<ChatMessage>();
    public DbSet<UserPermission> UserPermissions => Set<UserPermission>();
    public DbSet<Role> Roles => Set<Role>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<LeaveType> LeaveTypes => Set<LeaveType>();
    public DbSet<LeaveRequest> LeaveRequests => Set<LeaveRequest>();
    public DbSet<TaskItem> Tasks => Set<TaskItem>();
    public DbSet<TaskComment> TaskComments => Set<TaskComment>();
    public DbSet<Document> Documents => Set<Document>();
    public DbSet<DocumentVersion> DocumentVersions => Set<DocumentVersion>();
    public DbSet<SystemSetting> SystemSettings => Set<SystemSetting>();
    public DbSet<Holiday> Holidays => Set<Holiday>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<User>().HasIndex(u => u.Username).IsUnique();
        b.Entity<Department>().HasIndex(d => d.Name).IsUnique();
        b.Entity<Employee>().HasIndex(e => e.Email).IsUnique();

        // One attendance row per employee per day.
        b.Entity<Attendance>().HasIndex(a => new { a.EmployeeId, a.Date }).IsUnique();
        // One salary row per employee per month.
        b.Entity<Salary>().HasIndex(s => new { s.EmployeeId, s.Month, s.Year }).IsUnique();

        // Money columns need an explicit precision.
        b.Entity<Employee>().Property(e => e.BasicSalary).HasPrecision(18, 2);
        foreach (var p in new[] { "BasicSalary", "Allowances", "Deductions", "NetSalary" })
            b.Entity<Salary>().Property(p).HasPrecision(18, 2);

        // Deleting a department that still has employees is blocked.
        b.Entity<Employee>().HasOne(e => e.Department).WithMany(d => d.Employees)
            .HasForeignKey(e => e.DepartmentId).OnDelete(DeleteBehavior.Restrict);

        // Fast lookup of "my unread notifications" and "latest chat messages".
        b.Entity<Notification>().HasIndex(n => new { n.UserId, n.IsRead });
        b.Entity<ChatMessage>().HasIndex(m => m.SentAt);
        b.Entity<ChatMessage>().Property(m => m.Text).HasMaxLength(1000);
        // A user can have each right only once.
        b.Entity<UserPermission>().HasIndex(p => new { p.UserId, p.Permission }).IsUnique();
        b.Entity<UserPermission>().Property(p => p.Permission).HasMaxLength(100);

        // Deleting a user also deletes their notifications, chat messages and rights (cascade is the default).

        // ---------- Roles ----------
        b.Entity<Role>().HasIndex(r => r.Name).IsUnique();
        b.Entity<Role>().Property(r => r.Name).HasMaxLength(50);
        b.Entity<RolePermission>().HasIndex(p => new { p.RoleId, p.Permission }).IsUnique();
        b.Entity<RolePermission>().Property(p => p.Permission).HasMaxLength(100);

        // A user can be linked to at most one employee record (and each employee to one user).
        // If the employee is deleted, the user stays but loses the link.
        b.Entity<User>().HasIndex(u => u.EmployeeId).IsUnique();
        b.Entity<User>().HasOne(u => u.Employee).WithMany()
            .HasForeignKey(u => u.EmployeeId).OnDelete(DeleteBehavior.SetNull);

        // ---------- Leave ----------
        b.Entity<LeaveType>().HasIndex(t => t.Name).IsUnique();
        b.Entity<LeaveType>().Property(t => t.DaysPerYear).HasPrecision(5, 1);
        b.Entity<LeaveRequest>().Property(r => r.Days).HasPrecision(5, 1);
        b.Entity<LeaveRequest>().HasIndex(r => new { r.EmployeeId, r.StartDate });
        b.Entity<LeaveRequest>().HasOne(r => r.LeaveType).WithMany()
            .HasForeignKey(r => r.LeaveTypeId).OnDelete(DeleteBehavior.Restrict); // can't delete a used type

        // ---------- Tasks ----------
        // Two links to Users (assignee + creator). SQL Server forbids two cascade paths to the same
        // table, so both are "NoAction" and UsersController cleans up when a user is deleted.
        b.Entity<TaskItem>().HasOne(t => t.Assignee).WithMany()
            .HasForeignKey(t => t.AssigneeId).OnDelete(DeleteBehavior.NoAction);
        b.Entity<TaskItem>().HasOne(t => t.CreatedBy).WithMany()
            .HasForeignKey(t => t.CreatedById).OnDelete(DeleteBehavior.NoAction);
        b.Entity<TaskItem>().Property(t => t.Title).HasMaxLength(200);
        b.Entity<TaskItem>().HasIndex(t => new { t.Status, t.DueDate });
        b.Entity<TaskComment>().HasOne(c => c.User).WithMany()
            .HasForeignKey(c => c.UserId).OnDelete(DeleteBehavior.NoAction);
        b.Entity<TaskComment>().Property(c => c.Text).HasMaxLength(2000);

        // ---------- Documents ----------
        b.Entity<Document>().Property(d => d.Title).HasMaxLength(200);
        b.Entity<Document>().Property(d => d.Category).HasMaxLength(50);
        b.Entity<Document>().Property(d => d.Scope).HasMaxLength(20);
        b.Entity<Document>().HasIndex(d => new { d.Scope, d.EmployeeId });
        // Deleting an employee keeps their documents but removes the link (HR decides what to do with them).
        b.Entity<Document>().HasOne(d => d.Employee).WithMany()
            .HasForeignKey(d => d.EmployeeId).OnDelete(DeleteBehavior.SetNull);
        b.Entity<DocumentVersion>().HasIndex(v => new { v.DocumentId, v.Version }).IsUnique();

        b.Entity<SystemSetting>().HasKey(s => s.Key);
        b.Entity<SystemSetting>().Property(s => s.Key).HasMaxLength(100);

        // ---------- Holidays, org chart, audit ----------
        b.Entity<Holiday>().HasIndex(h => h.Date).IsUnique();
        b.Entity<Holiday>().Property(h => h.Name).HasMaxLength(100);

        // Employee -> Manager (another Employee). NoAction: when a manager is deleted,
        // EmployeesController moves their reports up to the next manager first.
        b.Entity<Employee>().HasOne(e => e.Manager).WithMany()
            .HasForeignKey(e => e.ManagerId).OnDelete(DeleteBehavior.NoAction);

        b.Entity<Attendance>().Property(a => a.Source).HasMaxLength(10);

        b.Entity<AuditLog>().HasIndex(a => a.At);
        b.Entity<AuditLog>().HasIndex(a => new { a.Entity, a.EntityId });
        b.Entity<AuditLog>().Property(a => a.Action).HasMaxLength(30);
        b.Entity<AuditLog>().Property(a => a.Entity).HasMaxLength(30);
        b.Entity<AuditLog>().Property(a => a.EntityId).HasMaxLength(50);
        b.Entity<AuditLog>().Property(a => a.Summary).HasMaxLength(1000);
        b.Entity<AuditLog>().Property(a => a.IpAddress).HasMaxLength(64);
    }
}
