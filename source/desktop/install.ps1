# Called by the GRO installer: gets the official Electron runtime (once), checks its fingerprint, and puts the GRO files in.
param([string]$Dest, [string]$AppDir)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ver  = '45.7.0'
$name = "electron-v$ver-win32-x64.zip"
$base = "https://github.com/electron/electron/releases/download/v$ver"
$marker = Join-Path $Dest 'runtime.txt'
try {
  $have = (Test-Path (Join-Path $Dest 'GRO.exe')) -and (Test-Path $marker) -and ((Get-Content $marker -ErrorAction SilentlyContinue) -eq $ver)
  if (-not $have) {
    $tmp = Join-Path $env:TEMP 'gro-setup'; New-Item -ItemType Directory -Force $tmp | Out-Null
    $zip = Join-Path $tmp $name
    if (-not (Test-Path $zip)) { Write-Host "Downloading the app runtime (about 120 MB, one time)..."; Invoke-WebRequest "$base/$name" -OutFile $zip }
    Write-Host "Checking the download..."
    $sf = Join-Path $tmp 'SHASUMS256.txt'
    Invoke-WebRequest "$base/SHASUMS256.txt" -OutFile $sf
    $sums = [System.IO.File]::ReadAllText($sf)
    $line = ($sums -split "`n" | Where-Object { $_.Trim() -match ('^[0-9a-fA-F]{64}\s+\*?' + [regex]::Escape($name) + '$') } | Select-Object -First 1)
    if (-not $line) { throw "Could not find the fingerprint for $name." }
    $want = ($line.Trim() -split '\s+')[0].ToLower()
    if ((Get-FileHash $zip -Algorithm SHA256).Hash.ToLower() -ne $want) { Remove-Item $zip -Force; throw "The download is damaged (fingerprint mismatch)." }
    Write-Host "Installing the runtime..."
    Get-ChildItem $Dest -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne 'Uninstall.exe' } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
    Expand-Archive -LiteralPath $zip -DestinationPath $Dest -Force
    Rename-Item (Join-Path $Dest 'electron.exe') 'GRO.exe'
    Set-Content $marker $ver
    Remove-Item $zip -Force -ErrorAction SilentlyContinue
  }
  Write-Host "Installing GRO files..."
  $app = Join-Path $Dest 'resources\app'
  if (Test-Path $app) { Remove-Item $app -Recurse -Force }
  New-Item -ItemType Directory -Force $app | Out-Null
  Copy-Item (Join-Path $AppDir '*') $app -Recurse -Force
  exit 0
} catch { Write-Host "Install failed: $($_.Exception.Message)"; exit 1 }
