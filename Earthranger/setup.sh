#!/usr/bin/env bash
# Installs or updates EarthRanger, as root or with Docker access: bash setup.sh. Safe to run again: the .env and the data are kept.
# Opens no public port: the site answers on 127.0.0.1 only, until publish.sh.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"

ER_SERVER=2dfb41f
ER_WEB=2e06a6352
docker info > /dev/null 2>&1 || { echo "Accès à Docker requis : sudo bash $0"; exit 1; }

if [ ! -f .env ]; then
  (umask 077 && {
    echo "FQDN=earthranger.greenleaves.ga"
    echo "SITE_NAME='EarthRanger Gabon (test)'"
    echo "LOCAL_PORT=18090"
    echo "SECRET_KEY=$(openssl rand -hex 32)"
    echo "DB_PASSWORD=$(openssl rand -hex 24)"
    echo "TENANT_ID=$(cat /proc/sys/kernel/random/uuid)"
    echo "ADMIN_EMAIL=admin@earthranger.greenleaves.ga"
    echo "ADMIN_PASSWORD=$(openssl rand -hex 10)"
  } > .env)
fi

# EarthRanger's code at fixed versions, with our corrections. The folder belongs to another user than root.
source_code() { # folder, repository, commit, patch
  local git=(git -c safe.directory='*' -C "src/$1")
  [ -d "src/$1/.git" ] || git clone --quiet "https://github.com/PADAS/$2" "src/$1"
  if "${git[@]}" apply --reverse --check "../../patches/$4" 2>/dev/null; then
    return
  fi
  "${git[@]}" checkout --quiet "$3"
  "${git[@]}" apply "../../patches/$4"
}
mkdir -p src
source_code er-server er-server "$ER_SERVER" server.patch
source_code das-web-react das-web-react "$ER_WEB" web.patch

# Written by the rain service, under its own account. Docker would create it for root
. ./.env
mkdir -p nasa/live
[ "$(id -u)" != 0 ] || chown "${NASA_UID:-10001}" nasa/live

echo "== Construction des images (plusieurs minutes la première fois)"
docker compose build --quiet
docker compose up -d --wait db redis

run() { docker compose run --rm --no-deps -T "$@"; }
pending=$(run api python manage.py showmigrations core)
if grep -q '\[ \] 0008_migrate' <<< "$pending"; then
  echo "== Première installation de la base (environ 5 minutes)"
  # As EarthRanger does: until this step, migrations must not know its own OAuth tables
  run api python manage.py migrate --no-input --settings=das_server.local_settings_oauth_migration > /dev/null
fi
run api python manage.py migrate --no-input > /dev/null
# The description of the site is kept in Redis for a day: forget it, the settings may have changed
docker compose exec -T redis redis-cli --scan --pattern 'tenant*' | xargs -r docker compose exec -T redis redis-cli del > /dev/null

(umask 077 && grep -E '^ADMIN_' .env > .admin.env)
trap 'rm -f .admin.env' EXIT
docker compose run --rm --no-deps -T --env-from-file .admin.env api python manage.py shell < server/bootstrap.py
run api python manage.py shell < server/french_names.py
docker compose up -d --wait --remove-orphans
docker compose ps --format 'table {{.Service}}\t{{.Status}}'
. ./.env
echo "Prêt : http://localhost:$LOCAL_PORT (tunnel : ssh -L $LOCAL_PORT:127.0.0.1:$LOCAL_PORT <compte>@<serveur>)"
echo "Compte : admin, mot de passe dans $PWD/.env (ADMIN_PASSWORD)"
