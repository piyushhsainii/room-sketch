param([ValidateSet('before','after')][string]$Capture, [switch]$Fps, [switch]$ExteriorOnly, [switch]$GamingOnly)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if ((Get-Location).Path -ne $root) { throw 'Run this script from the RoomSketch repository root.' }
$config = 'next.config.ts'
$original = [IO.File]::ReadAllBytes((Resolve-Path $config))
$ts = [IO.File]::ReadAllBytes((Resolve-Path 'tsconfig.json'))
$nextEnv = Join-Path $root 'next-env.d.ts'
$originalNextEnv = if (Test-Path -LiteralPath $nextEnv) { ,([IO.File]::ReadAllBytes($nextEnv)) } else { $null }
$previousDist = $env:ROOMSKETCH_INSPECTION_DIST
$next = (New-Item -ItemType Directory -Path '.next' -Force).FullName
$fixture = Join-Path (Get-Location) 'app/qa-inspection'
if (Test-Path -LiteralPath $fixture) { throw 'Test route already exists.' }
$server = $null
try {
  New-Item -ItemType Directory -Path $fixture | Out-Null
  Copy-Item -LiteralPath 'scripts/inspection-ui-fixture.tsx' -Destination (Join-Path $fixture 'page.tsx')
  $extra = @"
const nextConfig = {
  ...(process.env.ROOMSKETCH_INSPECTION_DIST && {
    distDir: process.env.ROOMSKETCH_INSPECTION_DIST,
    devIndicators: false as const,
  }),
"@
  (Get-Content $config -Raw).Replace('const nextConfig = {',$extra) | Set-Content $config
  $env:ROOMSKETCH_INSPECTION_DIST = '.next/follow-up-ui'
  $server = Start-Process -FilePath (Get-Command node).Source -ArgumentList 'node_modules/next/dist/bin/next dev --port 3119' -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $next 'follow-up-stdout.log') -RedirectStandardError (Join-Path $next 'follow-up-stderr.log')
  $ready = $false
  $deadline = (Get-Date).AddSeconds(60)
  while ((Get-Date) -lt $deadline) {
    if ($server.HasExited) { throw 'Local fixture server exited.' }
    try {
      $request = Invoke-WebRequest -Uri 'http://localhost:3119/qa-inspection?render=demand' -TimeoutSec 20 -UseBasicParsing
      if ($request.StatusCode -eq 200) { $ready = $true; break }
    } catch { Start-Sleep -Milliseconds 250 }
  }
  if (!$ready) { throw 'The local inspection fixture did not respond.' }
  $runnerArgs = @()
  if ($Capture) { $runnerArgs += "--capture=$Capture" }
  if ($Fps) { $runnerArgs += '--fps' }
  if ($ExteriorOnly) { $runnerArgs += '--exterior-only' }
  if ($GamingOnly) { $runnerArgs += '--gaming-only' }
  node scripts/inspection-ui.mjs @runnerArgs
  $result = $LASTEXITCODE
} finally {
  if ($server -and -not $server.HasExited) { & taskkill /PID $server.Id /T /F | Out-Null }
  [IO.File]::WriteAllBytes((Resolve-Path $config), $original)
  [IO.File]::WriteAllBytes((Resolve-Path 'tsconfig.json'), $ts)
  $env:ROOMSKETCH_INSPECTION_DIST = $previousDist
  if ($null -ne $originalNextEnv) { [IO.File]::WriteAllBytes($nextEnv, $originalNextEnv) }
  elseif (Test-Path -LiteralPath $nextEnv) { Remove-Item -LiteralPath $nextEnv }
  Remove-Item -LiteralPath (Join-Path $fixture 'page.tsx') -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $fixture -ErrorAction SilentlyContinue
}
exit $result
