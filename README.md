# Osiris

Osiris is an internal web application for staff across the company's sites and departments.

## Repository layout

One Git repository contains two applications that can run independently, along with the database schema. Every component
has its own README.md file for documentation.

| Path                        | Contents                                                                                                                                                                                                       |
|-----------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `web/`                      | The React and TypeScript application, built with Refine and Vite. It contains pages, forms, grids, keyboard shortcuts, and the `dataProvider` that translates Refine operations into HTTP requests to the API. |
| `api/`                      | The Go service. It exposes endpoints under `/api`, identifies the operator, enforces permissions and business rules, runs PostgreSQL queries and transactions, and controls access to attachments.             |
| `db/migrations/`            | Versioned SQL migrations for Goose. These files define tables, relationships, constraints, and indexes. Each change to a deployed schema gets a new migration.                                                 |
| `compose.yaml`              | The development configuration for running PostgreSQL with a persistent volume. Each environment has its own data and connection settings.                                                                      |
| `README.md` and `AGENTS.md` | The README describes the project and how to run it. AGENTS.md records the conventions to follow when changing the code.                                                                                        |

Use the same name for a business area in both applications. For example, `web/src/features/shipments/` could contain the
shipment list and editor, with the corresponding Go operations in `api/internal/shipments/`. All modules share one
migration sequence under `db/migrations/`.

## How the components communicate

```mermaid
flowchart TD
    Web["Browser running React and Refine"] -->|Requests to /api| API["Go service"]
    API -->|Reads and writes| DB[(PostgreSQL)]
    API -->|Uploads and downloads| Files["Private attachment storage"]
    Schema["SQL files in db/migrations/"] --> Goose["Goose"]
    Goose -->|Applies migrations| DB
```

## Development and deployment

**For local development**, open the `osiris/` repository root in GoLand. Once the services are configured, start
PostgreSQL locally with Docker Compose, apply migrations with Goose, then run the API from `api/` and Vite from `web/`.
Vite can forward `/api` requests to the Go service. Configure the database connection for the backend and Goose.
GoLand's Database tool window or DataGrip can connect to the same development database with test data.

The scaffold uses Go 1.25 or newer and Node.js 20.19+, 22.12+, or newer. Frontend components use Vite's CSS Modules
support. Put component styles in `*.module.css` files and import them from the corresponding TypeScript component.

After cloning, install the Modern Web Guidance skill for Codex from the repository root.
Git ignores the local skill files and the generated `skills-lock.json`.

```sh
npx --yes skills add GoogleChrome/modern-web-guidance --skill modern-web-guidance --agent codex --yes
```

- From the repository root, run `docker compose up -d --wait postgres` to start the development database. Compose
  binds PostgreSQL to `127.0.0.1:5432` and stores data in a named volume. Copy `.env.example` to `.env` to override
  the development defaults.
- In `api/`, run `go run ./cmd/osiris`. The default address is `127.0.0.1:8080`. Set `API_ADDR` to override it.
- In `web/`, run `npm ci` followed by `npm run dev`, then open the URL printed by Vite. The page checks
  `GET /api/health` through Refine's data provider and the Vite proxy. If you change the API address, set
  `API_PROXY_TARGET` in `web/.env.local` using `web/.env.example` as a template.

The health endpoint checks that the API process is responding and runs independently of PostgreSQL.
`db/migrations/` is reserved for Goose migrations starting with the first feature that needs a schema.
Once that migration exists, run `goose -dir db/migrations postgres "<development connection URL>" up` from the
repository root. Use the fictitious local database credentials from `.env.example` or your local overrides.

Run `go test ./...` from `api/`, `npm run build` from `web/`, and `docker compose config --quiet` from the
repository root to check the scaffold.

A Codex session opened at the repository root can cover an entire feature. For example, a pull request to add a shipment
field can include the migration, the HTTP contract change, and the form update. In GoLand, you can set up two run
configurations, `API` and `Frontend`. If you prefer WebStorm for frontend work, open `web/` from the same checkout.