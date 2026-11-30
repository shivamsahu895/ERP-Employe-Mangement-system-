namespace ErpApi.Models;

public class Salary
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public Employee? Employee { get; set; }

    public int Month { get; set; }              // 1-12
    public int Year { get; set; }
    public decimal BasicSalary { get; set; }
    public decimal Allowances { get; set; }     // extra money added
    public decimal Deductions { get; set; }     // money subtracted (includes absence deduction)
    public decimal NetSalary { get; set; }      // Basic + Allowances - Deductions
    public string PaymentStatus { get; set; } = "Pending"; // Pending / Paid
    public DateTime? PaidOn { get; set; }
}
