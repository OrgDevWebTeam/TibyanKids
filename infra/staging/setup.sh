#!/usr/bin/env bash
# Starts Tibyan Kids on the staging server, and updates it: run it again after copying a newer bundle.
# .env and data/ are kept.   sudo bash setup.sh
set -euo pipefail
cd "$(dirname "$0")"
umask 022

stop() { echo "STOPPED: $*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || stop "run it with sudo: sudo bash setup.sh"
docker compose version >/dev/null 2>&1 ||
  stop "Docker is missing: sudo apt install -y docker.io docker-compose-v2"

echo "Checking the files copied from the USB drive..."
sha256sum --quiet -c SHA256SUMS || stop "a file is damaged or was changed. Copy the bundle again."

if [ ! -f .env ]; then
  echo
  read -rp "The website's address, without https:// (such as staging.example.com): " site
  site="${site#https://}"; site="${site%%/*}"; site="${site,,}"
  [[ "$site" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || stop "'$site' is not a domain name"

  echo "The connection string from MongoDB Atlas (Connect, Drivers). Leave <db_password> in it."
  read -rp "> " database
  database="${database//<db_password>/<PASSWORD>}"; database="${database//<password>/<PASSWORD>}"
  [[ "$database" == mongodb+srv://*"<PASSWORD>"@* ]] ||
    stop "it must start with mongodb+srv:// and still have <db_password> where the password goes"
  # Atlas leaves out the database's name
  if [[ "$database" =~ ^(mongodb\+srv://[^/?]+)/?(\?.*)?$ ]]; then
    database="${BASH_REMATCH[1]}/tibyan_staging${BASH_REMATCH[2]}"
  fi
  read -rsp "The database user's password (not shown): " password; echo
  [ -n "$password" ] || stop "the password is empty"
  [[ "$database$password" != *"'"* ]] || stop "a single quote (') is not supported in these"

  (
    umask 077
    cat > .env.new <<ENV
# Made by setup.sh. Secret: keep a copy somewhere safe, apart from data/. Without these keys the
# saved pictures, recordings and videos cannot be opened any more. Do not change them.
SITE_ADDRESS='$site'
DATABASE='$database'
DATABASE_PASSWORD='$password'
JWT_SECRET=$(openssl rand -hex 48)
AUDIO_ENCRYPTION_KEY=$(openssl rand -hex 32)
AUDIO_TOKEN_SECRET=$(openssl rand -hex 32)
PHOTO_ENCRYPTION_KEY=$(openssl rand -hex 32)
SESSION_VIDEO_ENCRYPTION_KEY=$(openssl rand -hex 32)
COMPOSE_PROFILES=
ENV
    mv .env.new .env
  )
  echo "Saved in $(pwd)/.env"
fi

# The API does not run as root, so its folder is its own
mkdir -p data/caddy data/api/{uploads,private-audio,private-content,private-session-videos,arabic-voice}
chown 1000:1000 data/api data/api/*
chmod 700 data/api

echo "Loading the images..."
docker load -q -i images.tar

docker compose up -d --remove-orphans
# A newer website or Caddyfile is only read by a new container
docker compose up -d --force-recreate --no-deps caddy

echo "Waiting for the API..."
for _ in $(seq 1 45); do
  # Ready once it reached the database
  if docker compose logs --no-log-prefix api 2>/dev/null | grep -q "CONNECTED TO DB" &&
    docker compose exec -T api node -e \
      "fetch('http://127.0.0.1:5000/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"; then
    site="$(sed -n "s/^SITE_ADDRESS='\(.*\)'$/\1/p" .env)"
    echo
    echo "RUNNING: https://$site"
    echo "A new server? Create the first admin:"
    echo "  sudo docker compose run --rm api node scripts/create-first-admin.js"
    exit 0
  fi
  sleep 2
done
docker compose logs --tail 25 api
echo
echo "Often: Atlas does not allow this server's IP address, or an answer was wrong. Correct it with"
echo "  sudo nano $(pwd)/.env"
stop "the API did not start. The lines above say why. Then run setup.sh again."
