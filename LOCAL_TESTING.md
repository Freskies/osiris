# Testing Osiris locally on Windows

You can run PostgreSQL in Docker Desktop, the Go API in PowerShell, and the frontend in Vite on the same machine. Start
here for day-to-day testing. A personal server is optional for testing the deployment workflow.

## Run from JetBrains on Windows

Open the repository root in GoLand or another JetBrains IDE with the **Shell Script** plugin enabled. With Docker
Desktop running and the prerequisites below installed, select a configuration in the Run menu and click **Play**.

- **Osiris - Start** builds the API from the files on disk, starts PostgreSQL, applies migrations, seeds the local
	admin on first use and launches the API and Vite in the background.
- **Osiris - Restart** stops this checkout's launcher-managed API, Vite and preview, then performs the same startup.
	Use it after changing Go code or migrations. PostgreSQL can stay running. Save any open drafts before restarting.
- **Osiris - Stop** stops those processes and PostgreSQL, keeping the database volume.

Wait for **Osiris ready**, then open or reload [Osiris](http://localhost:5173). Sign in with `admin` / `admin` on a
fresh database. The launcher exits after checking that the new API owns port 8081 and responds to `/api/ready`, then
checking the same endpoint through Vite on port 5173. Logs are in `tmp/local-testing/`. Use **Osiris - Stop** even
after the run console closes. These commands do not fetch changes from Git.

If a port is busy, try **Osiris - Restart**. If it remains busy, check the reported PID and close the conflicting
program in its own console. The launchers leave unrelated programs and manually compiled API binaries alone.
The manual commands below use the executable's default port, 8080.

| Run configuration                                      | What it does                                                                                             |
|--------------------------------------------------------|----------------------------------------------------------------------------------------------------------|
| **Osiris - API** / **Osiris - Frontend**               | Start either process separately.                                                                         |
| **Osiris - PostgreSQL** / **Osiris - Stop PostgreSQL** | Start or stop the development database and keep its volume.                                              |
| **Osiris - Go Tests**                                  | Apply migrations to a separate `osiris_test` database and run the Go tests, including integration tests. |
| **Osiris - Frontend Build**                            | Type-check and build the frontend.                                                                       |
| **Osiris - Frontend Preview**                          | Build and serve the frontend at `http://localhost:4173`. Leave the API running.                          |
| **Osiris - Smoke Test**                                | Install Chromium if needed and run Playwright. Start the API and preview first.                          |

For standalone configurations, the IDE's **Stop** button stops the selected process. **Osiris - Stop PostgreSQL**
only stops the database. The API and test configurations read the resolved connection settings from Compose.
If Go is installed only through the IDE and the launcher cannot find it, set `GOROOT` to the SDK folder in **Run >
Edit Configurations** for the API and Go tests. Set `SMOKE_PASSWORD` in the smoke configuration if your local admin
uses a different password. Use the manual commands below to rerun `npm ci` after the lockfile changes.

## Prerequisites

- Go 1.25 or newer and Node.js 20.19+ on the 20.x line, or 22.12 or newer.
- Docker Desktop running with Linux containers. Run `docker compose version` to check that Compose is available.
- Goose. From the repository root, install the version used by CI. If PowerShell cannot find `goose` afterward, add the
	install directory to your session's PATH as shown below.

```powershell
go install -tags='no_clickhouse no_libsql no_mssql no_mysql no_sqlite3 no_vertica no_ydb' github.com/pressly/goose/v3/cmd/goose@v3.26.0
$goBin = go env GOBIN
if (-not $goBin)
{
	$goBin = Join-Path ((go env GOPATH) -split ';')[0] 'bin'
}
$env:Path = "$goBin;$env:Path"
goose -version
```

The commands below assume the default values in [.env.example](.env.example). If you override them in a root `.env`
file, update the connection strings to match. Use fictitious data and keep the sample credentials on your machine.

## 1. Start PostgreSQL and the API

Open PowerShell at the repository root. Start the database and apply the migrations. Then seed the development admin and
start the API in the same terminal.

```powershell
docker compose up -d --wait postgres
$env:DATABASE_URL = 'postgres://osiris:osiris_dev@127.0.0.1:5432/osiris?sslmode=disable'
goose -dir db/migrations postgres $env:DATABASE_URL up

Set-Location api
$env:OSIRIS_ADMIN_PASSWORD = 'admin'
go run ./cmd/osiris seed-admin
Get-Content -Raw ../db/dev-rds.sql | docker compose exec -T postgres sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
Remove-Item Env:OSIRIS_ADMIN_PASSWORD
$env:SESSION_SECURE = 'false'
go run ./cmd/osiris
```

`seed-admin` creates the account once. If you reuse a database where the account already exists, use its existing
password. `SESSION_SECURE=false` allows the browser to use the session cookie over local HTTP.

## 2. Start the frontend and check login

Open a second PowerShell terminal at the repository root.

```powershell
curl.exe --fail http://127.0.0.1:8080/api/health
curl.exe --fail http://127.0.0.1:8080/api/ready

Set-Location web
npm.cmd ci
npm.cmd run dev
```

`/api/health` checks that the Go process is responding. `/api/ready` also checks the database and login schema. Open the
URL printed by Vite, usually `http://localhost:5173`. Sign in with `admin` / `admin` and open **Scrivania**.
The development launcher loads `db/dev-rds.sql` once for each new demonstration site. It grants the local
admin access to those sites and adds fictitious drafts. Keep this fixture out of production. Membership in
Admin alone grants no RDS access. RdS and Custom & Logistics cover all sites. Only the receiving and
shipping office requires explicit sites. See [operational roles](documentation/implementation/RUOLI.md). Try **Nuova
RDS**, add a material, press Ctrl+S in the quantity cell and
reload the resulting URL. In **Utenti → Aggiungi utente**, create a fictitious account, assign its roles and
save the permissions. Sign in with the new credentials to check access. The **Amministratore** checkbox
is independent of operational roles.

## 3. Run automated checks

From the repository root, with the development PostgreSQL container running, create a separate test database. Run the
`CREATE DATABASE` command once per Compose volume. Apply migrations again after changing the schema.

```powershell
docker compose config --quiet
docker compose exec -T postgres psql -U osiris -d postgres -v ON_ERROR_STOP=1 -c 'CREATE DATABASE osiris_test'
$env:TEST_DATABASE_URL = 'postgres://osiris:osiris_dev@127.0.0.1:5432/osiris_test?sslmode=disable'
goose -dir db/migrations postgres $env:TEST_DATABASE_URL up

Set-Location api
go test -count=1 -v ./...
Remove-Item Env:TEST_DATABASE_URL
```

The database login test inserts fixture accounts, including an admin with a known test password. Without
`TEST_DATABASE_URL`, Go skips that test. For a schema change, also test the upgrade from the previous schema with
fictitious existing records. The [CI workflow](.github/workflows/ci.yml) shows how the project exercises both a clean
install and an upgrade.

In the frontend terminal, stop Vite with **Ctrl+C** and run the following from `web/`, leaving the API running.

```powershell
npm.cmd run build
npx.cmd --no-install playwright install chromium
```

In a third terminal, run `npm.cmd run preview -- --port 4173 --strictPort` from `web/`. Preview forwards API requests to
the running Go process. Return to the frontend terminal and run Playwright.

```powershell
$env:SMOKE_URL = 'http://localhost:4173'
$env:SMOKE_PASSWORD = 'admin'
npx.cmd --no-install playwright test tests/smoke.spec.ts --reporter=line
```

Set `SMOKE_PASSWORD` to the password for your local admin so Playwright exercises invalid login, valid login, session
persistence, and logout.

## Troubleshooting and shutdown

- If Docker reports that it cannot connect to the engine, open Docker Desktop and wait for it to finish starting. Then
	retry `docker compose up -d --wait postgres`.
- If Docker cannot bind port 5432, set `POSTGRES_PORT=55432` (or another free port) in the root `.env` file and
	run **Osiris - Start** again. The JetBrains launchers pick up the port automatically. When running the manual
	PowerShell commands, use the same port in both PostgreSQL URLs.
- For custom ports, use the standalone configurations. Set `API_ADDR` in the API and `API_PROXY_TARGET`
	in the frontend and preview environments to the same free port.
	For manual Vite runs you can set `API_PROXY_TARGET` in `web/.env.local`.
	Restart the API and Vite, and use that port for direct API checks.
- When finished, stop the Go and Vite processes with **Ctrl+C**. Run `docker compose stop postgres` from the repository
	root to stop PostgreSQL and keep the data for next time.

## When to use a personal server

Use the [deployment runbook](deploy/README.md) when you need to test the Linux service, HTTPS, or the release and
rollback workflow. Create separate staging credentials and a separate PostgreSQL database for that machine.
