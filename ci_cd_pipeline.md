Use GitHub Actions to build and test every push. A successful push to `main` should deploy automatically to staging.
Production should promote the exact release that passed staging, after a manual approval.

| Stage          | Trigger                                             | What runs                                                                                                                                                                                                                                                                                |
|----------------|-----------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Build and test | Every branch push and pull request targeting `main` | In `api/`, run `go test ./...` and `go build ./cmd/osiris` with Go 1.25. In `web/`, run `npm ci` and `npm run build` with Node 22. The build already includes TypeScript checking. From the root, run `docker compose config --quiet`. Make these required checks for merging to `main`. |
| Package        | Successful CI on `main`                             | Publish an immutable release containing the Go API, the built frontend, and any Goose migrations. Record the commit SHA and artifact digests so both environments deploy the same files.                                                                                                 |
| Staging        | Release published                                   | Deploy to a separate environment with its own PostgreSQL database and credentials. Apply migrations if present. Run a browser smoke test that loads the frontend, exercises its `/api` route, and verifies the API health status appears in the UI. Save the result against the release. |
| Production     | Staging passed and a release owner approved         | Promote the recorded release, apply its migrations, and rerun the smoke checks. Allow one deployment at a time per environment. Keep the previous release available and document when it can be restored safely with the current schema.                                                 |

Osiris currently has no Go test files, frontend test script, or SQL migrations. Add an API health-handler test and the
browser smoke test as the first automated coverage. Once the API uses PostgreSQL, add a database-backed check because
`/api/health` currently verifies only that the Go process responds. Starting with the first migration, test both a clean
install and an upgrade from the previous release using PostgreSQL 17 and fictitious
data. [Repository setup](README.md)

The existing Compose file runs development PostgreSQL. The deployment target still needs to be chosen. Use the same
deployment layout in staging and production, serving the frontend and routing `/api` to Go under one origin. For the
production approval, use GitHub environment reviewers if the repository’s plan supports them. Otherwise, put approval at
the deployment target and require a passing staging record for the selected
release. [GitHub environment protection rules](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)

This is a plan based on the repository configuration. No workflow files were changed, and no builds, tests, or
deployments were run.