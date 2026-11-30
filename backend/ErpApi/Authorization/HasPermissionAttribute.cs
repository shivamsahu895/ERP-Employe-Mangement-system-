using Microsoft.AspNetCore.Authorization;

namespace ErpApi.Authorization;

// Put this on a controller or action:
//     [HasPermission(Permissions.EmployeesCreate)]
// With several rights, the user needs ANY ONE of them:
//     [HasPermission(Permissions.DepartmentsView, Permissions.EmployeesView)]
//
// Behind the scenes it is a normal [Authorize(Policy = "perm:employees.create")].
// PermissionPolicyProvider turns that policy name into a real policy.
public class HasPermissionAttribute : AuthorizeAttribute
{
    public const string PolicyPrefix = "perm:";

    public HasPermissionAttribute(params string[] permissions)
    {
        Policy = PolicyPrefix + string.Join("|", permissions);
    }
}
