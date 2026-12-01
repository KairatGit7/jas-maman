$ErrorActionPreference = 'Stop'

function Get-Sha256([string]$File) {
    $stream = [IO.File]::OpenRead($File)
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
    finally { $sha.Dispose(); $stream.Dispose() }
}

function Test-JasServer([string]$Address, [string]$Instance) {
    try {
        $request = [Net.WebRequest]::CreateHttp($Address)
        $request.Method = 'HEAD'
        $request.Proxy = $null
        $request.AllowAutoRedirect = $false
        $request.Timeout = 1000
        $response = $request.GetResponse()
        try { return $response.Headers['X-Jas-Maman-Instance'] -ceq $Instance }
        finally { $response.Dispose() }
    } catch [Net.WebException] { return $false }
}

try {
    $project = Split-Path -Parent $PSScriptRoot
    Set-Location -LiteralPath $project
    $version = '22.23.5'
    $archName = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
    $arch = switch ($archName) {
        'AMD64' { 'x64' }
        'ARM64' { 'arm64' }
        default { throw "Unsupported Windows architecture: $archName. Use x64 or ARM64." }
    }
    $archiveName = "node-v$version-win-$arch"
    $runtime = Join-Path $project ".runtime\$archiveName"
    $node = Join-Path $runtime 'node.exe'
    $npm = Join-Path $runtime 'node_modules\npm\bin\npm-cli.js'

    if ((Test-Path (Join-Path $project 'site\index.html')) -and (Test-Path (Join-Path $project 'node.exe'))) {
        $portable = Join-Path $project 'node.exe'
        & $portable (Join-Path $PSScriptRoot 'serve-demo.mjs')
        exit $LASTEXITCODE
    }

    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $pathBytes = [Text.Encoding]::UTF8.GetBytes($project.ToLowerInvariant())
        $instance = [BitConverter]::ToString($sha.ComputeHash($pathBytes)).Replace('-', '').ToLowerInvariant()
    } finally { $sha.Dispose() }

    $port = $null
    foreach ($candidate in 5173..5183) {
        $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $candidate)
        try {
            $probe.Start()
            if ($null -eq $port) { $port = $candidate }
        } catch [Net.Sockets.SocketException] {
            $address = "http://127.0.0.1:$candidate/"
            if (Test-JasServer $address $instance) {
                Write-Host "Jas Maman is already running at $address. Opening it in your browser."
                Start-Process $address
                exit 0
            }
        } finally { $probe.Stop() }
    }
    if ($null -eq $port) { throw 'All local ports from 5173 to 5183 are busy. Free one of them and launch again.' }

    $systemNode = Get-Command node.exe -ErrorAction SilentlyContinue
    $systemNpm = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if ($systemNode -and $systemNpm) {
        $detected = (& $systemNode.Source -p 'process.versions.node' | Select-Object -Last 1)
        $candidateNpm = Join-Path (Split-Path -Parent $systemNpm.Source) 'node_modules\npm\bin\npm-cli.js'
        if ($detected -match '^\d+\.\d+\.\d+$' -and [version]$detected -ge [version]'22.12.0' -and (Test-Path $candidateNpm)) {
            $node = $systemNode.Source
            $npm = $candidateNpm
        }
    }

    if (!(Test-Path $node) -or !(Test-Path $npm)) {
        Write-Host "Preparing portable Node.js $version ($arch). Internet is required on the first run."
        $cache = Join-Path $project '.runtime'
        New-Item -ItemType Directory -Path $cache -Force | Out-Null
        $zip = Join-Path $cache "$archiveName.zip"
        $expected = if ($arch -eq 'x64') {
            '4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3'
        } else {
            'c1856817f611738c77534efbff8a5a17990593eab24046bc8d2c23a77a160d13'
        }
        if (!(Test-Path $zip) -or (Get-Sha256 $zip) -ne $expected) {
            & curl.exe --fail --location --silent --show-error --max-time 120 "https://nodejs.org/dist/v$version/$archiveName.zip" --output $zip
            if ($LASTEXITCODE -ne 0) { throw 'Could not download Node.js. Check internet access to nodejs.org and try again.' }
        }
        if ((Get-Sha256 $zip) -ne $expected) {
            throw "Node.js download failed its SHA-256 integrity check. Check the connection and launch again."
        }
        & tar.exe -xf $zip -C $cache
        if ($LASTEXITCODE -ne 0) { throw 'Could not extract the verified Node.js archive. Check available disk space.' }
    }

    $env:Path = "$(Split-Path -Parent $node);$env:Path"
    $lock = Join-Path $project 'package-lock.json'
    if (!(Test-Path $lock)) { throw 'package-lock.json is missing. Restore the original project files.' }
    $stamp = Join-Path $project 'node_modules\.jas-maman-lock'
    $lockHash = Get-Sha256 $lock
    $installedHash = if (Test-Path $stamp) { [IO.File]::ReadAllText($stamp) }
    $needsInstall = !(Test-Path 'node_modules\vite\bin\vite.js') -or !$installedHash -or $installedHash.Trim() -ne $lockHash
    if (!$needsInstall) {
        & $node $npm ls --depth=0 --silent *> $null
        $needsInstall = $LASTEXITCODE -ne 0
    }
    if ($needsInstall) {
        Write-Host 'Installing project dependencies from package-lock.json...'
        & $node $npm ci --no-fund --prefer-offline
        if ($LASTEXITCODE -ne 0) { throw 'npm ci failed. Check the npm output above. Close running development servers if Windows reports locked files.' }
        [IO.File]::WriteAllText($stamp, $lockHash, [Text.Encoding]::ASCII)
    }
    Write-Host "Starting Jas Maman at http://127.0.0.1:$port. Keep this window open."
    & $node 'node_modules/vite/bin/vite.js' --port $port --open
    if ($LASTEXITCODE -ne 0) { throw "Vite could not start on port $port. Check the output above and launch again." }
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
