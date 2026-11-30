namespace ErpApi.Models;

public class Employee
{
    public int Id { get; set; }
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public string Designation { get; set; } = string.Empty;   // job title
    public DateTime DateOfJoining { get; set; }
    public decimal BasicSalary { get; set; }                  // monthly salary
    public string Status { get; set; } = "Active";            // Active / Inactive

    // Foreign key -> Departments.Id
    public int DepartmentId { get; set; }
    public Department? Department { get; set; }

    // Reporting manager (another employee). null = top of the org chart.
    public int? ManagerId { get; set; }
    public Employee? Manager { get; set; }

    public List<Attendance> Attendances { get; set; } = new();
    public List<Salary> Salaries { get; set; } = new();
}
