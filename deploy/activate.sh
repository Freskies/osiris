#!/usr/bin/env bash
set -euo pipefail

root=/opt/osiris
release=$1
[[ "$release" =~ ^[0-9a-f]{40}-[0-9a-f]{64}$ ]]
dir="$root/releases/$release"

exec 9>"$root/deploy.lock"
flock 9

if [[ $# == 2 ]]; then
  # Provisioned on the host with the environment's migration credentials.
  set -a
  source /etc/osiris/migrate.env
  set +a
  [[ -n "${DATABASE_URL:-}" ]]
  mkdir -p "$dir"
  tar -xzf "$2" -C "$dir"
  if compgen -G "$dir/migrations/*.sql" > /dev/null; then
    GOOSE_DRIVER=postgres GOOSE_DBSTRING="$DATABASE_URL" \
      "$dir/bin/goose" -dir "$dir/migrations" up
  fi
fi

test -x "$dir/bin/osiris"
test -f "$dir/web/index.html"
old=$(readlink "$root/current" || true)
if [[ -n "$old" && "$old" != "$dir" ]]; then
  ln -sfn "$old" "$root/previous"
fi
ln -sfn "$dir" "$root/current.next"
mv -Tf "$root/current.next" "$root/current"
sudo -n systemctl restart osiris.service
