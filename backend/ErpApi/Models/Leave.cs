namespace ErpApi.Models;

// A kind of leave with a yearly allowance, e.g. Casual 12 days, Sick 10 days.
public class LeaveType
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public decimal DaysPerYear { get; set; }     // 0 + IsPaid=false = unlimited unpaid leave
    public bool IsPaid { get; set; } = true;     // unpaid leave is deducted from salary
    public bool IsActive { get; set; } = true;
}

// One leave application by (or for) one employee.
public class LeaveRequest
{
    public int Id { get; set; }

    public int EmployeeId { get; set; }
    public Employee? Employee { get; set; }

    public int LeaveTypeId { get; set; }
    public LeaveType? LeaveType { get; set; }

    public DateTime StartDate { get; set; }
    public DateTime EndDate { get; set; }
    public bool IsHalfDay { get; set; }          // only allowed when StartDate == EndDate
    public decimal Days { get; set; }            // working days (Mon–Fri); 0.5 for a half day
    public string? Reason { get; set; }

    public string Status { get; set; } = "Pending"; // Pending / Approved / Rejected / Cancelled

    // Who did what. Stored as plain values (no foreign keys) so deleting a user keeps the history.
    public int AppliedByUserId { get; set; }
    public string AppliedByName { get; set; } = string.Empty;
    public DateTime AppliedAt { get; set; } = DateTime.UtcNow;
    public int? ReviewedByUserId { get; set; }
    public string? ReviewedByName { get; set; }
    public DateTime? ReviewedAt { get; set; }
    public string? ReviewComment { get; set; }
}
