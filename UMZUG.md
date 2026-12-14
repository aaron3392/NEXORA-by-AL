# Umzugsanleitung: NEXORA zu einem anderen Anbieter

NEXORA besteht aus **zwei kleinen Node-Apps** (öffentlich + Admin) und **einer PostgreSQL-Datenbank**. Es nutzt kein Supabase und keine Ample-Spezialfunktionen. Alles, was nach außen geht, steht in Umgebungsvariablen (Vorlage: `.env.example`).

**Was mitkommt:** Kunden, Anfragen, Rechnungen, Dateien, Einstellungen und alle Logins (Admin, Mitarbeiter, Kunden). Passwörter liegen als gesicherter Hash in der Datenbank, nicht im Klartext. Wer sie mitnimmt, nimmt die Logins mit; niemand muss ein neues Passwort vergeben.
**Was nicht mitkommt:** offene Sitzungen (alle müssen sich einmal neu anmelden) und der Zähler gegen Fehlversuche. Beides ist gewollt.

Dauer: etwa 1–2 Stunden, davon Downtime wenige Minuten.

---

## Vorher (einmalig, jetzt erledigen)

1. **Verschlüsselungsschlüssel für Exporte erzeugen** (auf deinem eigenen Computer, nicht auf dem Server):
   `age-keygen -o nexora-age-key.txt`
   Die Datei enthält den privaten Schlüssel. Sichere sie **an zwei Orten** (Passwort-Manager und ausgedruckt/USB im Tresor). Ohne sie sind alle Exporte unlesbar.
   Die Zeile `Public key: age1…` ist der öffentliche Schlüssel und kommt in `BACKUP_AGE_RECIPIENT`.
2. **Täglichen Export einrichten** (siehe Abschnitt „Täglicher Export“) und einmal eine Wiederherstellung auf einer Test-Datenbank üben.
3. **Eigene Domain verwenden** (siehe „Domain“), damit Kunden-Links beim Umzug gleich bleiben.

---

## Umzug in 9 Schritten

1. **Neuen Anbieter vorbereiten.** Benötigt werden: ein Server oder eine App-Plattform mit Node.js 20 oder neuer (zwei Prozesse), eine **PostgreSQL-Datenbank (ab Version 14)**, HTTPS (z. B. über Caddy oder die Plattform) und `pg_dump`/`age` für den Export. Standort wenn möglich EU.
2. **Code holen:** `git clone` des GitHub-Repos auf den neuen Server, dann `cd server && npm install --omit=dev`.
3. **Neue Datenbank anlegen** (leer). Die Tabellen baut der Server beim Start selbst aus `server/migrations/*.sql` auf; die Dateien sind die Quelle der Wahrheit.
4. **Variablen setzen** (aus `.env.example`): `DATABASE_URL` (neue DB), `NX_PUBLIC_URL` (deine Domain), `NX_MODE`, `PORT`, `NX_SETUP_CODE`, `DATABASE_SSL` je nach Anbieter. Lokal oder auf Servern ohne Variablen-Panel: `.env` anlegen (nie auf GitHub) und mit `node --env-file=.env server/server.js` starten.
5. **Letzten Export machen** und die alte Seite **kurz anhalten**, damit sich nichts mehr ändert (Wartungsseite oder App stoppen). Dann auf dem alten System: `sh tools/backup-export.sh`.
6. **Daten einspielen** in die neue, leere Datenbank:
   `DATABASE_URL=<neue DB> sh tools/restore.sh nexora-….dump.age nexora-age-key.txt`
7. **Apps starten** (öffentlich: `NX_MODE=public`, Admin: `NX_MODE=admin`, jeweils eigener Port). Beim ersten Start legt der Server fehlende Migrationen an. Hinter dem Webserver müssen die Header `X-Forwarded-For` und `X-Forwarded-Proto` gesetzt werden (Caddy und nginx tun das auf Wunsch), damit Cookies mit HTTPS und das Login-Limit richtig arbeiten.
8. **Prüfen**, bevor die Domain umgestellt wird (über die Test-Adresse des neuen Servers):
   - `/api/health` antwortet.
   - Admin-Login mit deinem **bestehenden** Passwort funktioniert; Kundenanzahl und Rechnungen stimmen.
   - Ein Kunden-Login funktioniert; eine hochgeladene Datei lässt sich öffnen.
   - Ein Testeintrag speichert sich (Anfrage senden, im Admin sichtbar).
9. **Domain umstellen:** DNS-Einträge auf den neuen Server zeigen lassen (TTL vorher auf 300 Sekunden senken). Nach der Umstellung alte Apps und die alte Datenbank **noch 2–4 Wochen behalten**, dann erst löschen. Das ist dein Rückweg.

**Rückweg bei Problemen:** DNS wieder auf den alten Server stellen. Der alte Stand ist unverändert, solange du dort nichts gelöscht hast. Änderungen, die inzwischen auf dem neuen System entstanden sind, gehen dabei verloren, deshalb Schritt 8 gründlich machen.

---

## Täglicher Export

Das Skript `tools/backup-export.sh` macht `pg_dump`, verschlüsselt **sofort** mit dem öffentlichen age-Schlüssel (unverschlüsselt liegt nie etwas auf der Platte) und lädt optional per `rclone` in einen Speicher hoch. Ältere als `BACKUP_KEEP_DAYS` Tage werden entfernt. Restore: `tools/restore.sh`.

**Empfehlung zum Speicherort** (Exporte enthalten Kundendaten, daher EU und verschlüsselt):
- **Erste Wahl:** S3-kompatibler Objektspeicher in der EU, z. B. **Hetzner Object Storage** (Deutschland/Finnland) oder **Scaleway** (Paris). Anbindung per `rclone`. Preis wenige Euro im Monat.
- Der Speicher soll bei einem **anderen Anbieter** liegen als die Datenbank, damit ein Ausfall oder eine Kündigung beim Hoster die Sicherungen nicht mitnimmt.
- Dort einen eigenen Zugang **nur zum Hochladen** (kein Löschen) anlegen und, wenn möglich, Versionierung oder Aufbewahrungssperre aktivieren (Schutz vor Erpressungssoftware).
- Zusätzlich einmal im Monat eine Kopie auf eine eigene Festplatte (verschlüsselt, daher unkritisch).
- **Nicht** auf GitHub, auch nicht verschlüsselt in einem privaten Repo.

**Wo läuft der tägliche Job?** Auf dem Server, auf dem `pg_dump`, `age` und `rclone` installiert sind, per Cron, z. B. täglich um 03:00:
`0 3 * * * cd /pfad/nexora && env $(cat .env | xargs) sh tools/backup-export.sh`
Alternativ ein geplanter Job beim Hoster. Auf Ample ist das erst nach deiner Freigabe möglich (siehe unten).

---

## Domain

- Empfohlen: `www.deine-domain.at` für die Webseite und `admin.deine-domain.at` für die Administration.
- DNS beim Domain-Anbieter auf den Hoster zeigen lassen (CNAME oder A-Record, je nach Anbieter). HTTPS-Zertifikat besorgt der Hoster oder Caddy automatisch.
- `NX_PUBLIC_URL` auf `https://www.deine-domain.at` stellen. Canonical-Tags, Sitemap, `robots.txt` und die Weiterleitung der Admin-App folgen automatisch.
- Die Admin-App lässt sich zusätzlich nur aus bestimmten Netzen erreichbar machen (Firewall/IP-Filter des Anbieters). Das ist optional, aber sinnvoll.
- Datenschutzerklärung und Impressum auf die neue Domain und den neuen Hoster anpassen (Hoster, Serverstandort, Auftragsverarbeitungsvertrag).

---

## Eigenheiten, die man kennen sollte

- **Zwei Apps, eine Datenbank:** Beide brauchen dieselbe `DATABASE_URL`. Beim Start wird eine Datenbank-Sperre genutzt, damit sie nicht gleichzeitig Migrationen ausführen.
- **Neue Datenbankänderungen:** immer als neue Datei in `server/migrations/` (nächste Nummer), bestehende Dateien nie ändern.
- **Zähler gegen Fehlversuche** liegen in der Tabelle `rl` und gelten für beide Apps.
- **Hochgeladene Dateien** liegen in der Datenbank (Tabelle `files`) und sind im Export enthalten. Limit: 400 MB gesamt.
- **E-Mail-Versand** läuft über FormSubmit (Adresse in den Einstellungen) und ist vom Hoster unabhängig.
- **Einmaliges Leeren:** `NX_RESET_ID` leert beim Start alle Daten. Auf einer Live-Datenbank niemals setzen.
