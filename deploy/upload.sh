#!/usr/bin/env bash
set -euo pipefail

release=$1
archive=$2
[[ "$release" =~ ^[0-9a-f]{40}-[0-9a-f]{64}$ ]]
[[ "$DEPLOY_HOST" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]]
[[ "$DEPLOY_USER" =~ ^[a-z_][a-z0-9_-]*$ ]]
umask 077
ssh_files=$(mktemp -d)
trap 'rm -f -- "$ssh_files/key" "$ssh_files/known_hosts"; rmdir -- "$ssh_files"' EXIT
printf '%s\n' "$DEPLOY_SSH_KEY" > "$ssh_files/key"
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > "$ssh_files/known_hosts"

ssh -i "$ssh_files/key" -o BatchMode=yes -o IdentitiesOnly=yes \
  -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$ssh_files/known_hosts" \
  -l "$DEPLOY_USER" "$DEPLOY_HOST" "
    set -eu
    work=\$(mktemp -d)
    trap 'rm -f -- \"\$work/osiris.tar.gz\" \"\$work/activate.sh\"; rmdir -- \"\$work\"' EXIT
    cat > \"\$work/osiris.tar.gz\"
    printf '%s  %s\\n' '${release#*-}' \"\$work/osiris.tar.gz\" | sha256sum -c -
    tar -xOzf \"\$work/osiris.tar.gz\" ./activate.sh > \"\$work/activate.sh\"
    bash \"\$work/activate.sh\" '$release' \"\$work/osiris.tar.gz\"
  " < "$archive"
