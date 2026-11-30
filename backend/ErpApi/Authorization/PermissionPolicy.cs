using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;

namespace ErpApi.Authorization;

// 1) The "requirement": which rights an endpoint needs (any one of them is enough).
public class PermissionRequirement : IAuthorizationRequirement
{
    public string[] Permissions { get; }
    public PermissionRequirement(string[] permissions) => Permissions = permissions;
}

// 2) The "handler": checks the requirement against the database.
public class PermissionHandler : AuthorizationHandler<PermissionRequirement>
{
    private readonly PermissionService _permissions;
    public PermissionHandler(PermissionService permissions) => _permissions = permissions;

    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, PermissionRequirement requirement)
    {
        if (await _permissions.HasAnyAsync(context.User, requirement.Permissions))
            context.Succeed(requirement);
        // Not calling Succeed = access denied -> ASP.NET returns 403 Forbidden.
    }
}

// 3) The "policy provider": ASP.NET asks it for a policy by NAME.
//    Names starting with "perm:" are built on the fly, so we don't have to register
//    one policy per right in Program.cs.
public class PermissionPolicyProvider : DefaultAuthorizationPolicyProvider
{
    public PermissionPolicyProvider(IOptions<AuthorizationOptions> options) : base(options) { }

    public override async Task<AuthorizationPolicy?> GetPolicyAsync(string policyName)
    {
        if (policyName.StartsWith(HasPermissionAttribute.PolicyPrefix))
        {
            var permissions = policyName[HasPermissionAttribute.PolicyPrefix.Length..].Split('|');
            return new AuthorizationPolicyBuilder()
                .RequireAuthenticatedUser()                         // must be logged in (401 if not)
                .AddRequirements(new PermissionRequirement(permissions)) // must have the right (403 if not)
                .Build();
        }
        return await base.GetPolicyAsync(policyName);
    }
}
