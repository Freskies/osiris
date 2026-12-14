param(
    [Parameter(Mandatory)]
    [ValidateSet('database', 'stop-database', 'api', 'frontend', 'go-tests', 'build', 'preview', 'smoke')]
    [string]$Task,
    [switch]$WaitForApi
)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

$localAPI = '127.0.0.1:8081'
if ($Task -eq 'api' -and -not $env:API_ADDR) {
    $env:API_ADDR = $localAPI
}
if ($Task -in 'frontend', 'preview' -and -not $env:API_PROXY_TARGET) {
    $env:API_PROXY_TARGET = "http://$localAPI"
}

function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)

    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Program exited with code $LASTEXITCODE."
    }
}

function Find-Go {
    $goCommand = Get-Command go.exe -ErrorAction SilentlyContinue
    if ($goCommand) { return $goCommand.Source }

    if ($env:GOROOT) {
        $go = Join-Path $env:GOROOT 'bin/go.exe'
        if (Test-Path -LiteralPath $go) { return $go }
    }

    $sdks = @(Get-ChildItem (Join-Path $env:USERPROFILE 'sdk') -Directory -Filter 'go*' -ErrorAction SilentlyContinue |
        ForEach-Object { Join-Path $_.FullName 'bin/go.exe' } |
        Where-Object { Test-Path -LiteralPath $_ })
    if ($sdks.Count -eq 1) { return $sdks[0] }

    throw 'Set GOROOT in the run configuration or add Go to PATH.'
}

function Start-Database {
    Invoke-Checked docker @('compose', 'up', '-d', '--wait', 'postgres')
}

function Initialize-Database {
    param([switch]$TestDatabase)

    $go = Find-Go
    $goose = Get-Command goose.exe -ErrorAction SilentlyContinue
    if ($goose) {
        $goosePath = $goose.Source
    } else {
        $goBin = Invoke-Checked $go @('env', 'GOBIN')
        if (-not $goBin) {
            $goPath = Invoke-Checked $go @('env', 'GOPATH')
            $goBin = Join-Path ($goPath -split ';')[0] 'bin'
        }
        $goosePath = Join-Path $goBin 'goose.exe'
        if (-not (Test-Path -LiteralPath $goosePath)) {
            throw 'Install Goose using the command in LOCAL_TESTING.md.'
        }
    }

    $compose = Invoke-Checked docker @('compose', 'config', '--format', 'json') | ConvertFrom-Json
    $postgres = $compose.services.postgres
    $user = $postgres.environment.POSTGRES_USER
    $password = $postgres.environment.POSTGRES_PASSWORD
    $port = $postgres.ports[0].published
    $database = $postgres.environment.POSTGRES_DB
    if ($TestDatabase) {
        $database = 'osiris_test'
        if ($postgres.environment.POSTGRES_DB -eq $database) {
            throw 'POSTGRES_DB must differ from osiris_test to run the integration tests.'
        }
    }

    Start-Database
    if ($TestDatabase) {
        $psql = @('compose', 'exec', '-T', 'postgres', 'psql', '-X', '-U', $user, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1')
        $exists = Invoke-Checked docker ($psql + @('-Atc', "SELECT 1 FROM pg_database WHERE datname = 'osiris_test'"))
        if ($exists -ne '1') {
            Invoke-Checked docker ($psql + @('-c', 'CREATE DATABASE osiris_test'))
        }
    }

    $encodedUser = [uri]::EscapeDataString($user)
    $encodedPassword = [uri]::EscapeDataString($password)
    $encodedDatabase = [uri]::EscapeDataString($database)
    $url = "postgres://${encodedUser}:${encodedPassword}@127.0.0.1:$port/${encodedDatabase}?sslmode=disable"
    Invoke-Checked $goosePath @('-dir', 'db/migrations', 'postgres', $url, 'up')
    if ($TestDatabase) {
        $env:TEST_DATABASE_URL = $url
    } else {
        $env:DATABASE_URL = $url
    }
}

if ($Task -in 'frontend', 'build', 'preview', 'smoke') {
    Set-Location web
    if (-not (Test-Path -LiteralPath 'node_modules/.bin/vite.cmd')) {
        Invoke-Checked npm.cmd @('ci')
    }
}

switch ($Task) {
    'database' { Start-Database }
    'stop-database' { Invoke-Checked docker @('compose', 'stop', 'postgres') }
    'api' {
        Initialize-Database
        $go = Find-Go
        Set-Location api
        if (-not $env:OSIRIS_ADMIN_PASSWORD) { $env:OSIRIS_ADMIN_PASSWORD = 'admin' }
        Invoke-Checked $go @('run', './cmd/osiris', 'seed-admin')
        Remove-Item Env:OSIRIS_ADMIN_PASSWORD
        $env:SESSION_SECURE = 'false'
        Invoke-Checked $go @('run', './cmd/osiris')
    }
    'frontend' {
        if ($WaitForApi) {
            $ready = "$($env:API_PROXY_TARGET.TrimEnd('/'))/api/ready"
            Write-Host "Waiting for Osiris API at $ready"
            $timer = [Diagnostics.Stopwatch]::StartNew()
            while ($true) {
                try {
                    $response = Invoke-RestMethod -Uri $ready -TimeoutSec 2
                    if ($response.status -eq 'ok') { break }
                    $reason = 'Unexpected readiness response'
                } catch {
                    $reason = $_.Exception.Message
                }
                if ($timer.Elapsed.TotalSeconds -ge 90) {
                    throw "API unavailable at $ready ($reason). Check the Osiris - API console."
                }
                Start-Sleep -Milliseconds 500
            }
        }
        Invoke-Checked npm.cmd @('run', 'dev')
    }
    'go-tests' {
        Initialize-Database -TestDatabase
        Set-Location api
        Invoke-Checked (Find-Go) @('test', '-count=1', '-v', './...')
    }
    'build' { Invoke-Checked npm.cmd @('run', 'build') }
    'preview' {
        Invoke-Checked npm.cmd @('run', 'build')
        Invoke-Checked npm.cmd @('run', 'preview', '--', '--port', '4173', '--strictPort')
    }
    'smoke' {
        if (-not $env:SMOKE_URL) { $env:SMOKE_URL = 'http://localhost:4173' }
        if (-not $env:SMOKE_PASSWORD) { $env:SMOKE_PASSWORD = 'admin' }
        Invoke-Checked npx.cmd @('--no-install', 'playwright', 'install', 'chromium')
        Invoke-Checked npx.cmd @('--no-install', 'playwright', 'test', 'tests/smoke.spec.ts', '--reporter=line')
    }
}
