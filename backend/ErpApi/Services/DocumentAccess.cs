using ErpApi.Models;

namespace ErpApi.Services;

// ONE place that decides which documents a user may see.
// Used by DocumentsController and by the AI assistant, so both always follow the same rule.
public static class DocumentAccess
{
    public static IQueryable<Document> Visible(IQueryable<Document> docs, bool isManager, int? myEmployeeId, int myUserId) =>
        isManager
            ? docs
            : docs.Where(d => d.Scope == "Company"
                || (d.Scope == "Employee" && myEmployeeId != null && d.EmployeeId == myEmployeeId)
                || (d.Scope == "Private" && d.UploadedById == myUserId));
}
