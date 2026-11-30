namespace ErpApi.Security;

// Adds standard security headers to EVERY response from the API.
//   X-Content-Type-Options: nosniff  -> browsers never "guess" a different file type (e.g. run a text file as HTML)
//   X-Frame-Options: DENY            -> API responses can't be embedded in someone else's page (clickjacking)
//   Referrer-Policy: no-referrer     -> URLs (which may contain ids) are not leaked to other sites
//   Permissions-Policy               -> camera / microphone / location are switched off
//   Content-Security-Policy (only /api/*) -> JSON and files can't run scripts or be framed.
//     (Swagger UI at /swagger is not affected, so it keeps working in Development.)
public class SecurityHeadersMiddleware
{
    private readonly RequestDelegate _next;
    public SecurityHeadersMiddleware(RequestDelegate next) => _next = next;

    public Task Invoke(HttpContext context)
    {
        context.Response.OnStarting(() =>
        {
            var h = context.Response.Headers;
            h["X-Content-Type-Options"] = "nosniff";
            h["X-Frame-Options"] = "DENY";
            h["Referrer-Policy"] = "no-referrer";
            h["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
            if (context.Request.Path.StartsWithSegments("/api"))
                h["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'";
            return Task.CompletedTask;
        });
        return _next(context);
    }
}
