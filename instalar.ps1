# Instala todo lo que necesita BizzCut en Windows, sin WSL. Se puede correr las veces que quieras.
#   powershell -ExecutionPolicy Bypass -File instalar.ps1               kit + motor + estilo cine-producto
#   ... -SinMotor     sin el motor (recorte de persona, cortes, editor)
#   ... -SinCine      sin Blender ni banco de sonidos del estilo cine-producto
#   ... -Revisar      no instala nada: solo dice que hay y que falta
param([switch]$SinMotor, [switch]$SinCine, [switch]$Revisar)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
$env:PYTHONIOENCODING = 'utf-8'; $env:PYTHONUTF8 = '1'; $env:PIP_USER = '0'
$script:Faltas = @()
function Write-Ok($m) { Write-Host '  [ok] ' -ForegroundColor Green -NoNewline; Write-Host $m }
function Write-Falta($m) { Write-Host '  [falta] ' -ForegroundColor Red -NoNewline; Write-Host $m; $script:Faltas += $m }
# Lo que un programa escribe como aviso no es un error: aquí solo cuenta su código de salida.
function Invoke-Programa([string]$Exe, [string[]]$Lista) {
  $antes = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { & $Exe @Lista | Out-Host; return ($LASTEXITCODE -eq 0) } catch { Write-Host "  $_"; return $false } finally { $ErrorActionPreference = $antes }
}
# winget deja los programas en el PATH de Windows, pero esta ventana no se entera hasta releerlo.
function Update-Ruta {
  $todo = @($env:Path, [Environment]::GetEnvironmentVariable('Path', 'Machine'), [Environment]::GetEnvironmentVariable('Path', 'User'))
  $env:Path = (($todo -join ';') -split ';' | Where-Object { $_ } | Select-Object -Unique) -join ';'
}
function Test-Programa($n) { [bool](Get-Command $n -ErrorAction SilentlyContinue) }
function Test-Chrome {
  if ($env:CHROME -and (Test-Path -LiteralPath $env:CHROME)) { return $true }
  foreach ($b in $env:ProgramFiles, ${env:ProgramFiles(x86)}) { if ($b -and (Test-Path -LiteralPath (Join-Path $b 'Google\Chrome\Application\chrome.exe'))) { return $true } }
  return $false
}

Write-Host '1/6 · Programas del sistema'
Update-Ruta
$programas = @(
  @{ n = 'git';    id = 'Git.Git';           hay = { Test-Programa 'git' } },
  @{ n = 'ffmpeg'; id = 'Gyan.FFmpeg';       hay = { (Test-Programa 'ffmpeg') -and (Test-Programa 'ffprobe') } },
  @{ n = 'Node.js'; id = 'OpenJS.NodeJS.LTS'; hay = { (Test-Programa 'node') -and (Test-Programa 'npm.cmd') } },
  @{ n = 'uv (trae su propio Python)'; id = 'astral-sh.uv'; hay = { Test-Programa 'uv' } },
  @{ n = 'Google Chrome'; id = 'Google.Chrome'; hay = { Test-Chrome } })
foreach ($p in $programas) {
  if (& $p.hay) { continue }
  if ($Revisar) { Write-Falta $p.n; continue }
  if (-not (Test-Programa 'winget')) { Write-Falta "$($p.n): instala «Instalador de aplicación» desde Microsoft Store y repite"; continue }
  Write-Host "  Instalando $($p.n)…"
  [void](Invoke-Programa 'winget' @('install', '--id', $p.id, '-e', '--source', 'winget', '--accept-source-agreements', '--accept-package-agreements'))
  Update-Ruta
  if (-not (& $p.hay)) { Write-Falta "$($p.n): cierra esta ventana, abre otra y repite. Si sigue faltando: winget install --id $($p.id) -e" }
}
if ($script:Faltas.Count -and -not $Revisar) { Write-Host "`nFaltan programas: sin ellos no se puede seguir." -ForegroundColor Red; exit 1 }
if (-not $script:Faltas.Count) { Write-Ok "git, ffmpeg, Node $(node -v), uv y Chrome" }

$Py = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
$PyBlender = Join-Path $PSScriptRoot 'kit\estilos\objeto-render\.venv\Scripts\python.exe'
$Banco = if ($env:BANCO) { $env:BANCO } else { Join-Path $env:USERPROFILE '.cache\bizzcut\banco' }
if ($Revisar) {
  $partes = [ordered]@{
    'Renderizador (kit/herramientas/node_modules)' = 'kit\herramientas\node_modules\puppeteer-core'
    'Renderizador de las clases (challenge)'       = 'challenge\kit\herramientas\node_modules'
    'Entorno de Python (.venv)'                    = $Py
    'Motor (motor/.venv)'                          = 'motor\.venv\Scripts\python.exe'
    'Blender para cine-producto'                   = $PyBlender
    'Banco de sonidos'                             = (Join-Path $Banco 'golpes') }
  foreach ($k in $partes.Keys) { if (Test-Path -LiteralPath $partes[$k]) { Write-Ok $k } else { Write-Falta $k } }
  exit ([int]($script:Faltas.Count -gt 0))
}

Write-Host '2/6 · Renderizador (Node)'
foreach ($d in 'kit\herramientas', 'challenge\kit\herramientas') {
  Push-Location -LiteralPath (Join-Path $PSScriptRoot $d)
  try { if (Invoke-Programa 'npm.cmd' @('install', '--silent', '--no-fund', '--no-audit')) { Write-Ok $d } else { Write-Falta "npm install en $d" } } finally { Pop-Location }
}

Write-Host '3/6 · Entorno de Python (.venv): transcripción, armado y revisión'
if (-not (Test-Path -LiteralPath $Py)) { [void](Invoke-Programa 'uv' @('venv', '-q', '--seed', '--python', '3.12', '.venv')) }
if (Invoke-Programa 'uv' @('pip', 'install', '-q', '--python', $Py, '-r', 'kit\herramientas\requirements.txt')) { Write-Ok 'faster-whisper y pillow' } else { Write-Falta 'paquetes de Python (.venv)' }

Write-Host '4/6 · Prueba de render (3 fotos de la escena de ejemplo)'
if (Invoke-Programa 'node' @('kit/herramientas/render.js', 'proyectos/fede', 'escena_bandeja.html', '-', '--fotos', '2,9.5,11', '--carpeta', 'proyectos/fede/salida/prueba')) { Write-Ok 'render: mira proyectos\fede\salida\prueba\hoja.jpg' } else { Write-Falta 'el render de prueba (arriba está el motivo)' }

Write-Host '5/6 · Motor (recorte de persona, cortes, sonido, editor)'
if ($SinMotor) { Write-Host '  (omitido)' }
else {
  Write-Host '  La primera vez descarga modelos y tarda…'
  $env:PIP_CONFIG_FILE = 'nul'; Push-Location -LiteralPath (Join-Path $PSScriptRoot 'motor')
  try { if (Invoke-Programa $Py @('setup_env.py')) { Write-Ok 'motor' } else { Write-Falta 'el motor (motor\setup_env.py)' } } finally { Pop-Location; Remove-Item Env:PIP_CONFIG_FILE }
  $estado = if ($env:REEL_STATE_DIR) { $env:REEL_STATE_DIR } else { Join-Path $env:USERPROFILE '.reel-studio' }
  $destino = Join-Path $estado 'styles\f4d6039ddba712ae823ba3c9'; $estilo = Join-Path $destino 'st_caso-cliente-violeta.json'
  if (Test-Path -LiteralPath $estilo) { Write-Ok 'el estilo caso-cliente ya estaba: no lo toco' }
  else { New-Item -ItemType Directory -Force -Path $destino | Out-Null; Copy-Item -LiteralPath 'kit\motor\st_caso-cliente-violeta.json' -Destination $destino; Write-Ok 'estilo caso-cliente importado' }
}

Write-Host '6/6 · Estilo cine-producto: Blender (unos 900 MB) y banco de sonidos'
if ($SinCine) { Write-Host '  (omitido)' }
else {
  $cine = 'kit/estilos/cine-producto/cine.mjs'
  if (Invoke-Programa 'node' @($cine, 'instala', 'blender')) { Write-Ok 'Blender' } else { Write-Falta "Blender: repite node $cine instala blender" }
  if (Invoke-Programa 'node' @($cine, 'instala', 'sonido')) { Write-Ok 'sonidos' } else { Write-Falta "sonidos: repite node $cine instala sonido" }
}

Write-Host ''
if ($script:Faltas.Count) { Write-Host 'Quedó algo pendiente:' -ForegroundColor Red; $script:Faltas | ForEach-Object { Write-Host "  - $_" }; exit 1 }
Write-Host 'Todo listo. Abre tu IA en esta carpeta y pídele la pieza. Ejemplos: docs\guia-equipo.md' -ForegroundColor Green
