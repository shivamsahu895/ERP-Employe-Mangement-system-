# Starts the React (Vite) website on http://localhost:5173
# Usage (from the ERP folder):  .\start-frontend.ps1

Set-Location "$PSScriptRoot\frontend"

# Install packages the first time (node_modules folder missing).
if (-not (Test-Path node_modules)) {
    Write-Host "Installing npm packages (first run only)..." -ForegroundColor Yellow
    npm install
}

Write-Host "Starting website: http://localhost:5173  (Ctrl+C to stop)" -ForegroundColor Green
npm run dev
