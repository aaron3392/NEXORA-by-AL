#!/bin/sh
# Täglicher, verschlüsselter Export der gesamten NEXORA-Datenbank (Kunden, Rechnungen, Dateien, Logins).
# - Anbieter-unabhängig: braucht nur pg_dump, age und (für den Upload) rclone.
# - Der Export wird direkt verschlüsselt; unverschlüsselte Daten landen nie auf der Platte.
# - Verschlüsselt wird mit einem ÖFFENTLICHEN age-Schlüssel. Den privaten Schlüssel (zum Entschlüsseln) hat nur der Inhaber.
#
# Umgebungsvariablen (siehe .env.example):
#   DATABASE_URL            Verbindung zur Datenbank (Pflicht)
#   BACKUP_AGE_RECIPIENT    öffentlicher age-Schlüssel, beginnt mit "age1" (Pflicht)
#   BACKUP_TARGET           rclone-Ziel, z. B. "eu-speicher:nexora-backups" (leer = nur lokal speichern)
#   BACKUP_DIR              lokaler Ordner (Standard: ./backups)
#   BACKUP_KEEP_DAYS        Aufbewahrung in Tagen (Standard: 30)
set -eu
: "${DATABASE_URL:?DATABASE_URL fehlt}"
: "${BACKUP_AGE_RECIPIENT:?BACKUP_AGE_RECIPIENT fehlt (öffentlicher age-Schlüssel)}"
case "$BACKUP_AGE_RECIPIENT" in age1*) ;; *) echo "BACKUP_AGE_RECIPIENT ist kein öffentlicher age-Schlüssel (muss mit age1 beginnen)" >&2; exit 2;; esac
DIR="${BACKUP_DIR:-./backups}"; KEEP="${BACKUP_KEEP_DAYS:-30}"
umask 077; mkdir -p "$DIR"
NAME="nexora-$(date -u +%Y%m%d-%H%M%S).dump.age"; OUT="$DIR/$NAME"

# pg_dump (Standard-Format, ohne Besitzer/Rechte -> überall einspielbar) -> sofort verschlüsseln
pg_dump --format=custom --no-owner --no-privileges --dbname="$DATABASE_URL" | age -r "$BACKUP_AGE_RECIPIENT" -o "$OUT"
[ -s "$OUT" ] || { echo "Export ist leer – abgebrochen" >&2; rm -f "$OUT"; exit 1; }
echo "Export erstellt: $NAME ($(wc -c < "$OUT") Bytes)"

if [ -n "${BACKUP_TARGET:-}" ]; then
  rclone copyto "$OUT" "$BACKUP_TARGET/$NAME"
  rclone delete "$BACKUP_TARGET" --min-age "${KEEP}d" --include 'nexora-*.dump.age'
  echo "Hochgeladen nach $BACKUP_TARGET (ältere als $KEEP Tage entfernt)"
fi
# Lokale Kopien ebenfalls aufräumen
find "$DIR" -name 'nexora-*.dump.age' -mtime +"$KEEP" -delete
