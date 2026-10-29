<#
.SYNOPSIS
  Stop Reel Studio. Volumes (state, models, music, whisper cache) and your media folder are kept.
.EXAMPLE
  scripts/down.ps1
  scripts/down.ps1 -DeleteData        # also deletes the volumes (asks first; your media folder is never touched)
#>
param([switch]$Gpu, [switch]$Traefik, [string]$EnvFile, [switch]$DeleteData)
. (Join-Path $PSScriptRoot 'common.ps1')
Assert-Docker
if (-not $EnvFile -and (Test-Path (Join-Path $Root '.env'))) { $EnvFile = Join-Path $Root '.env' }
$compose = Get-ComposeArgs -Gpu:$Gpu -Traefik:$Traefik -EnvFile $EnvFile
if ($DeleteData) {
  $ok = Read-Host 'Delete the state, models, music and cache volumes? (type yes)'
  if ($ok -ne 'yes') { Write-Host 'kept'; & docker @compose down; exit $LASTEXITCODE }
  & docker @compose down -v
} else {
  & docker @compose down
}
exit $LASTEXITCODE
