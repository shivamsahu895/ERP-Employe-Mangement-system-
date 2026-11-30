namespace ErpApi.Models;

// A company holiday. Holidays are not working days: they are skipped when counting leave days
// and salary deductions, and nobody can clock in on them.
public class Holiday
{
    public int Id { get; set; }
    public DateTime Date { get; set; }               // unique – one holiday per date
    public string Name { get; set; } = string.Empty;
    public bool IsOptional { get; set; }             // "restricted" holiday: shown, but still a working day
}
