<#
.SYNOPSIS
  Build (when needed) and start Reel Studio in Docker. Safe to run again: data lives in volumes and your media folder.
.EXAMPLE
  scripts/up.ps1                      # build if the image is missing, start, wait until healthy
  scripts/up.ps1 -Build               # rebuild the image first (after pulling new code: prefer scripts/update.ps1)
  scripts/up.ps1 -SeedModels "C:/Users/me/reel-studio/vendor/models" -SeedMusic "C:/Users/me/reel-studio/library/music"
  scripts/up.ps1 -Gpu                 # NVIDIA GPU (docker-compose.gpu.yml)
#>
param(
  [switch]$Build,
  [switch]$Gpu,
  [switch]$Traefik,
  [string]$EnvFile,
  [string]$SeedModels,
  [string]$SeedMusic
)
. (Join-Path $PSScriptRoot 'common.ps1')
Assert-Docker

if (-not $EnvFile) {
  $EnvFile = Join-Path $Root '.env'
  if (-not (Test-Path $EnvFile)) {
    Copy-Item (Join-Path $Root '.env.example') $EnvFile
    Write-Host "created .env from .env.example - check REEL_MEDIA_DIR and REEL_PORT in it, then run this again if needed"
  }
}
$compose = Get-ComposeArgs -Gpu:$Gpu -Traefik:$Traefik -EnvFile $EnvFile
$project = Get-EnvValue $EnvFile 'REEL_PROJECT' 'reel-studio'
$tag = if ($Gpu) { Get-EnvValue $EnvFile 'REEL_IMAGE_TAG_GPU' 'cuda' } else { Get-EnvValue $EnvFile 'REEL_IMAGE_TAG' 'latest' }
$image = "reel-studio:$tag"

$sw = [Diagnostics.Stopwatch]::StartNew()
$have = docker image inspect $image --format '{{.Id}}' 2>$null
if ($Build -or -not $have) {
  Write-Host "building $image ..."
  & docker @compose build
  if ($LASTEXITCODE -ne 0) { throw 'build failed' }
  Write-Host ("build: {0:n0} s" -f $sw.Elapsed.TotalSeconds)
}

# optional: fill the models / music volumes from an existing checkout instead of downloading (only missing files)
function Seed-Volume([string]$Volume, [string]$Target, [string]$From) {
  if (-not $From) { return }
  if (-not (Test-Path $From)) { throw "not found: $From" }
  Write-Host "seeding $Volume from $From"
  # created with compose's labels, so `docker compose up` adopts it as its own volume
  docker volume inspect $Volume *> $null
  if ($LASTEXITCODE -ne 0) {
    docker volume create --label "com.docker.compose.project=$project" --label "com.docker.compose.volume=$($Volume.Substring($project.Length + 1))" $Volume | Out-Null
  }
  docker run --rm --entrypoint sh -v "${Volume}:${Target}" -v "${From}:/seed:ro" $image -c "cp -rn /seed/. $Target/ && du -sh $Target"
  if ($LASTEXITCODE -ne 0) { throw "seeding $Volume failed" }
}
Seed-Volume "${project}_models" '/app/vendor/models' $SeedModels
Seed-Volume "${project}_music" '/app/library/music' $SeedMusic

$t0 = $sw.Elapsed.TotalSeconds
& docker @compose up -d
if ($LASTEXITCODE -ne 0) { throw 'docker compose up failed' }
$ready = Wait-Healthy $compose
$url = if ($Traefik) { 'https://' + (Get-EnvValue $EnvFile 'REEL_DOMAIN' '<REEL_DOMAIN>') } else { 'http://127.0.0.1:' + (Get-EnvValue $EnvFile 'REEL_PORT' '5178') }
Write-Host ("ready in {0:n1} s - editor: {1}" -f $ready, $url)
