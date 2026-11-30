namespace ErpApi.Models;

public class Attendance
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public Employee? Employee { get; set; }

    public DateTime Date { get; set; }          // only the date part is used
    public string Status { get; set; } = "Present"; // Present / Absent / Leave / HalfDay
    public TimeSpan? CheckIn { get; set; }
    public TimeSpan? CheckOut { get; set; }

    public bool IsLate { get; set; }                // checked in after WorkStart + grace minutes
    public string Source { get; set; } = "HR";      // "Self" = employee clocked in, "HR" = marked by HR
}
