namespace ErpApi.Authorization;

// ============================================================================
// THE LIST OF ALL RIGHTS ("permissions") IN THE SYSTEM.
// Format: "<screen>.<action>". The same strings are used in the database,
// on the controllers ([HasPermission(...)]) and in React (src/utils/permissions.js).
// To add a new right: add a constant, add it to Modules below, and use it.
// ============================================================================
public static class Permissions
{
    public const string DashboardView = "dashboard.view";

    public const string EmployeesView = "employees.view";
    public const string EmployeesCreate = "employees.create";
    public const string EmployeesEdit = "employees.edit";
    public const string EmployeesDelete = "employees.delete";
    public const string EmployeesSalary = "employees.salary";       // see & change an employee's basic salary

    public const string DepartmentsView = "departments.view";
    public const string DepartmentsCreate = "departments.create";
    public const string DepartmentsEdit = "departments.edit";
    public const string DepartmentsDelete = "departments.delete";

    public const string AttendanceView = "attendance.view";
    public const string AttendanceMark = "attendance.mark";

    public const string SalaryView = "salary.view";
    public const string SalaryGenerate = "salary.generate";
    public const string SalaryEdit = "salary.edit";
    public const string SalaryPay = "salary.pay";

    public const string ChatUse = "chat.use";

    public const string LeaveView = "leave.view";          // open Leave: own balance, own requests, team calendar
    public const string LeaveApply = "leave.apply";        // apply for own leave
    public const string LeaveApprove = "leave.approve";    // see everyone's requests, approve / reject
    public const string LeaveManage = "leave.manage";      // leave types, apply for others, cancel approved leave

    public const string TasksView = "tasks.view";          // task board: tasks assigned to me or created by me
    public const string TasksCreate = "tasks.create";      // create tasks and assign them
    public const string TasksManage = "tasks.manage";      // see, edit and delete ALL tasks

    public const string ReportsView = "reports.view";
    public const string ReportsExport = "reports.export";

    public const string DocumentsView = "documents.view";      // company documents + my own employee documents
    public const string DocumentsUpload = "documents.upload";  // upload my own documents (and new versions of them)
    public const string DocumentsManage = "documents.manage";  // company documents, every employee's files, delete any

    public const string AiUse = "ai.use";                      // AI assistant + "summarize this document"

    // Self-service: things a person does for THEMSELVES (independent of the company-wide screens).
    public const string SelfClock = "self.clock";          // clock in / clock out
    public const string SelfPayslips = "self.payslips";    // see and download own payslips

    // Only the Admin role has this one; it is never given to other users.
    public const string AdminPanel = "admin.panel";

    // ---------- Catalog shown in the Admin Panel "Rights" editor ----------
    public record ActionInfo(string Key, string Label);
    // Independent = the actions do NOT depend on each other (no "first action is the screen" rule).
    public record ModuleInfo(string Key, string Name, string Description, List<ActionInfo> Actions, bool Independent = false);

    public static readonly List<ModuleInfo> Modules = new()
    {
        new("dashboard", "Dashboard", "Company overview and statistics", new()
        {
            new(DashboardView, "View"),
        }),
        new("employees", "Employees", "Employee records", new()
        {
            new(EmployeesView, "View"),
            new(EmployeesCreate, "Add"),
            new(EmployeesEdit, "Edit"),
            new(EmployeesDelete, "Delete"),
            new(EmployeesSalary, "See & edit salary"),
        }),
        new("departments", "Departments", "Teams and company structure", new()
        {
            new(DepartmentsView, "View"),
            new(DepartmentsCreate, "Add"),
            new(DepartmentsEdit, "Edit"),
            new(DepartmentsDelete, "Delete"),
        }),
        new("attendance", "Attendance", "Daily attendance register", new()
        {
            new(AttendanceView, "View"),
            new(AttendanceMark, "Mark / change"),
        }),
        new("salary", "Salary & Payroll", "Monthly payroll", new()
        {
            new(SalaryView, "View"),
            new(SalaryGenerate, "Generate payroll"),
            new(SalaryEdit, "Adjust amounts"),
            new(SalaryPay, "Mark as paid"),
        }),
        new("leave", "Leave Management", "Leave balances, requests and approvals", new()
        {
            new(LeaveView, "View"),
            new(LeaveApply, "Apply for own leave"),
            new(LeaveApprove, "Approve / reject"),
            new(LeaveManage, "Manage types & others' leave"),
        }),
        new("tasks", "Tasks", "Task board and assignments", new()
        {
            new(TasksView, "View own tasks"),
            new(TasksCreate, "Create & assign"),
            new(TasksManage, "Manage all tasks"),
        }),
        new("reports", "Reports & Analytics", "Charts, KPIs and exports", new()
        {
            new(ReportsView, "View"),
            new(ReportsExport, "Export CSV"),
        }),
        new("documents", "Documents", "Policies, contracts and personal files", new()
        {
            new(DocumentsView, "View"),
            new(DocumentsUpload, "Upload own files"),
            new(DocumentsManage, "Manage all documents"),
        }),
        new("ai", "AI Assistant", "Ask questions about ERP data; summarize documents", new()
        {
            new(AiUse, "Use AI assistant"),
        }),
        new("self", "Self-service", "Things employees do for themselves", new()
        {
            new(SelfClock, "Clock in / out"),
            new(SelfPayslips, "View own payslips"),
        }, Independent: true),
        new("chat", "Team Chat", "Company-wide live chat", new()
        {
            new(ChatUse, "Use chat"),
        }),
    };

    // Every right that can be given to a user.
    public static readonly HashSet<string> Assignable =
        Modules.SelectMany(m => m.Actions).Select(a => a.Key).ToHashSet();

    // Admins get everything, including the Admin Panel.
    public static readonly HashSet<string> AdminAll = new(Assignable) { AdminPanel };

    // Standard rights of the built-in roles (used to create the HR and Employee roles,
    // and as "presets" in the editor). The admin can change roles afterwards in Admin Panel → Roles.
    public static readonly Dictionary<string, string[]> RoleTemplates = new()
    {
        ["HR"] = new[]
        {
            DashboardView,
            EmployeesView, EmployeesCreate, EmployeesEdit, EmployeesDelete, EmployeesSalary,
            DepartmentsView, DepartmentsCreate, DepartmentsEdit, DepartmentsDelete,
            AttendanceView, AttendanceMark,
            SalaryView, SalaryGenerate, SalaryEdit,          // HR prepares payroll, but cannot mark it paid
            LeaveView, LeaveApply, LeaveApprove, LeaveManage,
            TasksView, TasksCreate, TasksManage,
            ReportsView, ReportsExport,
            DocumentsView, DocumentsUpload, DocumentsManage,
            AiUse,
            SelfClock, SelfPayslips,
            ChatUse,
        },
        ["Employee"] = new[]
        {
            DashboardView, EmployeesView, DepartmentsView, AttendanceView,
            LeaveView, LeaveApply,
            TasksView,
            DocumentsView, DocumentsUpload,
            AiUse,
            SelfClock, SelfPayslips,
            ChatUse,
        },
    };
}
