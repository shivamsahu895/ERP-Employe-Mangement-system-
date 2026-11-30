using System.ComponentModel.DataAnnotations;

namespace ErpApi.DTOs;

// DTO = Data Transfer Object. The shape of data sent to / received from the API.
// We use DTOs so we never expose database classes (like password hashes) directly.

public record LoginRequest([Required] string Username, [Required] string Password);
public record LoginResponse(string Token, int Id, string Username, string FullName, string Role, IEnumerable<string> Permissions);

// GET /api/auth/me - who am I and what may I do (used to refresh the menu after rights change)
public record MeResponse(int Id, string Username, string FullName, string Role, IEnumerable<string> Permissions,
    int? EmployeeId = null, bool IsManager = false, bool HasAvatar = false);

// ---------- Admin panel: users ----------
public record UserDto(int Id, string Username, string FullName, string Role, bool IsActive, DateTime CreatedAt,
    int PermissionCount,        // effective rights (role + extra)
    int ExtraPermissionCount,   // rights given to this user on top of the role
    int? EmployeeId, string? EmployeeName);

// ---------- Admin panel: rights ----------
// RolePermissions come from the user's role (read-only here); ExtraPermissions are given to this user only.
public record UserPermissionsDto(int UserId, string FullName, string Role, bool IsAdmin, List<string> RolePermissions, List<string> ExtraPermissions);
public record UpdatePermissionsRequest([Required] List<string> Permissions);

public record CreateUserRequest(
    [Required, MinLength(3), MaxLength(50)] string Username,
    [Required, MaxLength(100)] string FullName,
    [Required, MinLength(6)] string Password,
    [Required] string Role,
    int? EmployeeId);

public record UpdateUserRequest([Required, MaxLength(100)] string FullName, [Required] string Role, bool IsActive, int? EmployeeId);
public record ResetPasswordRequest([Required, MinLength(6)] string NewPassword);

// ---------- Notifications & chat ----------
public record NotificationDto(int Id, string Title, string Message, string Type, string? Link, bool IsRead, DateTime CreatedAt);
public record NotificationList(int UnreadCount, List<NotificationDto> Items);
public record AnnouncementRequest([Required, MaxLength(100)] string Title, [Required, MaxLength(500)] string Message);

public record ChatMessageDto(int Id, int SenderId, string SenderName, string Text, DateTime SentAt);
public record OnlineUser(int Id, string FullName, string Role);

public class DepartmentDto
{
    public int Id { get; set; }
    [Required, MaxLength(100)] public string Name { get; set; } = string.Empty;
    [MaxLength(300)] public string? Description { get; set; }
    public int EmployeeCount { get; set; }
}

public class EmployeeDto
{
    public int Id { get; set; }
    [Required, MaxLength(100)] public string FirstName { get; set; } = string.Empty;
    [Required, MaxLength(100)] public string LastName { get; set; } = string.Empty;
    [Required, EmailAddress] public string Email { get; set; } = string.Empty;
    [MaxLength(20)] public string? Phone { get; set; }
    [Required, MaxLength(100)] public string Designation { get; set; } = string.Empty;
    public DateTime DateOfJoining { get; set; }
    // null when the user is not allowed to see salaries ("employees.salary" right)
    [Range(0, 100000000)] public decimal? BasicSalary { get; set; }
    public string Status { get; set; } = "Active";
    public int DepartmentId { get; set; }
    public string? DepartmentName { get; set; }
    public int? ManagerId { get; set; }           // "reports to" (another employee)
    public string? ManagerName { get; set; }
}

public class AttendanceDto
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public string? EmployeeName { get; set; }
    public DateTime Date { get; set; }
    [Required] public string Status { get; set; } = "Present";
    public TimeSpan? CheckIn { get; set; }
    public TimeSpan? CheckOut { get; set; }
    public bool IsLate { get; set; }
    public string? Source { get; set; }        // "Self" (clocked in) or "HR"
    public string? HolidayName { get; set; }   // set when the date is a company holiday
}

public class SalaryDto
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public string? EmployeeName { get; set; }
    public int Month { get; set; }
    public int Year { get; set; }
    public decimal BasicSalary { get; set; }
    public decimal Allowances { get; set; }
    public decimal Deductions { get; set; }
    public decimal NetSalary { get; set; }
    public string PaymentStatus { get; set; } = "Pending";
    public DateTime? PaidOn { get; set; }
}

public record GenerateSalaryRequest(int Month, int Year);

public record DashboardSummary(
    int TotalEmployees,
    int TotalDepartments,
    int PresentToday,
    int AbsentToday,
    decimal? PayrollThisMonth,      // null when the user has no "salary.view" right
    List<DepartmentCount> EmployeesByDepartment,
    int OnLeaveToday,
    int? PendingLeaveApprovals,   // null without "leave.approve"
    int? MyOpenTasks,             // null without "tasks.view"
    int? MyOverdueTasks);

public record DepartmentCount(string Department, int Count);
