<#
.SYNOPSIS
  Update with zero data loss: back up the state volume, (optionally) pull the code, rebuild, restart, and roll back
  to the previous image when the new one does not become healthy. Media (bind mount) and volumes are never removed.
.EXAMPLE
  scripts/update.ps1                  # rebuild from the current checkout
  scripts/update.ps1 -Pull            # git pull --ff-only first
  scripts/update.ps1 -NoBackup
#>
param([switch]$Pull, [switch]$NoBackup, [switch]$Gpu, [switch]$Traefik, [string]$EnvFile)
. (Join-Path $PSScriptRoot 'common.ps1')
Assert-Docker
if (-not $EnvFile -and (Test-Path (Join-Path $Root '.env'))) { $EnvFile = Join-Path $Root '.env' }
$compose = Get-ComposeArgs -Gpu:$Gpu -Traefik:$Traefik -EnvFile $EnvFile
$project = Get-EnvValue $EnvFile 'REEL_PROJECT' 'reel-studio'
$tag = if ($Gpu) { Get-EnvValue $EnvFile 'REEL_IMAGE_TAG_GPU' 'cuda' } else { Get-EnvValue $EnvFile 'REEL_IMAGE_TAG' 'latest' }
$image = "reel-studio:$tag"

if ($Pull) {
  git -C $Root pull --ff-only
  if ($LASTEXITCODE -ne 0) { throw 'git pull failed (local changes?) - nothing was changed' }
}

if (-not $NoBackup) {
  $dir = Join-Path $Root 'backups'
  New-Item -ItemType Directory -Force $dir | Out-Null
  $name = "state-$(Get-Date -Format yyyyMMdd-HHmmss).tgz"
  # the state volume: projects registry, trash index, uploads in progress, machine profile (fx thumbs are skipped: cache)
  docker image inspect $image *> $null
  $tool = if ($LASTEXITCODE -eq 0) { $image } else { 'python:3.13-slim-trixie' }
  docker run --rm --user 0 --entrypoint sh -v "${project}_state:/state:ro" -v "${dir}:/backup" $tool `
    -c "tar czf /backup/$name -C /state --exclude=./fx-thumbs --exclude=./preview-fonts ."
  if ($LASTEXITCODE -ne 0) { throw 'backup failed - nothing was changed' }
  Write-Host "state backed up to backups/$name"
}

# keep the running image as :previous for a rollback
docker image inspect $image *> $null
$hadOld = $LASTEXITCODE -eq 0
if ($hadOld) { docker tag $image "reel-studio:previous-$tag" | Out-Null }

$sw = [Diagnostics.Stopwatch]::StartNew()
& docker @compose build --pull
if ($LASTEXITCODE -ne 0) { throw 'build failed - the running container was not touched' }
Write-Host ("build: {0:n0} s" -f $sw.Elapsed.TotalSeconds)
& docker @compose up -d
try {
  $t = Wait-Healthy $compose 300
  Write-Host ("updated, healthy after {0:n1} s" -f $t)
} catch {
  if (-not $hadOld) { throw }
  Write-Warning "the new image is not healthy ($_) - rolling back"
  docker tag "reel-studio:previous-$tag" $image | Out-Null
  & docker @compose up -d --no-build --force-recreate
  Wait-Healthy $compose 300 | Out-Null
  throw 'rolled back to the previous image; see scripts/logs.ps1 for why the new one failed'
}
