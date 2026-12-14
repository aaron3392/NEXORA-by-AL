#!/bin/sh
# Spielt einen verschlüsselten Export in eine (neue, leere) Datenbank ein.
# Aufruf: DATABASE_URL=... sh tools/restore.sh nexora-XXXX.dump.age /pfad/zum/privaten-schluessel.txt
set -eu
: "${DATABASE_URL:?DATABASE_URL fehlt (Ziel-Datenbank)}"
[ $# -eq 2 ] || { echo "Aufruf: sh tools/restore.sh <export.dump.age> <privater-schluessel.txt>" >&2; exit 2; }
age -d -i "$2" "$1" | pg_restore --no-owner --no-privileges --clean --if-exists --dbname="$DATABASE_URL"
echo "Wiederherstellung abgeschlossen."
