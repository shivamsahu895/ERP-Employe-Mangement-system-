using System.Text;
using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.Hubs;
using Microsoft.AspNetCore.Authorization;
using ErpApi.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;

var builder = WebApplication.CreateBuilder(args);

// 1) Database: tell EF Core to use SQL Server with our connection string.
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection")));

// 2) Our own services.
builder.Services.AddScoped<TokenService>();
builder.Services.AddScoped<NotificationService>();

// Working days / holidays, org-chart teams, audit log (all use the database, so "scoped" = one per request).
builder.Services.AddScoped<WorkCalendar>();
builder.Services.AddScoped<TeamService>();
builder.Services.AddScoped<AuditService>();
builder.Services.AddHttpContextAccessor(); // lets AuditService read the current user and IP address

// Background jobs: "task due soon / overdue" reminders, and "document expiring" reminders.
builder.Services.AddHostedService<TaskReminderService>();
builder.Services.AddHostedService<DocumentExpiryService>();

// Documents are stored on disk (folder from appsettings "Documents:StoragePath").
builder.Services.AddSingleton<DocumentStorage>();

// AI assistant: one shared Claude client (singleton) + per-request tools that use the user's rights.
builder.Services.AddSingleton<ErpApi.Services.Ai.AiService>();
builder.Services.AddScoped<ErpApi.Services.Ai.AiTools>();

// User rights: [HasPermission("employees.edit")] on controllers is checked by these 3 classes.
builder.Services.AddScoped<PermissionService>();
builder.Services.AddScoped<IAuthorizationHandler, PermissionHandler>();
builder.Services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();

// SignalR = real-time connection for chat, notifications and "who is online".
builder.Services.AddSignalR();

// 3) JWT authentication: validate the token sent in the "Authorization: Bearer ..." header.
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidAudience = builder.Configuration["Jwt:Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(
                Encoding.UTF8.GetBytes(builder.Configuration["Jwt:Key"]!))
        };

        // WebSockets cannot send an "Authorization" header, so SignalR puts the token
        // in the URL (?access_token=...). Read it from there for requests to /hubs/...
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                var token = context.Request.Query["access_token"];
                if (!string.IsNullOrEmpty(token) && context.HttpContext.Request.Path.StartsWithSegments("/hubs"))
                    context.Token = token;
                return Task.CompletedTask;
            }
        };
    });
builder.Services.AddAuthorization();

// 4) CORS: allow the React dev server (different port) to call this API.
builder.Services.AddCors(options =>
{
    options.AddPolicy("ReactApp", policy => policy
        .WithOrigins(builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()!)
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials()); // required by SignalR
});

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();

// 5) Swagger with a "Authorize" button for the JWT.
builder.Services.AddSwaggerGen(c =>
{
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Paste the token from /api/auth/login"
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme { Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" } },
            new string[] { }
        }
    });
});

// QuestPDF (payslip PDFs): free Community licence – see Services/PayslipPdf.cs.
QuestPDF.Settings.License = QuestPDF.Infrastructure.LicenseType.Community;

// Brute-force protection for /api/auth/login (limits in appsettings "Security:Login").
builder.Services.AddSingleton<LoginThrottle>();

// ---------- Production safety guard (does nothing in Development) ----------
// Outside Development the API refuses to start with the example JWT key that ships in appsettings.json.
// Set a real key with an environment variable (Jwt__Key) or user-secrets – never commit it.
const string ExampleJwtKey = "ChangeThisToALongRandomSecretKey_AtLeast32Chars!";
if (!builder.Environment.IsDevelopment())
{
    var jwtKey = builder.Configuration["Jwt:Key"] ?? "";
    if (jwtKey == ExampleJwtKey || jwtKey.Length < 32)
        throw new InvalidOperationException(
            "Refusing to start outside Development: Jwt:Key is the example value or shorter than 32 characters. " +
            "Set a long random key in the Jwt__Key environment variable.");
    builder.Services.AddHsts(o => { o.MaxAge = TimeSpan.FromDays(180); o.IncludeSubDomains = true; });
}

var app = builder.Build();

// On startup: create/upgrade the database and insert starter data.
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.Migrate();
    DbSeeder.Seed(db);
}

// Security headers on every response (see Security/SecurityHeadersMiddleware.cs).
app.UseMiddleware<ErpApi.Security.SecurityHeadersMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
else
{
    // Production: never show stack traces – a short JSON message + an id to find the details in the server log.
    app.UseExceptionHandler(errorApp => errorApp.Run(async context =>
    {
        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        context.Response.ContentType = "application/json";
        await context.Response.WriteAsJsonAsync(new
        {
            message = "Something went wrong on the server. Please try again.",
            traceId = context.TraceIdentifier
        });
    }));
    app.UseHsts();             // tell browsers: only use HTTPS for this site
    app.UseHttpsRedirection(); // http:// requests are redirected to https://
}

app.UseCors("ReactApp");
app.UseAuthentication();   // who are you?
app.UseAuthorization();    // are you allowed?
app.MapControllers();
app.MapHub<ChatHub>("/hubs/chat");   // React connects to http://localhost:5000/hubs/chat

app.Run();
