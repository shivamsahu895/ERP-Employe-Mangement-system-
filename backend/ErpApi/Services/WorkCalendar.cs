using ErpApi.Data;
using Microsoft.EntityFrameworkCore;

namespace ErpApi.Services;

// Decides which days are WORKING days: Monday–Friday that are not a company holiday.
// Used everywhere days are counted: leave requests, salary deductions, clock-in.
// (Optional / "restricted" holidays are shown on calendars but still count as working days.)
public class WorkCalendar
{
    private readonly AppDbContext _db;
    public WorkCalendar(AppDbContext db) => _db = db;

    public static bool IsWeekend(DateTime d) => d.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday;

    // Dates of (non-optional) holidays between two dates.
    public async Task<HashSet<DateTime>> HolidaysAsync(DateTime from, DateTime to) =>
        (await _db.Holidays.Where(h => !h.IsOptional && h.Date >= from.Date && h.Date <= to.Date)
            .Select(h => h.Date).ToListAsync()).ToHashSet();

    // Working days between two dates (both included).
    public static IEnumerable<DateTime> WorkingDays(DateTime start, DateTime end, HashSet<DateTime> holidays)
    {
        for (var d = start.Date; d <= end.Date; d = d.AddDays(1))
            if (!IsWeekend(d) && !holidays.Contains(d))
                yield return d;
    }

    public async Task<List<DateTime>> WorkingDaysAsync(DateTime start, DateTime end) =>
        WorkingDays(start, end, await HolidaysAsync(start, end)).ToList();

    // Name of the holiday on this date, or null.
    public Task<string?> HolidayNameAsync(DateTime date) =>
        _db.Holidays.Where(h => h.Date == date.Date && !h.IsOptional).Select(h => h.Name).FirstOrDefaultAsync();
}
