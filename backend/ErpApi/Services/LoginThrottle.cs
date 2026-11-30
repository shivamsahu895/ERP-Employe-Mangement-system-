using System.Collections.Concurrent;

namespace ErpApi.Services;

// Brute-force protection for the login form.
// Counts FAILED logins per username and per client IP address. When one of them reaches its limit
// (default: 5 failures for one username, or 20 from one IP, within 15 minutes) further login attempts are refused for the lock time
// (default: 15 minutes) – even with the right password. A successful login clears the username counter.
//
// Limits come from appsettings.json -> "Security:Login". The counters live in memory, so they are
// per server instance and reset when the API restarts (good enough for one server).
public class LoginThrottle
{
    private readonly int _maxFailures;       // per username
    private readonly int _maxFailuresPerIp;  // per IP – higher, because a whole office can share one IP
    private readonly TimeSpan _window;
    private readonly TimeSpan _lockFor;
    private readonly ConcurrentDictionary<string, Entry> _entries = new();

    private class Entry
    {
        public readonly Queue<DateTime> Failures = new();
        public DateTime? LockedUntil;
    }

    public LoginThrottle(IConfiguration config)
    {
        _maxFailures = config.GetValue<int?>("Security:Login:MaxFailures") ?? 5;
        _maxFailuresPerIp = config.GetValue<int?>("Security:Login:MaxFailuresPerIp") ?? 20;
        _window = TimeSpan.FromMinutes(config.GetValue<int?>("Security:Login:WindowMinutes") ?? 15);
        _lockFor = TimeSpan.FromMinutes(config.GetValue<int?>("Security:Login:LockMinutes") ?? 15);
    }

    private static string UserKey(string? username) => "u:" + (username ?? "").Trim().ToLowerInvariant();
    private static string IpKey(string? ip) => "ip:" + (ip ?? "unknown");

    // Seconds until the login may be tried again, or null when it is allowed now.
    public int? RetryAfterSeconds(string? username, string? ip)
    {
        var now = DateTime.UtcNow;
        var wait = new[] { UserKey(username), IpKey(ip) }
            .Select(k => _entries.TryGetValue(k, out var e) ? e.LockedUntil : null)
            .Where(until => until > now)
            .Select(until => (int)Math.Ceiling((until!.Value - now).TotalSeconds))
            .DefaultIfEmpty(0).Max();
        return wait > 0 ? wait : null;
    }

    // Record a wrong password. Returns true when this failure triggered a lock.
    public bool RecordFailure(string? username, string? ip)
    {
        var locked = false;
        foreach (var (key, limit) in new[] { (UserKey(username), _maxFailures), (IpKey(ip), _maxFailuresPerIp) })
        {
            var e = _entries.GetOrAdd(key, _ => new Entry());
            lock (e)
            {
                var now = DateTime.UtcNow;
                while (e.Failures.Count > 0 && e.Failures.Peek() < now - _window) e.Failures.Dequeue();
                e.Failures.Enqueue(now);
                if (e.Failures.Count >= limit)
                {
                    e.LockedUntil = now + _lockFor;
                    e.Failures.Clear();
                    locked = true;
                }
            }
        }
        return locked;
    }

    // A successful login forgets the failures of that username (the IP counter keeps counting,
    // so one attacker IP cannot guess many different accounts).
    public void RecordSuccess(string? username) => _entries.TryRemove(UserKey(username), out _);
}
