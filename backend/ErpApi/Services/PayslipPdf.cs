using ErpApi.Models;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace ErpApi.Services;

// Builds a professional one-page payslip PDF with QuestPDF (https://www.questpdf.com).
// QuestPDF describes the page in C# (rows, columns, tables) and renders it to PDF bytes.
// Licence: the free "Community" licence is fine for companies under $1M yearly revenue –
// it is set once in Program.cs.
public static class PayslipPdf
{
    public record AttendanceSummary(int Present, int Absent, int Leave, int HalfDay, decimal UnpaidLeaveDays);

    public static byte[] Build(Salary s, Employee e, string companyName, AttendanceSummary att)
    {
        var navy = "#0f1d42";
        var month = new DateTime(s.Year, s.Month, 1).ToString("MMMM yyyy");
        var inr = new System.Globalization.CultureInfo("en-IN");
        string Rs(decimal v) => "Rs. " + v.ToString("N2", inr); // the standard PDF font has no ₹ sign

        return QuestPDF.Fluent.Document.Create(doc => doc.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.Margin(36);
            page.DefaultTextStyle(t => t.FontSize(10).FontColor("#1e293b"));

            // ---------- Header band ----------
            page.Header().Background(navy).Padding(18).Row(row =>
            {
                row.RelativeItem().Column(c =>
                {
                    c.Item().Text(companyName).FontSize(20).Bold().FontColor(Colors.White);
                    c.Item().Text("Salary slip").FontSize(11).FontColor("#b6c8ea");
                });
                row.ConstantItem(170).AlignRight().Column(c =>
                {
                    c.Item().AlignRight().Text(month).FontSize(14).Bold().FontColor(Colors.White);
                    c.Item().AlignRight().Text(s.PaymentStatus == "Paid" ? $"Paid on {s.PaidOn?.ToLocalTime():dd MMM yyyy}" : "Payment pending")
                        .FontSize(9).FontColor("#b6c8ea");
                });
            });

            page.Content().PaddingVertical(18).Column(col =>
            {
                col.Spacing(16);

                // ---------- Employee details ----------
                col.Item().Border(1).BorderColor("#e2e8f0").Padding(12).Row(row =>
                {
                    void Pair(ColumnDescriptor c, string label, string value)
                    {
                        c.Item().Text(label).FontSize(8).FontColor("#64748b");
                        c.Item().PaddingBottom(6).Text(value).SemiBold();
                    }
                    row.RelativeItem().Column(c =>
                    {
                        Pair(c, "EMPLOYEE", $"{e.FirstName} {e.LastName}");
                        Pair(c, "EMPLOYEE ID", $"EMP-{e.Id:0000}");
                        Pair(c, "EMAIL", e.Email);
                    });
                    row.RelativeItem().Column(c =>
                    {
                        Pair(c, "DESIGNATION", e.Designation);
                        Pair(c, "DEPARTMENT", e.Department?.Name ?? "-");
                        Pair(c, "DATE OF JOINING", e.DateOfJoining.ToString("dd MMM yyyy"));
                    });
                });

                // ---------- Earnings | Deductions ----------
                col.Item().Row(row =>
                {
                    void Table(RowDescriptor r, string title, (string, decimal)[] lines, string totalLabel, decimal total)
                    {
                        r.RelativeItem().Border(1).BorderColor("#e2e8f0").Column(c =>
                        {
                            c.Item().Background("#eef3fb").Padding(8).Text(title).Bold().FontColor(navy);
                            foreach (var (label, amount) in lines)
                                c.Item().PaddingHorizontal(8).PaddingVertical(5).Row(x =>
                                {
                                    x.RelativeItem().Text(label);
                                    x.AutoItem().Text(Rs(amount));
                                });
                            c.Item().BorderTop(1).BorderColor("#e2e8f0").Padding(8).Row(x =>
                            {
                                x.RelativeItem().Text(totalLabel).Bold();
                                x.AutoItem().Text(Rs(total)).Bold();
                            });
                        });
                    }
                    var earnings = s.BasicSalary + s.Allowances;
                    Table(row, "Earnings", new[] { ("Basic salary", s.BasicSalary), ("Allowances", s.Allowances) }, "Gross earnings", earnings);
                    row.ConstantItem(12);
                    Table(row, "Deductions", new[] { ("Absence / unpaid leave / other", s.Deductions) }, "Total deductions", s.Deductions);
                });

                // ---------- Net pay ----------
                col.Item().Background(navy).Padding(14).Row(row =>
                {
                    row.RelativeItem().Column(c =>
                    {
                        c.Item().Text("NET PAY").FontSize(9).FontColor("#b6c8ea");
                        c.Item().Text(AmountInWords(s.NetSalary)).FontSize(9).Italic().FontColor(Colors.White);
                    });
                    row.AutoItem().AlignMiddle().Text(Rs(s.NetSalary)).FontSize(18).Bold().FontColor(Colors.White);
                });

                // ---------- Attendance summary ----------
                col.Item().Border(1).BorderColor("#e2e8f0").Padding(10).Row(row =>
                {
                    void Stat(string label, string value) => row.RelativeItem().AlignCenter().Column(c =>
                    {
                        c.Item().AlignCenter().Text(value).FontSize(14).Bold().FontColor(navy);
                        c.Item().AlignCenter().Text(label).FontSize(8).FontColor("#64748b");
                    });
                    Stat("Present", att.Present.ToString());
                    Stat("Absent", att.Absent.ToString());
                    Stat("On leave", att.Leave.ToString());
                    Stat("Half days", att.HalfDay.ToString());
                    Stat("Unpaid leave days", att.UnpaidLeaveDays.ToString("0.#"));
                });
            });

            page.Footer().AlignCenter().Text(t =>
            {
                t.Span("This is a computer-generated payslip and does not need a signature. Generated ").FontSize(8).FontColor("#94a3b8");
                t.Span(DateTime.Now.ToString("dd MMM yyyy HH:mm")).FontSize(8).FontColor("#94a3b8");
            });
        })).GeneratePdf();
    }

    // 162666.67 -> "Rupees One Lakh Sixty Two Thousand Six Hundred Sixty Six and Sixty Seven Paise Only"
    public static string AmountInWords(decimal amount)
    {
        var rupees = (long)Math.Floor(amount);
        var paise = (int)Math.Round((amount - rupees) * 100);
        var words = "Rupees " + (rupees == 0 ? "Zero" : Words(rupees));
        if (paise > 0) words += " and " + Words(paise) + " Paise";
        return words + " Only";
    }

    private static readonly string[] Ones = { "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
        "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen" };
    private static readonly string[] Tens = { "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety" };

    // Indian numbering: crore (10,000,000), lakh (100,000), thousand, hundred.
    private static string Words(long n)
    {
        if (n < 20) return Ones[n];
        if (n < 100) return (Tens[n / 10] + " " + Ones[n % 10]).Trim();
        if (n < 1000) return (Ones[n / 100] + " Hundred " + Words(n % 100)).Trim();
        if (n < 100_000) return (Words(n / 1000) + " Thousand " + Words(n % 1000)).Trim();
        if (n < 10_000_000) return (Words(n / 100_000) + " Lakh " + Words(n % 100_000)).Trim();
        return (Words(n / 10_000_000) + " Crore " + Words(n % 10_000_000)).Trim();
    }
}
