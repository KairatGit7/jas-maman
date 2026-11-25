$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location -LiteralPath $project
$python = Join-Path $project '.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $python)) {
    Write-Error 'Prepare the FastAPI environment first. See the parent README.md.'
}
$launchArgs = @('-m', 'app.run_portal')
if ($env:JAS_NO_BROWSER -eq '1') { $launchArgs += '--no-browser' }
& $python @launchArgs
exit $LASTEXITCODE
