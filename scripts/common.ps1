# Shared by up / down / logs / update (dot-sourced). Builds the docker compose command line for this checkout.
# Continue: docker prints warnings on stderr, which Windows PowerShell 5.1 would turn into terminating errors;
# every native call checks $LASTEXITCODE instead
$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $PSScriptRoot

function Get-ComposeArgs {
  param([switch]$Gpu, [switch]$Traefik, [string]$EnvFile)
  $a = @('compose', '--project-directory', $Root, '-f', (Join-Path $Root 'docker-compose.yml'))
  if ($Gpu) { $a += @('-f', (Join-Path $Root 'docker-compose.gpu.yml')) }
  if ($Traefik) { $a += @('-f', (Join-Path $Root 'docker-compose.traefik.yml')) }
  if ($EnvFile) { $a += @('--env-file', $EnvFile) }
  return $a
}

function Assert-Docker {
  docker version --format '{{.Server.Version}}' *> $null
  if ($LASTEXITCODE -ne 0) { throw 'Docker is not running (start Docker Desktop and try again).' }
}

function Get-EnvValue {
  param([string]$File, [string]$Name, [string]$Default)
  if ($File -and (Test-Path $File)) {
    foreach ($line in Get-Content $File) {
      if ($line -match "^\s*$Name\s*=\s*(.*)$") { return $Matches[1].Trim() }
    }
  }
  return $Default
}

# container id of the service (empty when not created)
function Get-ServiceId {
  param([string[]]$ComposeArgs)
  return (& docker @ComposeArgs ps -q reel-studio 2>$null | Select-Object -First 1)
}

function Wait-Healthy {
  param([string[]]$ComposeArgs, [int]$TimeoutSec = 300)
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($sw.Elapsed.TotalSeconds -lt $TimeoutSec) {
    $id = Get-ServiceId $ComposeArgs
    if ($id) {
      $h = docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' $id 2>$null
      if ($h -eq 'healthy') { return $sw.Elapsed.TotalSeconds }
      if ($h -eq 'exited' -or $h -eq 'dead') { throw "the container stopped - see: scripts/logs.ps1" }
    }
    Start-Sleep -Seconds 2
  }
  throw "not healthy after $TimeoutSec s - see: scripts/logs.ps1"
}
