# FISEHA Windows Build & Installer Packaging Script
# Run from the project root directory on Windows (PowerShell 5.1+ or 7+)

$ErrorActionPreference = "Stop"

Write-Host "=== Step 1: Building React + Vite Frontend ===" -ForegroundColor Cyan
npm install
npm run build

Write-Host "=== Step 2: Copying Frontend Bundle into FISEHA.Desktop/wwwroot ===" -ForegroundColor Cyan
$wwwroot = Join-Path $PSScriptRoot "FISEHA.Desktop\wwwroot"
if (Test-Path $wwwroot) {
    Remove-Item -Recurse -Force $wwwroot
}
New-Item -ItemType Directory -Path $wwwroot | Out-Null
Copy-Item -Recurse -Force (Join-Path $PSScriptRoot "dist\*") $wwwroot

Write-Host "=== Step 3: Restoring & Publishing .NET 10 WinForms Desktop App ===" -ForegroundColor Cyan
$publishDir = Join-Path $PSScriptRoot "FISEHA.Desktop\bin\Release\net10.0-windows\publish"
dotnet restore (Join-Path $PSScriptRoot "FISEHA.Desktop\FISEHA.Desktop.csproj")
dotnet publish (Join-Path $PSScriptRoot "FISEHA.Desktop\FISEHA.Desktop.csproj") `
    -c Release `
    -r win-x64 `
    --self-contained false `
    -o $publishDir

Write-Host "=== Step 4: Building NSIS Installer (if makensis is installed) ===" -ForegroundColor Cyan
$makensis = Get-Command makensis -ErrorAction SilentlyContinue
if (-not $makensis -and (Test-Path "${env:ProgramFiles(x86)}\NSIS\makensis.exe")) {
    $makensis = "${env:ProgramFiles(x86)}\NSIS\makensis.exe"
}

if ($makensis) {
    & $makensis (Join-Path $PSScriptRoot "installer\FISEHA.nsi")
    Write-Host "Installer built: installer\FISEHA-Setup.exe" -ForegroundColor Green
} else {
    Write-Host "NSIS (makensis.exe) not found in PATH or Program Files (x86). Skipping installer build." -ForegroundColor Yellow
    Write-Host "Desktop binaries are ready at: $publishDir" -ForegroundColor Green
}
