#!/usr/bin/env bash
set -euo pipefail
FILE="${1:?Usage: restore-test.sh <db-backup.archive.gz>}"
NAME=tibyan-restore-test
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" mongo:8 >/dev/null
trap 'docker rm -f "$NAME" >/dev/null' EXIT
until docker exec "$NAME" mongosh --quiet --eval 'db.adminCommand("ping").ok' >/dev/null 2>&1; do sleep 1; done
docker exec -i "$NAME" mongorestore --archive --gzip --drop < "$FILE"
echo "--- Document counts after restore ---"
docker exec "$NAME" mongosh --quiet --eval '
  db.adminCommand({listDatabases:1}).databases
    .map(d => d.name).filter(n => !["admin","local","config"].includes(n))
    .forEach(n => { const d = db.getSiblingDB(n);
      d.getCollectionNames().forEach(c => print(n + "." + c + ": " + d.getCollection(c).countDocuments())) })'
echo "RESTORE OK"
