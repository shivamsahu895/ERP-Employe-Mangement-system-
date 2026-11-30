# Starts the ASP.NET Core API on http://localhost:5000
# Usage (from the ERP folder):  .\start-backend.ps1

# 1) Make sure "dotnet" is found even in a terminal opened before .NET was installed.
if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
    $env:Path += ";C:\Program Files\dotnet;$env:USERPROFILE\.dotnet\tools"
}
if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
    Write-Host "dotnet not found. Install the .NET 6 SDK: winget install --id Microsoft.DotNet.SDK.6 -e" -ForegroundColor Red
    exit 1
}

# 2) Make sure SQL Server Express is running.
$sql = Get-Service 'MSSQL$SQLEXPRESS' -ErrorAction SilentlyContinue
if (-not $sql) {
    Write-Host "SQL Server Express (SQLEXPRESS) is not installed. See docs/02-database-setup-and-connection.md" -ForegroundColor Red
    exit 1
}
if ($sql.Status -ne 'Running') {
    Write-Host "Starting SQL Server Express..." -ForegroundColor Yellow
    try { Start-Service 'MSSQL$SQLEXPRESS' -ErrorAction Stop }
    catch {
        Write-Host "Could not start SQL Server. Open 'Services', find 'SQL Server (SQLEXPRESS)' and start it (may need Administrator)." -ForegroundColor Red
        exit 1
    }
}

# 3) Make sure port 5000 is free (an old copy of the API may still be running).
$busy = Get-NetTCPConnection -LocalPort 5000 -State Listen -ErrorAction SilentlyContinue
if ($busy) {
    $p = Get-Process -Id $busy.OwningProcess -ErrorAction SilentlyContinue
    if ($p.ProcessName -in 'ErpApi', 'dotnet') {
        Write-Host "Stopping old API (process $($p.Id))..." -ForegroundColor Yellow
        Stop-Process -Id $p.Id -Force
        Start-Sleep -Seconds 1
    } else {
        Write-Host "Port 5000 is used by '$($p.ProcessName)'. Close it and try again." -ForegroundColor Red
        exit 1
    }
}

# 4) Run from the project folder, no matter where this script was started from.
Set-Location "$PSScriptRoot\backend\ErpApi"
Write-Host "Starting API... Swagger: http://localhost:5000/swagger  (Ctrl+C to stop)" -ForegroundColor Green
dotnet run --urls http://localhost:5000
