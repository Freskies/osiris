param(
	[Parameter(Mandatory)]
	[ValidateSet('start', 'stop', 'restart', 'database', 'stop-database', 'api', 'frontend',
		'go-tests', 'build', 'preview', 'smoke')]
	[string]$Task
)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

$localAPI = '127.0.0.1:8081'
$root = $PWD.Path
$runtime = Join-Path $root 'tmp\local-testing'
$binary = Join-Path $runtime 'osiris.exe'
$vite = Join-Path $root 'web\node_modules\vite\bin\vite.js'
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

function Initialize-Web {
	Set-Location (Join-Path $root 'web')
	if (-not (Test-Path -LiteralPath 'node_modules/.bin/vite.cmd') -or
		-not (Test-Path -LiteralPath 'node_modules/react-hook-form') -or
		-not (Test-Path -LiteralPath 'node_modules/big.js')) {
		Invoke-Checked npm.cmd @('ci')
	}
}

function Initialize-Api {
	New-Item -ItemType Directory -Force -Path $runtime | Out-Null
	Set-Location (Join-Path $root 'api')
	Invoke-Checked (Find-Go) @('build', '-o', $binary, './cmd/osiris')
	Set-Location $root
	Initialize-Database
	Set-Location api
	if (-not $env:OSIRIS_ADMIN_PASSWORD) { $env:OSIRIS_ADMIN_PASSWORD = 'admin' }
	Invoke-Checked $binary @('seed-admin')
	Remove-Item Env:OSIRIS_ADMIN_PASSWORD
	Get-Content -Raw ../db/dev-rds.sql | docker compose exec -T postgres sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
	if ($LASTEXITCODE -ne 0) { throw 'Could not load the development RDS sites.' }
	$env:SESSION_SECURE = 'false'
}

function Stop-LocalApps {
	# Match this checkout's entry points, never terminate a process by port alone.
	$entry = [regex]::Escape($vite)
	$pattern = '^(?:"[^"]+"|\S+)\s+"?' + $entry + '"?(?:\s|$)'
	$nodes = Get-CimInstance Win32_Process -Filter "Name='node.exe'"
	foreach ($node in $nodes) {
		if ($node.CommandLine -match $pattern) {
			$process = Get-Process -Id $node.ProcessId -ErrorAction SilentlyContinue
			if ($process -and [Math]::Abs(($process.StartTime - $node.CreationDate).Ticks) -lt 10) {
				Stop-Process -InputObject $process
				$process.WaitForExit()
			}
		}
	}
	foreach ($process in Get-Process -Name osiris -ErrorAction SilentlyContinue) {
		if ($process.Path -eq $binary) {
			Stop-Process -InputObject $process
			$process.WaitForExit()
		}
	}
}

function Wait-LocalService {
	param($Process, [int]$Port, [string]$Url)

	$timer = [Diagnostics.Stopwatch]::StartNew()
	while ($timer.Elapsed.TotalSeconds -lt 90) {
		if ($Process.HasExited) { throw "Process exited on port $Port. Check logs in $runtime." }
		$listeners = Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq $Port
		if ($listeners) {
			if ($listeners | Where-Object OwningProcess -ne $Process.Id) {
				throw "Another process owns port $Port."
			}
			try {
				$response = Invoke-RestMethod -Uri "$Url/api/ready" -TimeoutSec 2
				if ($response.status -eq 'ok' -and -not $Process.HasExited) { return }
			} catch {
				# The listener may be up before the application is ready.
			}
		}
		Start-Sleep -Milliseconds 500
	}
	throw "Timed out waiting for $Url. Check logs in $runtime."
}

function Start-LocalApps {
	foreach ($listener in Get-NetTCPConnection -State Listen) {
		if ($listener.LocalPort -in 8081, 5173) {
			throw "Port $($listener.LocalPort) in use by PID $($listener.OwningProcess). Try Osiris - Restart or check that process."
		}
	}
	$env:API_ADDR = $localAPI
	$env:API_PROXY_TARGET = "http://$localAPI"
	Initialize-Api
	$api = Start-Process $binary -WindowStyle Hidden -PassThru -WorkingDirectory $PWD.Path `
		-RedirectStandardOutput "$runtime\api.log" -RedirectStandardError "$runtime\api.err.log"
	$frontend = $null
	try {
		Wait-LocalService $api 8081 $env:API_PROXY_TARGET
		Initialize-Web
		$frontend = Start-Process node.exe -ArgumentList "`"$vite`" --port 5173 --strictPort" `
			-WindowStyle Hidden -PassThru -WorkingDirectory $PWD.Path `
			-RedirectStandardOutput "$runtime\vite.log" -RedirectStandardError "$runtime\vite.err.log"
		Wait-LocalService $frontend 5173 'http://localhost:5173'
		if ($api.HasExited) { throw "API exited. Check logs in $runtime." }
		Write-Host "Osiris ready at http://localhost:5173 (API PID $($api.Id), Vite PID $($frontend.Id))"
	} catch {
		foreach ($process in $frontend, $api) {
			if ($process -and -not $process.HasExited) { Stop-Process -InputObject $process }
		}
		throw
	}
}

if ($Task -in 'start', 'stop', 'restart') {
	$mutex = New-Object System.Threading.Mutex($false, 'Local\OsirisLocalTesting')
	try {
		if (-not $mutex.WaitOne(0)) { throw 'Another Osiris launcher is busy. Wait for it to finish.' }
		try {
			if ($Task -ne 'start') { Stop-LocalApps }
			if ($Task -eq 'stop') {
				Invoke-Checked docker @('compose', 'stop', 'postgres')
			} else {
				Start-LocalApps
			}
		} finally {
			$mutex.ReleaseMutex()
		}
	} finally {
		$mutex.Dispose()
	}
	return
}

if ($Task -in 'frontend', 'build', 'preview', 'smoke') { Initialize-Web }

switch ($Task) {
	'database' { Start-Database }
	'stop-database' { Invoke-Checked docker @('compose', 'stop', 'postgres') }
	'api' {
		Initialize-Api
		Invoke-Checked $binary @()
	}
	'frontend' { Invoke-Checked node.exe @($vite, '--port', '5173', '--strictPort') }
	'go-tests' {
		Initialize-Database -TestDatabase
		Set-Location api
		Invoke-Checked (Find-Go) @('test', '-count=1', '-v', './...')
	}
	'build' { Invoke-Checked npm.cmd @('run', 'build') }
	'preview' {
		Invoke-Checked npm.cmd @('run', 'build')
		Invoke-Checked node.exe @($vite, 'preview', '--port', '4173', '--strictPort')
	}
	'smoke' {
		if (-not $env:SMOKE_URL) { $env:SMOKE_URL = 'http://localhost:4173' }
		if (-not $env:SMOKE_PASSWORD) { $env:SMOKE_PASSWORD = 'admin' }
		Invoke-Checked npx.cmd @('--no-install', 'playwright', 'install', 'chromium')
		Invoke-Checked npx.cmd @('--no-install', 'playwright', 'test', 'tests/smoke.spec.ts', '--reporter=line')
	}
}
