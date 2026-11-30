namespace ErpApi.Models;

// One row in the "Departments" table.
public class Department
{
    public int Id { get; set; }                       // Primary key (auto-number)
    public string Name { get; set; } = string.Empty;  // e.g. "Human Resources"
    public string? Description { get; set; }          // "?" means the value is optional (NULL allowed)

    // Navigation property: one department has many employees.
    public List<Employee> Employees { get; set; } = new();
}
