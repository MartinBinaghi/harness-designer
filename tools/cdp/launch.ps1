# Abre la app en modo desarrollo con el puerto de depuración (CDP) en 9222, para
# poder manejarla con cdp.mjs / run.sh sin robarle el foco a nadie.
# Usa otro identificador (test.conf.json), así que su settings.json y su
# recovery.json son aparte (%APPDATA%\com.martinbinaghi.arneses.test), y trabaja
# siempre con **copias nuevas** de la biblioteca y del arnés (en
# %TEMP%\harness-designer-test): nada de lo que se pruebe llega a los reales.
# Uso (desde PowerShell, queda como proceso aparte); -Project es opcional, el
# arnés que se abre:
#   Start-Process powershell -WindowStyle Minimized -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','<ruta>\tools\cdp\launch.ps1','-Project','<arnés>'
param([string]$Project)

# La biblioteca del programa instalado: la de su settings.json o la de Documentos.
$library = Join-Path ([Environment]::GetFolderPath("MyDocuments")) "Harness Designer\library.db"
$installed = "$env:APPDATA\com.martinbinaghi.arneses\settings.json"
if (Test-Path $installed) {
  $path = (Get-Content $installed -Raw -Encoding UTF8 | ConvertFrom-Json).library_path
  if ($path) { $library = $path }
}

# Si algo no se puede copiar, no se sigue: sin settings.json de prueba, la app abriría la biblioteca real.
$copies = "$env:TEMP\harness-designer-test"
$config = "$env:APPDATA\com.martinbinaghi.arneses.test"
New-Item -ItemType Directory -Force $copies, $config -ErrorAction Stop | Out-Null
Copy-Item -LiteralPath $library "$copies\library.db" -ErrorAction Stop
$settings = @{ library_path = "$copies\library.db"; recent_projects = @() }
if ($Project) {
  Copy-Item -LiteralPath $Project "$copies\project.harness.db" -ErrorAction Stop
  $settings.recent_projects = @("$copies\project.harness.db")
}
# WriteAllText y no Set-Content: la app no entiende el archivo si empieza con BOM.
[IO.File]::WriteAllText("$config\settings.json", ($settings | ConvertTo-Json))
if (-not $?) { exit 1 }
Remove-Item "$config\recovery.json" -ErrorAction SilentlyContinue

$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9222"
Set-Location (Resolve-Path "$PSScriptRoot\..\..")
pnpm tauri dev --config tools/cdp/test.conf.json *> "$env:TEMP\harness-designer-dev.log"
