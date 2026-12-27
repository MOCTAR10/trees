#!/usr/bin/env bash
# Development copy on a server, as root: bash setup.sh. Re-running keeps the .env and the data.
# Installs Docker when it is missing; opens no public port.
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/trees-dev}"
REPO="${REPO:-https://github.com/MOCTAR10/trees.git}"
BRANCH="${BRANCH:-dev}"

if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi
mkdir -p "$(dirname "$APP_DIR")"
[ -d "$APP_DIR/.git" ] || git clone --quiet -b "$BRANCH" "$REPO" "$APP_DIR"
cd "$APP_DIR"

if [ ! -f .env ]; then
  secret() { openssl rand -hex "$1"; }
  set_env() {
    if grep -qE "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi
  }
  (umask 077 && cp .env.example .env)
  chmod 600 .env
  pg="$(secret 16)"
  set_env POSTGRES_PASSWORD "$pg"
  set_env DATABASE_URL "postgresql+asyncpg://forestry:${pg}@db:5432/forestry"
  set_env JWT_SECRET "$(secret 32)"
  set_env ADMIN_EMAIL admin@forestry.local
  set_env ADMIN_PASSWORD "$(secret 10)"
  set_env AI_MODELS_ENABLED false
  for key in PLANTNET_API_KEY GFW_API_KEY GROQ_API_KEY; do set_env "$key" ""; done
fi

compose() { docker compose -p trees-dev -f docker-compose.yml -f deploy/dev/docker-compose.dev.yml "$@"; }
compose build --quiet
compose up -d --wait --wait-timeout 600
compose exec -T api python -m tools.import_provinces
compose ps
