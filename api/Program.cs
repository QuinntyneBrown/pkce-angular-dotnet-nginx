using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;

var builder = WebApplication.CreateBuilder(args);

// ---------------------------------------------------------------------------
// Configuration
//   Oidc:Authority -> e.g. http://host.docker.internal:8080/realms/pkce-demo
//   Oidc:Audience  -> "dotnet-api" (matches the audience mapper in the realm)
// Set via appsettings.json locally, or env vars (Oidc__Authority / Oidc__Audience)
// in docker-compose.
// ---------------------------------------------------------------------------
var authority = builder.Configuration["Oidc:Authority"]
    ?? throw new InvalidOperationException("Missing config: Oidc:Authority");
var audience = builder.Configuration["Oidc:Audience"]
    ?? throw new InvalidOperationException("Missing config: Oidc:Audience");

// ---------------------------------------------------------------------------
// AuthN: validate the incoming Bearer access token issued by Keycloak.
// The handler downloads {Authority}/.well-known/openid-configuration once, then
// uses the published JWKS to verify the token signature. It refreshes keys
// automatically, so the API can start before Keycloak is ready.
// ---------------------------------------------------------------------------
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.Authority = authority;
        options.Audience = audience;

        // Local dev talks to Keycloak over plain HTTP. NEVER do this in prod.
        options.RequireHttpsMetadata = false;

        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = authority,
            ValidateAudience = true,
            ValidAudience = audience,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30),
            // Keycloak puts the username in "preferred_username".
            NameClaimType = "preferred_username",
            RoleClaimType = "roles"
        };

        // Surface auth failures in the container logs to make debugging painless.
        options.Events = new JwtBearerEvents
        {
            OnAuthenticationFailed = ctx =>
            {
                ctx.HttpContext.RequestServices
                    .GetRequiredService<ILoggerFactory>()
                    .CreateLogger("JwtBearer")
                    .LogWarning("Token validation failed: {Error}", ctx.Exception.Message);
                return Task.CompletedTask;
            }
        };
    });

builder.Services.AddAuthorization();

// CORS is NOT needed for the normal flow (the SPA calls the API same-origin via
// nginx). It's enabled only so you can call the API directly on :8081 from a
// browser/devtools while experimenting.
const string DevCors = "dev-cors";
builder.Services.AddCors(o => o.AddPolicy(DevCors, p => p
    .WithOrigins("http://localhost:4200", "http://localhost:8081")
    .AllowAnyHeader()
    .AllowAnyMethod()));

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "PKCE Reference API", Version = "v1" });
    var scheme = new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Paste a raw access token (no 'Bearer ' prefix).",
        Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
    };
    c.AddSecurityDefinition("Bearer", scheme);
    c.AddSecurityRequirement(new OpenApiSecurityRequirement { [scheme] = Array.Empty<string>() });
});

var app = builder.Build();

app.UseSwagger();
app.UseSwaggerUI();
app.UseCors(DevCors);
app.UseAuthentication();
app.UseAuthorization();

// ---- Endpoints ------------------------------------------------------------

// Anonymous health check.
app.MapGet("/api/health", () => Results.Ok(new { status = "ok", service = "pkce-api" }))
   .AllowAnonymous()
   .WithName("Health");

// Returns the decoded JWT claims of the caller -- the easiest way to SEE the
// token contents the API validated.
app.MapGet("/api/me", (ClaimsPrincipal user) =>
{
    var claims = user.Claims
        .Select(c => new { type = c.Type, value = c.Value })
        .ToArray();

    return Results.Ok(new
    {
        name = user.Identity?.Name,
        isAuthenticated = user.Identity?.IsAuthenticated ?? false,
        claims
    });
})
.RequireAuthorization()
.WithName("Me");

// A classic protected resource.
var summaries = new[] { "Freezing", "Chilly", "Mild", "Warm", "Balmy", "Hot", "Scorching" };
app.MapGet("/api/weatherforecast", (ClaimsPrincipal user) =>
{
    var forecast = Enumerable.Range(1, 5).Select(i => new WeatherForecast(
        DateOnly.FromDateTime(DateTime.UtcNow.AddDays(i)),
        Random.Shared.Next(-15, 35),
        summaries[Random.Shared.Next(summaries.Length)]
    )).ToArray();

    return Results.Ok(new { requestedBy = user.Identity?.Name, forecast });
})
.RequireAuthorization()
.WithName("WeatherForecast");

app.Run();

record WeatherForecast(DateOnly Date, int TemperatureC, string? Summary)
{
    public int TemperatureF => 32 + (int)(TemperatureC / 0.5556);
}
