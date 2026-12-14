# Datenbank-Migrationen

Jede Änderung an der Datenbank steht hier als eigene SQL-Datei (`NNN_name.sql`, aufsteigend nummeriert).
Der Server führt beim Start alle noch nicht angewendeten Dateien in dieser Reihenfolge aus und merkt sich das in der Tabelle `schema_migrations`.

Regeln:
- Bestehende Dateien nie ändern, sondern eine neue Datei mit der nächsten Nummer anlegen.
- Befehle wiederholbar schreiben (`create table if not exists`, `add column if not exists`).
- Nur Standard-PostgreSQL verwenden (keine Erweiterungen, keine anbieter-spezifischen Funktionen).
- Neue, leere Datenbank: einfach den Server mit der neuen `DATABASE_URL` starten – die Tabellen entstehen automatisch.
