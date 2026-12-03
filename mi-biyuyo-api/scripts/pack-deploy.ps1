# Empaqueta la API para desplegarla: crea deploy/mi-biyuyo-api-deploy_<fecha>.zip.
#
# Solo entra lo que el servidor necesita (src, database, package.json y los locks). NUNCA entra ningún
# .env* (el servidor conserva el suyo: subir uno local lo pisaría y tumbaría la API), ni node_modules,
# ni pruebas, ni zips anteriores. Al terminar, vuelve a abrir el zip y, si encuentra algún .env*,
# lo borra y falla.
#
#   npm run pack:deploy
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = Split-Path $PSScriptRoot -Parent            # mi-biyuyo-api
$outDir = Join-Path $root "deploy"
$stamp = Get-Date -Format "yyyyMMdd-HHmm"
$out = Join-Path $outDir "mi-biyuyo-api-deploy_$stamp.zip"

# Lo único que se incluye (lista cerrada)
$include = @("src", "database", "package.json", "package-lock.json", "yarn.lock")
# Nunca se incluye, aunque esté dentro de una carpeta permitida
$blocked = '(^|[\\/])(\.env[^\\/]*|node_modules|\.git|[^\\/]*\.bak|[^\\/]*\.zip)([\\/]|$)'

New-Item -ItemType Directory -Force -Path $outDir | Out-Null
if (Test-Path $out) { Remove-Item $out -Force }

$files = New-Object System.Collections.Generic.List[string]
foreach ($item in $include) {
  $p = Join-Path $root $item
  if (-not (Test-Path $p)) { continue }
  if ((Get-Item $p).PSIsContainer) {
    Get-ChildItem $p -Recurse -File -Force | ForEach-Object { $files.Add($_.FullName) }
  } else {
    $files.Add((Get-Item $p).FullName)
  }
}

$skipped = @()
$zip = [IO.Compression.ZipFile]::Open($out, [IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($f in $files) {
    $rel = $f.Substring($root.Length).TrimStart("\", "/")
    if ($rel -match $blocked) { $skipped += $rel; continue }
    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f, ($rel -replace "\\", "/"), [IO.Compression.CompressionLevel]::Optimal)
  }
} finally {
  $zip.Dispose()
}

# Verificación final: el zip no puede llevar ningún .env*
$check = [IO.Compression.ZipFile]::OpenRead($out)
try {
  $bad = @($check.Entries | Where-Object { $_.FullName -match '(^|/)\.env' } | ForEach-Object { $_.FullName })
  $count = $check.Entries.Count
  $top = $check.Entries | ForEach-Object { ($_.FullName -split "/")[0] } | Group-Object | Sort-Object Name
} finally {
  $check.Dispose()
}
if ($bad.Count -gt 0) {
  Remove-Item $out -Force
  throw "El zip llevaba archivos .env y se borró: $($bad -join ', ')"
}
if (-not ($top | Where-Object { $_.Name -eq "src" })) {
  Remove-Item $out -Force
  throw "El zip no trae la carpeta src: algo salió mal"
}

Write-Host ""
Write-Host "Zip listo: $out" -ForegroundColor Green
Write-Host ("  {0} archivos, {1:N1} MB" -f $count, ((Get-Item $out).Length / 1MB))
$top | ForEach-Object { Write-Host ("  {0,-20} {1}" -f $_.Name, $_.Count) }
Write-Host "  Sin ningún .env (el servidor conserva el suyo)." -ForegroundColor Green
if ($skipped.Count -gt 0) {
  Write-Host "  Se dejaron fuera por seguridad: $($skipped -join ', ')" -ForegroundColor Yellow
}
