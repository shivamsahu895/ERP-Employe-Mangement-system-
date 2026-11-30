namespace ErpApi.Models;

// Small key/value table for things the app must remember about itself,
// e.g. "RoleRightsVersion" = which batches of new rights were already added to the built-in roles.
public class SystemSetting
{
    public string Key { get; set; } = string.Empty;   // primary key
    public string Value { get; set; } = string.Empty;
}
