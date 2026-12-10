# Osiris deployments

CI checks every branch push and pull request targeting `main`. Configure the `main` ruleset to require
**API and PostgreSQL**, **Frontend**, and **Compose configuration**. The API job tests a clean PostgreSQL 17
install and an upgrade from the base revision, then runs the browser smoke test with fictitious login data.

## Provision staging and production

Use separate Linux x86-64 hosts with systemd. Give each host its own PostgreSQL database, runtime credentials,
and migration credentials. The migration role owns the schema. Grant the runtime role read access to
`app_users` and read, insert, and delete access to `login_sessions`. Provision the runtime account as the
unprivileged `osiris` system user. The deploy user owns `/opt/osiris` and its release directories, which must be
readable by the runtime user.

- Install [osiris.service](osiris.service) at `/etc/systemd/system/osiris.service` and run
  `sudo systemctl daemon-reload`. Allow the deploy user to run `sudo -n systemctl restart osiris.service`.
- Put the runtime `DATABASE_URL` in `/etc/osiris/runtime.env`. Put the migration `DATABASE_URL` in
  `/etc/osiris/migrate.env` as a shell assignment readable only by the deploy user and administrators.
- Configure a TLS reverse proxy for the environment's URL. Forward all paths to `127.0.0.1:8080` and
  preserve the original host. Apply rate limits to `POST /api/session`. The GitHub runner must be able to
  reach the host by SSH and the environment by HTTPS.
- Create GitHub environments named `staging` and `production` and restrict both to `main`.
  Configure `OSIRIS_HOST`, `OSIRIS_DEPLOY_USER`, and `OSIRIS_URL` as environment variables.
  Configure `OSIRIS_SSH_KEY` and the verified SSH host key entry `OSIRIS_KNOWN_HOSTS` as environment secrets.
- After staging is provisioned, set the repository Actions variable `OSIRIS_STAGING_ENABLED` to `true`
  under **Settings → Secrets and variables → Actions → Variables**. Push to `main` to run the staging
  deployment. With the variable unset, CI still runs and `main` still produces a release artifact.
- Configure required production reviewers and prevent self-review wherever the repository plan supports them.
  The release owner explicitly dispatches production promotion. If reviewer protection is unavailable,
  enforce release-owner approval at the deployment target before allowing the production deployment key
  to activate a release.

Deployment applies migrations and starts the app. To provision a real administrator, run
`/opt/osiris/current/bin/osiris seed-admin` with `DATABASE_URL` set to the migration role's connection and
`OSIRIS_ADMIN_PASSWORD` set to a unique environment secret. The command keeps an existing admin account intact.

## Promote a release

A successful `main` build publishes an immutable workflow artifact with the Linux API binary, compiled frontend,
Goose, SQL migrations, and checksums. The staging job verifies and deploys that archive and uploads the browser
result and a promotion record. Artifacts are retained for 90 days. Both environments serialize deployment jobs and
verify that the deployment reports the selected artifact.

From `main`, manually run **Promote to production** with the successful **CI and staging** run ID.
Production validates the staging record, verifies the same archive digest, applies migrations, and repeats the
browser smoke test. The browser test checks the frontend, same-origin API health, database readiness, and the admin
status page. CI also signs in and out using the seeded fictitious account.

## Restore the previous binary and frontend

The host retains release directories and links the preceding release at `/opt/osiris/previous`. Pause new
deployments before restoring a previous release. Check that the preceding release can operate with the current
schema and data. The initial login migration only adds tables, so the pre-login app can run with those tables
present if that app was installed in the same service layout. For later migrations, check schema compatibility
before restoring. An incompatible schema requires a coordinated database restore with an explicit data recovery
plan.

On the host, run the following as the deploy user and repeat the appropriate smoke checks for the restored release.
The one-argument form keeps the current database schema.

```bash
previous=$(basename "$(readlink /opt/osiris/previous)")
bash /opt/osiris/current/activate.sh "$previous"
```
