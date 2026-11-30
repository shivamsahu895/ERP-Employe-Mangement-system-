using System.ComponentModel.DataAnnotations;

namespace ErpApi.DTOs;

// ================= Roles =================
public record RoleDto(int Id, string Name, string? Description, bool IsSystem, int UserCount, List<string> Permissions);
public record SaveRoleRequest(
    [Required, MinLength(2), MaxLength(50)] string Name,
    [MaxLength(200)] string? Description,
    [Required] List<string> Permissions);

// ================= Leave =================
public record LeaveTypeDto(int Id, string Name, decimal DaysPerYear, bool IsPaid, bool IsActive);
public record SaveLeaveTypeRequest(
    [Required, MaxLength(50)] string Name,
    [Range(0, 365)] decimal DaysPerYear,
    bool IsPaid,
    bool IsActive);

// Balance of one leave type for one employee in one year.
public record LeaveBalanceDto(int LeaveTypeId, string LeaveType, bool IsPaid, decimal Allowed, decimal Used, decimal Pending, decimal? Remaining);

public record LeaveRequestDto(
    int Id, int EmployeeId, string EmployeeName, string? Department,
    int LeaveTypeId, string LeaveType, bool IsPaid,
    DateTime StartDate, DateTime EndDate, bool IsHalfDay, decimal Days, string? Reason,
    string Status, string AppliedByName, DateTime AppliedAt,
    string? ReviewedByName, DateTime? ReviewedAt, string? ReviewComment);

public record ApplyLeaveRequest(
    int? EmployeeId,                // empty = for myself; someone else needs "leave.manage"
    [Required] int LeaveTypeId,
    [Required] DateTime StartDate,
    [Required] DateTime EndDate,
    bool IsHalfDay,
    [MaxLength(500)] string? Reason);

public record ReviewLeaveRequest([MaxLength(500)] string? Comment);

public record MyLeaveDto(bool Linked, string? EmployeeName, int Year, List<LeaveBalanceDto> Balances, List<LeaveRequestDto> Requests);

// ================= Tasks =================
public record TaskDto(
    int Id, string Title, string? Description, string Priority, string Status, DateTime? DueDate,
    int? AssigneeId, string? AssigneeName, int CreatedById, string CreatedByName,
    DateTime CreatedAt, DateTime UpdatedAt, DateTime? CompletedAt, bool IsOverdue, int CommentCount);

public record TaskCommentDto(int Id, int UserId, string UserName, string Text, DateTime CreatedAt);
public record TaskDetailDto(TaskDto Task, List<TaskCommentDto> Comments, bool CanEdit, bool CanDelete);

public record SaveTaskRequest(
    [Required, MaxLength(200)] string Title,
    [MaxLength(4000)] string? Description,
    [Required] string Priority,
    string? Status,
    DateTime? DueDate,
    int? AssigneeId);

public record ChangeTaskStatusRequest([Required] string Status);
public record AddCommentRequest([Required, MaxLength(2000)] string Text);
public record UserOption(int Id, string FullName, string Role);

// ================= Documents =================
public record DocumentDto(
    int Id, string Title, string? Description, string Category, string Scope,
    int? EmployeeId, string? EmployeeName,
    int CurrentVersion, string FileName, string ContentType, long SizeBytes,
    DateTime? ExpiryDate, bool IsExpired, bool ExpiresSoon,
    int UploadedById, string UploadedByName, DateTime CreatedAt, DateTime UpdatedAt,
    bool CanEdit);

public record DocumentVersionDto(int Version, string FileName, string ContentType, long SizeBytes, string? Note, string UploadedByName, DateTime UploadedAt);
public record DocumentDetailDto(DocumentDto Document, List<DocumentVersionDto> Versions);

// Upload form (multipart/form-data): the file + these fields.
public class UploadDocumentForm
{
    [Required, MaxLength(200)] public string Title { get; set; } = string.Empty;
    [MaxLength(1000)] public string? Description { get; set; }
    [Required] public string Category { get; set; } = "Other";
    [Required] public string Scope { get; set; } = "Company";
    public int? EmployeeId { get; set; }
    public DateTime? ExpiryDate { get; set; }
    [Required] public IFormFile? File { get; set; }
}

public class NewVersionForm
{
    [MaxLength(300)] public string? Note { get; set; }
    [Required] public IFormFile? File { get; set; }
}

public record UpdateDocumentRequest(
    [Required, MaxLength(200)] string Title,
    [MaxLength(1000)] string? Description,
    [Required] string Category,
    DateTime? ExpiryDate);

// ================= AI assistant =================
public record AiChatMessage([Required] string Role, [Required, MaxLength(8000)] string Content);
public record AiChatRequest([Required] List<AiChatMessage> Messages, [MaxLength(200)] string? Page);
public record AiChatResponse(string Reply, List<string> ToolsUsed, string Model);
public record AiDocumentRequest([MaxLength(1000)] string? Question);
public record AiStatus(bool Configured, string Model, bool CanUse);

// ================= Notifications page =================
public record NotificationPage(int Total, int UnreadCount, List<NotificationDto> Items);

// ================= Profile (self-service) =================
public record ProfileDto(
    int Id, string Username, string FullName, string Role, bool HasAvatar, DateTime CreatedAt,
    int? EmployeeId, string? Email, string? Phone, string? Designation, string? Department,
    DateTime? DateOfJoining, decimal? BasicSalary, string? ManagerName, int TeamSize);
public record UpdateProfileRequest([MaxLength(20)] string? Phone);
public record ChangePasswordRequest([Required] string CurrentPassword, [Required, MinLength(8), MaxLength(100)] string NewPassword);

// ================= Holidays =================
public record HolidayDto(int Id, DateTime Date, string Name, bool IsOptional);
public record SaveHolidayRequest([Required] DateTime Date, [Required, MaxLength(100)] string Name, bool IsOptional);

// ================= Clock-in / my attendance =================
public record TodayAttendanceDto(
    bool Linked, DateTime Date, bool IsWorkingDay, string? HolidayName, bool OnLeave,
    TimeSpan? CheckIn, TimeSpan? CheckOut, string? Status, bool IsLate, double? HoursWorked, string WorkStart);
public record MyAttendanceDay(DateTime Date, string Status, TimeSpan? CheckIn, TimeSpan? CheckOut, double? Hours, bool IsLate, string Source);
public record MyAttendanceDto(int Month, int Year, List<MyAttendanceDay> Days, int Present, int Absent, int Leave, int HalfDay, int Late, double TotalHours);

// ================= Payslips =================
public record PayslipDto(int SalaryId, int Month, int Year, decimal BasicSalary, decimal Allowances, decimal Deductions, decimal NetSalary, string PaymentStatus, DateTime? PaidOn);

// ================= Org chart =================
public record OrgNodeDto(int Id, string Name, string Designation, string Department, int? ManagerId, int? UserId, bool HasAvatar, string Status);

// ================= Audit =================
public record AuditDto(long Id, DateTime At, int? UserId, string UserName, string Action, string Entity, string? EntityId, string Summary, string? IpAddress);
public record AuditPage(int Total, List<AuditDto> Items);

// ================= Global search =================
public record SearchHit(string Type, string Title, string? Subtitle, string Link);
