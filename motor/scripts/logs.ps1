<#
.SYNOPSIS
  Follow the server log (the engine's job output goes to the job logs in the editor; failures land here too).
.EXAMPLE
  scripts/logs.ps1                 # last 200 lines, then follow
  scripts/logs.ps1 -NoFollow -Tail 500
#>
param([int]$Tail = 200, [switch]$NoFollow, [switch]$Gpu, [switch]$Traefik, [string]$EnvFile)
. (Join-Path $PSScriptRoot 'common.ps1')
Assert-Docker
if (-not $EnvFile -and (Test-Path (Join-Path $Root '.env'))) { $EnvFile = Join-Path $Root '.env' }
$compose = Get-ComposeArgs -Gpu:$Gpu -Traefik:$Traefik -EnvFile $EnvFile
$a = @('logs', '--tail', "$Tail", '--timestamps')
if (-not $NoFollow) { $a += '-f' }
& docker @compose @a reel-studio
