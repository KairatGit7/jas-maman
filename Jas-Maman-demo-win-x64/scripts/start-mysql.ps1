$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location -LiteralPath $project
$python = Join-Path $project '.venv\Scripts\python.exe'
$runtime = Join-Path $project '.runtime'

function Invoke-Checked([string] $Executable, [string[]] $Arguments) {
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Command failed: $Executable ($LASTEXITCODE)" }
}

function Get-Sha256([string] $Path) {
    $stream = [IO.File]::OpenRead($Path)
    $sha = [Security.Cryptography.SHA256]::Create()
    try { [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
    finally { $sha.Dispose(); $stream.Dispose() }
}

function Install-Python {
    $version = '3.13.17'
    $cache = Join-Path $env:LOCALAPPDATA 'JasMaman\downloads'
    $installer = Join-Path $cache "python-$version-amd64.exe"
    $checksum = '5da012101ba2e17113a9a1cd901e9ce1441086f2b7ecb5de06ec94163899a190'
    New-Item -ItemType Directory -Force -Path $cache | Out-Null
    if (!(Test-Path -LiteralPath $installer) -or (Get-Sha256 $installer) -ne $checksum) {
        Write-Host 'Downloading Python...'
        Invoke-Checked 'curl.exe' @('--fail', '--location', '--silent', '--show-error', '--retry', '2',
            '--output', $installer, "https://www.python.org/ftp/python/$version/python-$version-amd64.exe")
    }
    if ((Get-Sha256 $installer) -ne $checksum) { throw 'Python installer checksum mismatch.' }
    $arguments = @('/quiet', 'InstallAllUsers=0', 'PrependPath=0', 'Include_launcher=0', 'Include_test=0')
    $process = Start-Process -FilePath $installer -ArgumentList $arguments -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Python installation failed ($($process.ExitCode))." }
}

function Install-VisualCppRuntime {
    $system = [Environment]::SystemDirectory
    if ((Test-Path -LiteralPath (Join-Path $system 'msvcp140.dll')) -and
        (Test-Path -LiteralPath (Join-Path $system 'vcruntime140_1.dll'))) { return }

    $cache = Join-Path $env:LOCALAPPDATA 'JasMaman\downloads'
    New-Item -ItemType Directory -Force -Path $cache | Out-Null
    $installer = Join-Path $cache 'vc_redist.x64.exe'
    Write-Host 'Preparing the Microsoft Visual C++ runtime...'
    Invoke-Checked 'curl.exe' @('--fail', '--location', '--silent', '--show-error', '--retry', '2',
        '--output', $installer, 'https://aka.ms/vc14/vc_redist.x64.exe')
    Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1')
    $signature = Get-AuthenticodeSignature -LiteralPath $installer
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'CN=Microsoft Corporation(?:,|$)') {
        throw 'Microsoft Visual C++ installer signature verification failed.'
    }
    $process = Start-Process -FilePath $installer -ArgumentList '/install', '/quiet', '/norestart' -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -eq 3010) { throw 'Restart Windows to finish installing Microsoft Visual C++, then open START.bat again.' }
    if ($process.ExitCode -ne 0) { throw "Microsoft Visual C++ installation failed ($($process.ExitCode))." }
}

if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') { throw 'This launcher requires 64-bit Windows on x64.' }
$sha = [Security.Cryptography.SHA256]::Create()
try {
    $pathBytes = [Text.Encoding]::UTF8.GetBytes($project.ToLowerInvariant())
    $projectId = [BitConverter]::ToString($sha.ComputeHash($pathBytes)).Replace('-', '')
} finally { $sha.Dispose() }
$mutex = New-Object System.Threading.Mutex($false, "Local\JasMaman-$projectId")
$ownsMutex = $false
try {
    try { $ownsMutex = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $ownsMutex = $true }
    if (!$ownsMutex) {
        Write-Host 'METHOD SPACE is already running for this folder.'
        exit 0
    }

    Install-VisualCppRuntime
    if (!(Test-Path -LiteralPath $python)) {
        $basePython = Join-Path $env:LOCALAPPDATA 'Programs\Python\Python313\python.exe'
        if (!(Test-Path -LiteralPath $basePython)) { Install-Python }
        Write-Host 'Creating the Python environment...'
        Invoke-Checked $basePython @('-m', 'venv', '.venv')
    }

    New-Item -ItemType Directory -Force -Path $runtime | Out-Null
    $marker = Join-Path $runtime 'requirements.sha256'
    $expected = Get-Sha256 (Join-Path $project 'requirements.txt')
    $installed = if (Test-Path -LiteralPath $marker) { (Get-Content -LiteralPath $marker -Raw).Trim() }
    if ($installed -ne $expected) {
        Write-Host 'Installing application dependencies...'
        Invoke-Checked $python @('-m', 'pip', 'install', '--disable-pip-version-check', '-r', 'requirements.txt')
        Set-Content -LiteralPath $marker -Value $expected -Encoding Ascii
    }

    Invoke-Checked $python @('-m', 'app.setup_windows')
} finally {
    if ($ownsMutex) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
