# Änderungsübersicht (Stand 10.11.2026)

## Neu
| Datei | Zweck |
|---|---|
| `assets/css/public.css` | Eigenes Designsystem der öffentlichen Seiten (Header, Hero, Karten, Formulare, Footer, responsive). Nur öffentliche Seiten laden es. |
| `assets/images/nexora-hero-bg.jpg` | Eigens erzeugte Hintergrundgrafik (2400×1300): Energiebogen, Planetenhorizont mit Kontinenten und Netzwerk, Mesh-Wellen, Lichtvorhänge, Partikel. Enthält keinen Text und keine Navigation. |
| `assets/images/nexora-logo-hero.png` | Hauptlogo, aus der schwarzen Originalvariante freigestellt (transparent, ohne Rahmen). Nicht nachgezeichnet. |
| `assets/images/nexora-symbol.png` | N-Monogramm für den Header, aus demselben Original freigestellt. |
| `tests/homepage-structure-test.js`, `tests/assets-exist-test.js`, `tests/regression-fixes-test.js`, `tests/browser/` | Neue Tests |
| `referenz/` | Designreferenz und frühere Hero-Versuche (nicht im Seitencode) |
| `screenshots/` | Abnahme-Screenshots |

## Geändert
- **Alle öffentlichen HTML-Seiten**: neuer Rahmen (Kopfbereich, Container), `public.css` eingebunden. Formulare, IDs und Feldnamen unverändert. Impressum, Datenschutz, AGB: Texte unverändert.
- **`index.html`**: Startseite neu aufgebaut. Hero = Logo, Überschrift, Beschreibung, zwei Buttons. Keine Leistungskacheln, kein Doppelpfeil, kein leerer Platzhalter-Container. Darunter: Leistungen, Warum NEXORA, Arbeitsweise, Projekte, Vorteile/Technik, Pakete, Betreuung, Abschluss-CTA.
- **`assets/js/core.js`**: `NX.layout` (Header, Footer) neu. `NX.guard` repariert (siehe unten). Dokument- und Admin-Funktionen unverändert.
- **`assets/js/pages.js`**: Darstellung der Karten (Icons, Vorteile, Beispiele), Projektfilter und Detailansicht, Kontaktformular repariert. Leistungsnamen, Konfigurator-Fragen, Datenstrukturen, Speicherung und FormSubmit unverändert.
- **`assets/css/style.css`**: Originalinhalt unverändert; am Ende nur ein Block für Dokumente und deren Druck (siehe unten).
- **`assets/images/nexora-logo-web.png`**: Inhalt ersetzt durch die horizontale Logovariante mit transparentem Hintergrund (Dateiname und Einbindung unverändert).
- Veraltete Tests (Referenzbild mit Hotspots) ersetzt bzw. an die neue Struktur angepasst.

## Unverändert (Hash-Nachweis in `tests/admin-unchanged-test.js`)
`admin.js`, `billing.js`, `finance.js`, `time.js`, `portal.js`, `admin/index.html`, `admin/verrechnung/index.html`, `admin/zeiterfassung/index.html`.

## Eine Zeile in der Buchhaltung geändert
`assets/js/bookkeeping.js`: Der Button „Demo-Transaktionen importieren“ zeichnete über ein nicht vorhandenes Element (`[data-view="buchhaltung"]`) neu und warf dabei einen JavaScript-Fehler. Die Daten wurden zwar gespeichert, aber die Tabelle blieb leer, bis man den Tab neu öffnete. Jetzt Rückfall auf `#cnt` und der Bank-Tab bleibt geöffnet. Der Hash-Test belegt, dass sonst nichts in der Datei verändert wurde.

## Behobene Fehler des Ausgangsstands
1. **Kontaktformular funktionierte nicht**: Beim Laden JS-Fehler (Konfigurator-Felder fehlen), beim Absenden Neuladen per GET, nichts gespeichert, nichts gesendet. Jetzt: Pflichtprüfung, lokale Speicherung als Anfrage (Quelle „Kontakt“), FormSubmit, Erfolgs- und Fehlermeldung.
2. **Doppelklick-Schutz `NX.guard`**: Im Sperrfall (600 ms) wurde das native Absenden nicht verhindert; die Seite lud neu und die Eingaben standen in der URL. Jetzt wird `preventDefault()` aufgerufen. Wirkt auch auf Admin-Formulare, aber nur im Doppelklick-Fall.
3. **Rechnungsdokument**: Summenbereich war zerbrochen (Rechnungsbetrag, bezahlt und offen nebeneinander, rechts abgeschnitten; Ursache `.doc .tot div`), Logo hatte einen grauen Kasten, Fußleiste war schwarz mit unlesbarem Text. Behoben im Zusatzblock am Ende von `style.css` (nur `.doc`-Selektoren).
4. **Druckausgabe (Strg+P / PDF)**: Der dunkle Dialograhmen wurde mitgedruckt, das Dokument war rechts angeschnitten. Neuer Druckblock, der nur bei geöffnetem Dokumentdialog greift.

## Bewusst nicht geändert
- Keine KI- oder Bankanbindung, kein Backend, kein Node.js, keine neuen localStorage-Schlüssel, keine gelöschten Daten.
- Admin-Header zeigt weiterhin sein bisheriges Monogramm (`nexora-symbol-header-crop.png`, wieder im Ordner).
- `style.css` enthält weiterhin tote Alt-Regeln der früheren Hero-Versuche. Sie greifen auf keiner Seite mehr; die zugehörigen Bilddateien liegen wieder in `assets/images/`, damit es keine toten Verweise gibt.

## Nachtrag: Admin auf dem Smartphone
- Navigationsleiste im Admin bei ≤ 640 px kompakter (Höhe ca. 101 → 69 px); Desktop unverändert (`style.css`, angehängter Block am Dateiende).
- Admin-Kopf nutzt jetzt das saubere N-Monogramm `nexora-symbol.png` (`core.js`, NX.shell).
- `tests/admin-unchanged-test.js`: erlaubte Zusatz-Selektoren um `@media (max-width:640px)` und `.admin-app .side` erweitert.
- Alle 13 Node-Tests bestanden.

## Nachtrag 2: Verbesserungen für Homepage und Admin
**Homepage (neu: `assets/js/public-extras.js`, Ergänzungen in `index.html` und `public.css`)**
- Vertrauensleiste unter dem Hero mit vier Grundsätzen (nur Aussagen ohne erfundene Zahlen oder Kunden).
- FAQ-Bereich „Kurz erklärt“ (5 aufklappbare Fragen). Die Texte sind ein Entwurf – bitte inhaltlich prüfen und bei Bedarf in `index.html` anpassen.
- Sanfte Einblend-Animation beim Scrollen; bei „Bewegung reduzieren“ im System und ohne JavaScript bleibt alles sofort sichtbar.
- Fester „Projekt anfragen“-Button auf dem Smartphone (Start, Leistungen, Projekte, Über uns), erscheint nach dem Hero und verschwindet am Seitenende-Kasten.

**Admin (neu: `assets/js/admin-extras.js`; `admin.js`, `billing.js`, `finance.js`, `time.js`, `portal.js` und die Admin-HTML-Dateien bleiben unverändert)**
- Dashboard: Karte „Handlungsbedarf“ (neue Anfragen, überfällige Rechnungen, Rechnungsentwürfe, ablaufende Angebote, fällige Monatsrechnungen) mit Direktsprung.
- Dashboard: Schnellaktionen (Neue Rechnung, Neues Angebot, Neues Projekt, Zeit erfassen) öffnen direkt das jeweilige Formular.
- Status-Chips über allen Listen mit Status-Filter (bedienen den vorhandenen Filter).
- Sicherungs-Hinweis: zeigt, wann zuletzt exportiert wurde (neuer localStorage-Schlüssel `nexora_last_backup`, nur ein Datum; keine bestehenden Schlüssel geändert) und führt mit „Jetzt sichern“ zum Export.
- `core.js`: NX.shell lädt die Zusatzdatei und meldet das Ereignis `nx:view` nach jedem Rendern einer Ansicht (zwei kleine Ergänzungen).
- `style.css`: angehängter Block (`.nx-ax…`); `tests/admin-unchanged-test.js` erlaubt dafür diese Selektoren.

**Tests:** 13 Node-Testdateien bestanden; Browser: E2E 50/50, Admin-Abläufe 22/22, 18/18, 12/12, Admin-Durchlauf ohne Fehler, neu `tests/browser/extras-test.py` 21/21.

## Nachtrag 3: weitere Verbesserungen
**Homepage (`public-extras.js`, `public.css`)**
- Ablauf-Zeitleiste: Linie und Schritt-Kreise füllen sich beim Scrollen (Desktop; bei „Bewegung reduzieren“ sofort vollständig).
- Leistungen: Kategorie-Filter (Alle / Web / Software & Apps / Betreuung) über den 11 Leistungen.
- „Nach oben“-Button auf dem Desktop.
- Fehlerbehebung: Reveal-Effekt und Handy-Button liefen auf Leistungen, Projekte und Über uns zunächst nicht (dort hat `<main>` keine ID) – jetzt aktiv.

**Admin (`admin-extras.js`, `style.css`)**
- Globale Suche im Kopf (Anfragen, Projekte, Rechnungen, Angebote, Kunden): Treffer öffnet die passende Liste mit gesetztem Suchtext.
- Tastaturkürzel: `/` Suche, `N` Neu anlegen (in Listen mit „Neu“-Button), `?` Hilfe.

**Bewusst nicht umgesetzt** (würden geschützte Admin-/Formular-Logik ändern): Schritt-für-Schritt-Anfrageassistent, gruppiertes Admin-Menü, „Rückgängig“ beim Löschen.

**Tests:** 13 Node-Dateien; Browser E2E 50/50, Admin-Abläufe 22/22, 18/18, 12/12, Durchlauf ohne Fehler, `extras-test.py` 29/29.

## Nachtrag 4: Konto-Archiv mit 30 Tagen Frist (Admin und Kunde)
**Verhalten:** Wird ein Konto gelöscht – durch den Kunden im Portal oder durch den Administrator – wird es nicht sofort entfernt, sondern **deaktiviert und 30 Tage im Archiv aufbewahrt**. Erst nach Ablauf der 30 Tage wird es endgültig gelöscht (automatisch beim nächsten Start der Seite). Angebote, Rechnungen, Projekte und andere Geschäftsdaten bleiben erhalten.
- **Kunde löscht selbst** (3 Schritte mit Passwort und E-Mail-Code): Konto wird 30 Tage archiviert; der Kunde kann es innerhalb der Frist durch Anmeldung selbst wiederherstellen.
- **Administrator löscht:** Der Button heißt jetzt „Benutzer archivieren (30 Tage)“. Das Konto verschwindet aus der Hauptliste und erscheint unter Userverwaltung → **Archiv** mit Restlaufzeit und Button „Wiederherstellen“. Der Kunde kann ein vom Administrator archiviertes Konto nicht selbst wiederherstellen (Hinweis „Konto wurde deaktiviert“).
- **Dashboard:** Hinweis, wenn archivierte Konten in höchstens 7 Tagen endgültig gelöscht werden.
- **Technik:** zentrale Funktionen `NX.accounts` in `core.js` (archive, restore, purgeExpired). Gespeichert wird weiterhin im bestehenden Status `loeschung_vorgemerkt`; neue Felder am Konto: `archivedBy`, `archivedAt`, `statusBefore`. Die Admin-Oberfläche ergänzt das Archiv in `admin-extras.js`.
- **Geänderte geschützte Dateien:** `admin.js` (Löschen → Archivieren, Hauptliste ohne archivierte Konten), `portal.js` (30 statt 14 Tage, Archiv-Funktionen). Der genaue Unterschied zum Ausgangsstand steht in `docs/konto-archiv.diff`; `tests/admin-unchanged-test.js` enthält den neuen freigegebenen Stand.
- **Fehlerbehebung im Original:** Im letzten Schritt der Kunden-Kontolöschung war `sendFormSubmit` nicht definiert (ReferenceError). Die Löschung wurde dadurch nie abgeschlossen. Jetzt behoben.
- **Hinweis zum Datenschutz:** Die Datenschutzerklärung wurde nicht verändert. Die 30-tägige Aufbewahrung im Archiv sollte dort ergänzt werden (Rechtstext bitte selbst prüfen).
- **Tests:** neu `tests/browser/konto-archiv-test.py` (16/16).

## Nachtrag 5: Dashboard-Kurven und Menü
- **Umsatzübersicht als Kurve:** Das Balkendiagramm wurde durch eine glatte Kurve mit Fläche ersetzt (eigener SVG-Code, keine Bibliothek, funktioniert offline). Zeitraum wählbar: **Letzte Woche** (7 Tage), **Letzter Monat** (30 Tage), **Letzte 6 Monate**, **Letztes Jahr** (je Monat) und **Gesamte Zeit** (ab erster Zahlung). Werte = eingegangene Zahlungen, wie bisher. Tooltip beim Darüberfahren/Tippen.
- **Neues Diagramm „Nutzer & Besucher“** mit drei Kurven in verschiedenen Farben und demselben Zeitraum-Schalter: **Aufrufe Startseite** (blau), **Anmeldungen** (gelb), **Neue Registrierungen** (grün). Über die Legende lassen sich Kurven ein- und ausblenden.
- **Woher die Zahlen kommen:** Registrierungen aus dem Anlagedatum der Kundenkonten. Aufrufe und Anmeldungen werden **lokal im Browser** gezählt (neue Schlüssel `nexora_stat_visits` und `nexora_stat_logins`, je Tag eine Zahl). Es gibt kein Server-Tracking: gezählt werden nur Besuche in demselben Browser, die Zählung beginnt mit dieser Version, und Aufrufe während einer Admin-Anmeldung zählen nicht. Für echte Besucherzahlen aller Besucher braucht es später einen Server oder einen Analysedienst.
- Der gewählte Zeitraum wird je Diagramm im Browser gemerkt (`nexora_chart_range`).
- **Menü:** Zeiterfassung → „Tages-/Wochen-/Monatsübersicht“ heißt jetzt **„Übersicht“**. **Userverwaltung** steht jetzt direkt über **Website-Einstellungen** (`admin.js`, nur Reihenfolge/Name).
- **Tests:** neu `tests/browser/dashboard-diagramme-test.py` (19/19); alle übrigen Tests unverändert bestanden.

## Nachtrag 6: Dropdown-Schrift, Anfrageformular, Auswahl-Kacheln
- **Dropdowns:** Schrift und Auswahllisten sind überall (Website, Kundenportal, Administration) weiß auf dunklem Grund; die Auswahllisten haben einen eigenen dunklen Hintergrund (`style.css`, Block am Dateiende). Helle Seiten (Verrechnung/Finanz-Seiten mit hellem Design) bleiben dunkel auf hell. Geprüft per Test an allen Dropdowns der Website und der wichtigsten Admin-Ansichten.
- **Zahlungsmodell und Hosting als Kacheln:** Es gibt nur noch zwei große Kacheln je Auswahl; die ganze Kachel ist anklickbar, der Kreis/Punkt ist entfernt. Die gewählte Kachel leuchtet violett (auch per Tastatur bedienbar).
- **Fehler behoben:** „Monatliches Paket“ war sichtbar, obwohl „Einmalige Zahlung“ gewählt war (`hidden` wurde von der Gestaltung überschrieben).
- **Anfrage fragt jetzt genau das ab, was für Angebot/Rechnung nötig ist:** neu **Rechnungsadresse** (Straße, Hausnummer, PLZ, Ort, Land – Pflicht; Land ist mit Österreich vorbelegt), **Firma** und **UID-Nummer** (optional), **bevorzugter Kontaktweg** und **gewünschter Fertigstellungstermin** (optional). Bereits vorhanden und unverändert: Leistung, Projekttitel, Beschreibung, leistungsspezifische Detailfragen (z. B. bestehende Website, Domain, Inhalte), Budget, Zeitrahmen, Zahlungsmodell, Paket, Hosting. Angemeldete Kunden werden samt Adresse vorausgefüllt.
- **Weiterverarbeitung:** Die neuen Angaben stehen in der Admin-Anfrage-Detailansicht und werden per FormSubmit mitgesendet. Bei „In Projekt übernehmen“ wird der Kunde **mit vollständiger Adresse, Firma und UID** angelegt (bei bestehenden Kunden werden leere Felder ergänzt). Rechnungen/Angebote zeigen Firma und UID im Empfängerblock (`core.js`). Eine Adresse muss also nicht mehr nachgetragen werden.
- **Geänderte geschützte Datei:** `admin.js` (Anfrage-Details, Adressübernahme); der Schutz-Test enthält den neuen Stand, Unterschied siehe `docs/konto-archiv.diff`.
- **Tests:** neu `tests/browser/anfrage-formular-test.py` (15/15); die Test-Skripte für das Formular füllen die neuen Pflichtfelder mit aus.

## Nachtrag 7 – Kundenportal: Kacheln, Support & Wartung, Mehrnutzer-Test
- Dashboard: „Anfragen“, „Dokumente“ und „Abgeschlossene Projekte“ haben jetzt denselben dunklen Hintergrund wie „Offene Aufgaben“ und „Offene Rechnungsbeträge“ (bleiben anklickbar).
- Support & Wartung: Formular hat jetzt die volle Breite wie die Liste „Meine Support-Anfragen“.
- Neues Pflicht-Dropdown „Für welche Website / welches Projekt?“ (eigene Projekte + „Andere Website / Allgemein“). Die Auswahl wird gespeichert, in der Kundenliste als Spalte „Website / Projekt“ und im Admin unter Support- & Wartungsanfragen angezeigt.
- Geänderte geschützte Dateien: portal.js, admin.js (Hashes im Test aktualisiert, docs/konto-archiv.diff neu erzeugt).
- Neuer Test tests/browser/last-test-20-nutzer.py: 20 parallele Browser-Sitzungen (8 Besucher, 7 Kunden mit Login + Support-Anfrage, 3 Anfrageformulare, 2 Admin-Logins). Ergebnis 20/20, keine JS-Fehler, ca. 7 s gesamt.
  Grenze: Die Seite hat keinen Server, alle Daten liegen im localStorage des jeweiligen Browsers – gemeinsamer Serverzustand und echte Serverlast sind daher nicht testbar.

## Nachtrag 8 – Zeiterfassung › Übersicht: Filter
- Tagesübersicht: Von-Datum und optional Bis-Datum; beim Setzen von „Von“ wird „Bis“ automatisch auf denselben Wert gesetzt.
- Wochenübersicht: Filter auf Kalenderwoche.
- Monatsübersicht: Von-Monat, optional Bis-Monat (jeweils inkl. Jahr).
- „Filter zurücksetzen“ und Hinweis bei leerem Ergebnis. Geändert: time.js (Hash im Schutztest aktualisiert). Test: tests/browser/zeit-uebersicht-filter-test.py (10/10).

## Nachtrag 9 – Admin-Logo, Übersicht, Leistungspreise, Rechtstexte
- Admin: Klick auf das Logo führt zum Dashboard.
- Zeiterfassung › Übersicht: Dropdown und Filterfelder kompakter (kleinere Umrandung).
- Leistungen: Pro Leistung ein Mindestpreis, pflegbar unter Website-Einstellungen › „Leistungen – Mindestpreis“. Zahl (z. B. 990) wird als „ab 990 €“ angezeigt, Freitext unverändert; leer = kein Preis. Geändert: admin.js, core.js, pages.js, public.css.
- Impressum (jetzt nach österreichischem Recht: ECG, GewO, Mediengesetz), Datenschutzerklärung (DSGVO/DSG/TKG 2021) und AGB (ABGB/UGB/KSchG/FAGG) vollständig ausformuliert. Firmendaten stehen nur noch in `assets/js/legal.js` (einmal ausfüllen). Fehlende Pflichtangaben werden als Platzhalter markiert, bis sie eingetragen sind.
- Tests: leistungen-preis-test.py (8/8), rechtstexte-test.py (26/26).
- Wichtig: Texte sind sorgfältig vorbereitet, ersetzen aber keine Rechtsberatung; bei Einführung eines Servers/Datenbanks muss die Datenschutzerklärung angepasst werden.

## Nachtrag 10 – Admin-Dashboard kompakt
- Alles auf einen Blick ohne Scrollen (getestet ab 1366×768 bis 1920×1080): Titel + „Jetzt sichern“ in einer Zeile, 8 Kennzahlen in einer Reihe, darunter Handlungsbedarf, Schnellaktionen, Aktivitäten, Änderungen; unten die zwei Diagramme nebeneinander.
- Sicherung: nur noch ein Button „Jetzt sichern“ (orange, wenn lange keine Sicherung; Status im Tooltip).
- Platzfresser entfernt (Untertitel, große Abstände, lange Hinweistexte); Handy-Ansicht bleibt untereinander.
- Test: tests/browser/dashboard-kompakt-test.py (17/17).

## Nachtrag 11 – Dashboard: feste Reihenfolge, Dropdowns, automatische Skalierung
- Reihenfolge: Überschrift + „Jetzt sichern“ · Kennzahlen · Handlungsbedarf | Schnellaktionen · Umsatzübersicht | Nutzer & Besucher · Aktuelle Aktivitäten | Letzte Änderungen.
- Schnellaktionen: 2 × 2 (zwei nebeneinander, zwei untereinander).
- Handlungsbedarf wächst mit seinem Inhalt, kein eigener Scrollbalken mehr.
- Zeitraum der beiden Diagramme jetzt als Dropdown rechts auf Höhe der Überschrift.
- Aktivitäten/Änderungen: 3 Einträge, darunter „+ n weitere“ → Popup in der Bildschirmmitte mit allen Einträgen.
- Das Dashboard füllt die Fensterhöhe; die Diagramme nutzen den freien Platz und zeichnen sich bei Größenänderung neu. Handy/Tablet: einspaltig, gleiche Reihenfolge, große Bedienflächen.
- Test: tests/browser/dashboard-kompakt-test.py (46/46), dashboard-diagramme-test.py angepasst (19/19).
- Nachtrag 11b: Kennzahlen-Kacheln größer (skalieren mit Fensterhöhe), Diagramme etwas niedriger.

## Nachtrag 12 – Beträge in Kennzahlen skalieren, Handy-Menü
- Kennzahl-Kacheln (Dashboard und alle Übersichten): Beträge werden formatiert (Cent und „€“ dezenter) und passen sich automatisch der Kachelbreite an. Bei extrem langen Summen werden zuerst die Schrift verkleinert, dann die Cent ausgeblendet.
- Handy/Tablet (Administration): Menü als ausklappbare Seitenleiste per Menü-Button (wie auf der Homepage) mit denselben Punkten und Untermenüs wie am Desktop; schließt nach Auswahl, per Klick daneben oder Esc. Kein seitliches Scrollen mehr (auch bei 320 px).
- Test: tests/browser/mobil-kennzahlen-test.py (38/38); alle übrigen Suiten grün.

## Nachtrag 13 – Button „Jetzt sichern“ entfernt, automatisches Backup 05:00 / 19:00
- Dashboard: Button „Jetzt sichern“ (und die zugehörige Sicherungs-Anzeige) entfernt.
- Automatisches Backup täglich um 05:00 und 19:00 Uhr (Einstellungen › „Automatisches Backup“). Es entsteht immer genau ein aktuelles Backup: Das neue wird zuerst gespeichert und gegengeprüft, erst danach wird das vorherige gelöscht.
- Ohne Server gilt: Es läuft, solange eine Admin-Seite im Browser geöffnet ist (Prüfung alle 30 s und beim Zurückkehren zum Tab). Ein verpasster Termin wird beim nächsten Öffnen sofort nachgeholt; das erste Backup entsteht beim ersten Öffnen.
- Ablage: IndexedDB im Browser (getrennt von den Arbeitsdaten). Optional zusätzlich als Datei in einem gewählten Ordner (Chrome/Edge; Datei „nexora-auto-backup-JJJJ-MM-TT_HH-MM.json“, die vorherige Datei wird nach dem Schreiben der neuen gelöscht). Der Ordner-Zugriff muss pro Browser-Sitzung einmal erneuert werden („Zugriff erneuern“).
- Im Panel: Letztes Backup/Nächster Termin, „Letztes Backup herunterladen“, „Aus letztem Backup wiederherstellen“ (mit Rückfrage).
- Neue Speicherorte: IndexedDB „nexora-backup“, localStorage „nexora_auto_backup_meta“. Bestehende Schlüssel unverändert; geändert nur admin-extras.js und style.css (Zusatzblock).
- Grenze: Ein Backup im selben Browser schützt nicht vor Verlust des Browser-Speichers oder des Geräts. Für echten Schutz den Ordner-Export nutzen und den Ordner z. B. in einem Cloud-Ordner ablegen.
- Test: tests/browser/auto-backup-test.py (18/18, Uhrzeit simuliert).

## Nachtrag 14 – Menü „Backup“, Menü „Kalender“, keine Demo-Hinweise mehr
- Neuer Menüpunkt **Backup** (ganz unten, nach „Passwort ändern“): enthält „Daten exportieren“, „Backup importieren“ und das automatische Backup (05:00 / 19:00). In den Einstellungen gibt es diese beiden Buttons nicht mehr (dort bleibt „Demo-Daten zurücksetzen“).
- Neuer Menüpunkt **Kalender** (direkt unter „Dashboard“), Aufbau wie Outlook/Teams: Kopfzeile mit „Heute“, Vor/Zurück, Titel (Monat bzw. Woche mit KW), Dropdown **Woche / Monat** und „+ Neuer Termin“.
  - Monat: Mo–So mit Kalenderwochen, heutiger Tag markiert, bis zu mehrere Einträge je Tag, „+ n weitere“ öffnet die Tagesliste; füllt die Fensterhöhe ohne Scrollen. Handy: Punkte-Übersicht, Tipp auf einen Tag öffnet die Tagesliste.
  - Woche: Zeitraster 0–24 Uhr, Ganztägig-Zeile, rote „Jetzt“-Linie, überlappende Termine nebeneinander; Klick in einen freien Zeitslot legt einen Termin an.
  - Termine anlegen/ändern/löschen (Titel, Datum, ganztägig oder Von/Bis, Farbe, Notiz) – gespeichert in den Daten (`events`) und damit in jedem Backup/Export enthalten.
  - Automatisch angezeigt (nichts erfunden): Zeiteinträge, Fälligkeiten (Rechnungen, Angebote, Monatsrechnungen), Projektstart/-ende, österreichische Feiertage. Ein Klick öffnet Details und springt zur passenden Ansicht. Filter-Chips blenden Gruppen aus; Ansicht und Filter werden gemerkt.
- Hinweistexte „lokale Demo / keine echte Sicherheit / nur in diesem Browser“ entfernt: Admin-Login und -Fußzeile, Dashboard, Einstellungen, Website-Einstellungen, Passwort ändern, Benutzerverwaltung, Buchhaltung (Kopfzeile, Bank), Monatliche Verträge, Diagramm-Hinweis, Kundenportal (Login, Dashboard, Chat). Funktions-Buttons wie „Demo-Daten zurücksetzen“ und Beispieldaten selbst bleiben unverändert.
- Geänderte, im Schutztest neu freigegebene Dateien: admin.js, billing.js, portal.js, bookkeeping.js (der Beleg „sonst identisch zum Original“ bleibt rückrechenbar); neue Logik in admin-extras.js, Zusatz in style.css.
- Tests: tests/browser/kalender-test.py (57/57), auto-backup-test.py (18/18), übrige Suiten angepasst und grün.

## Nachtrag 15 – Kalender: Tagesansicht und Datumssuche, Infotexte entfernt
- Kalender-Dropdown: **Tag / Woche / Monat**. Tagesansicht mit Zeitraster 0–24 Uhr, rote Jetzt-Linie, ganztägig-Zeile, Vor/Zurück in Tagesschritten; Klick auf einen Tageskopf in der Wochenansicht öffnet den Tag.
- **Datum suchen** (Von / Bis): Wird „Von“ gesetzt, übernimmt „Bis“ automatisch dasselbe Datum. Eine Änderung bei „Bis“ verändert „Von“ nie. Das Ergebnis erscheint sofort als Liste nach Tagen (Termine, Zeiten, Fristen, Projekte, Feiertage – gemäß Filter); „Bis“ vor „Von“ zeigt einen Hinweis, „Zurücksetzen“ kehrt zur Kalenderansicht zurück.
- Alle Erklär-/Infotexte, was man in einem Menüpunkt tun kann, entfernt (Einstellungen, Website-Einstellungen, Monatliche Verträge, Erinnerungen & Mahnungen, Zeiten abrechnen, Buchhaltung inkl. Bank, Backup). Beibehalten: Datenanzeigen (z. B. Rücklagen, Summen, Status des letzten Backups), Leer-Meldungen, Fehlermeldungen und die steuerlichen Hinweise „Planungswerte, keine Steuerberechnung“ bzw. „Steuerliche Umsatzermittlung kann abweichen“.
- Geänderte, im Schutztest neu freigegebene Dateien: admin.js, billing.js, finance.js, bookkeeping.js (Rückübersetzungsbeleg erweitert).
- Test: tests/browser/kalender-test.py (81/81).

## Nachtrag 16 – Logo im Admin-Header
- Ein Klick auf das N-Logo führt jetzt immer direkt zum Dashboard – ohne Seitenwechsel (Hash-Navigation innerhalb der Administration). Dadurch entsteht keine weiße Seite mehr, auch nicht in der Einzeldatei-Vorschau, in der der frühere Link auf eine nicht vorhandene Datei zeigte. Auf Handy schließt das Logo zusätzlich das Menü. Geändert: admin-extras.js. Test: kalender-test.py.

## Nachtrag 17 – Kalender am Handy, Suche im Menü
- Kalender-Kopfzeile: Reihenfolge jetzt „‹ Monat Jahr › Heute“ (alle Bildschirmgrößen). Am Handy: Zeile 1 Navigation, Zeile 2 Dropdown + „Neuer Termin“ nebeneinander, „Datum suchen“ mit Von/Bis nebeneinander, Filter als eine scrollbare Zeile.
- Admin-Suche: Bei kleinen Bildschirmen (≤ 900 px, Handy/Tablet) steht das Suchfeld ganz oben im ausklappbaren Menü über „Dashboard“ und nicht mehr im Header neben dem Logo; auf großen Bildschirmen bleibt sie im Header. Beim Ändern der Fenstergröße wandert sie mit. Geändert: admin-extras.js, style.css. Tests: kalender-test.py (87/87), mobil-kennzahlen-test.py.

## Nachtrag 18 – Burger-Menü schließt beim Scrollen, genau eine Suchleiste
- Das ausklappbare Menü (Burger) schließt sich, sobald die Seite gescrollt wird (Wischen, Mausrad, Tastatur) – auf jedem Gerät, auch bei schmalem Desktop-Fenster. Scrollen innerhalb des Menüs selbst lässt es offen; der Seiten-Scroll ist bei geöffnetem Menü nicht mehr gesperrt.
- Es gibt immer genau eine globale Suchleiste (am Handy im Menü, am Desktop im Header); abgesichert gegen Doppelungen bei Ansichtswechsel, Größenänderung und Neuladen. Tabellen-Suchfelder innerhalb einer Liste (z. B. bei Anfragen) sind davon getrennte Filterfelder der jeweiligen Seite.
- Test: tests/browser/menue-test.py (27/27).

## Nachtrag 19 – Wunschtermin aus Anfragen im Kalender, Erinnerungs-Mails, .ics-Export
- Jede Anfrage mit „Gewünschter Fertigstellungstermin“ erscheint automatisch im Kalender als ganztägiger Eintrag „Fertig bis: <Betreff>“ (mit Kunde und Anfrage-Nr., Klick → „Öffnen“ springt zu Anfragen). Abgelehnte und archivierte Anfragen werden nicht angezeigt. Eigener Filter-Chip „Anfragen“ (rosa).
- **Erinnerungs-E-Mail 1 Stunde vor jedem Termin** (eigene Termine mit Uhrzeit und Fertigstellungstermine aus Anfragen). Ganztägige Einträge (Fertigstellungstermine, ganztägige eigene Termine) erinnern am Morgen des Tages um 08:00 Uhr. Versand über FormSubmit an die Adresse unter Einstellungen; jede Erinnerung wird nur einmal gesendet, im Mail-Protokoll vermerkt, bereits begonnene Termine lösen nichts mehr aus; bei Fehlern erneuter Versuch nach 10 Minuten.
- Wichtige Grenze ohne Server: Die Mails gehen nur, solange eine NEXORA-Admin-Seite im Browser geöffnet ist (Prüfung alle 30 s). Wird die Seite erst nach dem Zeitpunkt geöffnet und der Termin hat noch nicht begonnen, wird die Erinnerung sofort nachgeholt. FormSubmit muss die Empfängeradresse einmalig per E-Mail bestätigen.
- **„Kalender exportieren“** (.ics): eigene Termine und Fertigstellungstermine mit eingebauter Erinnerung 1 Stunde vorher (ganztägig: 08:00). In Outlook, Google Kalender oder am Handy importieren – die Erinnerung kommt dann auch bei geschlossener Seite, im Kalenderprogramm des Geräts. Die Datei ist ein Stand zum Exportzeitpunkt.
- Test: tests/browser/erinnerung-test.py (22/22, Uhrzeit simuliert, FormSubmit abgefangen – es wurde keine echte Mail gesendet).

## Nachtrag 20 – Projektanfrage: Infotexte entfernt, Pflichtfelder neu
- Entfernt: Info-Text unter „Monatliches Paket“ (Paketbeschreibung) und der Hinweistext unter „Weitere Informationen“ (FormSubmit-Hinweis). Nach dem Absenden erscheint nur noch „Vielen Dank! Ihre Projektanfrage wurde gespeichert.“; der technische FormSubmit-Hinweis wird nur bei einem Fehler gezeigt.
- Pflichtfelder jetzt nur, was für die Umsetzung nötig ist: Vorname, Nachname, E-Mail, Leistung, Projekttitel, Projektbeschreibung, **Budgetrahmen**, **Gewünschter Zeitrahmen**, Zahlungsmodell, Hosting, Datenschutz (und das Monatspaket, wenn „Monatliche Zahlung“ gewählt ist). Die Telefonnummer wird nur Pflicht, wenn als Kontaktweg „Telefon“ oder „Rückruf-Termin“ gewählt ist (Stern erscheint dann).
- Freiwillig: Rechnungsadresse (Straße, Hausnummer, PLZ, Ort, Land), Firma, UID, Telefon (bei Kontaktweg E-Mail), Fertigstellungstermin, Hosting-Details, Weitere Informationen sowie alle Projektdetails je Leistung. Die Rechnungsadresse kann bei der Angebots-/Rechnungserstellung nachgeholt werden; sie wird bei „Projekt übernehmen“ weiterhin übernommen, wenn angegeben.
- Budget- und Zeitrahmen-Auswahl: „Keine Angabe“ ersetzt durch „Bitte wählen“; „Bitte beraten“ bleibt als Budget-Antwort wählbar.
- Tests: anfrage-formular-test.py (21/21) angepasst; weitere Abläufe (e2e, Admin-Ablauf 3) an die neuen Pflichtfelder angepasst, alle grün.

## Nachtrag 21 – Dokumente (Rechnung, Angebot, Mahnung) überarbeitet
- Neues, ruhiges Layout: Farbakzent oben, Kopfdaten als saubere Zeilen (Nr., Auftragsnummer, Datum, Leistungsdatum/Abrechnungszeitraum, Fälligkeit bzw. Gültigkeit), Titel bricht nicht mehr ab.
- Tabellen: Kopfzeile abgerundet, Zahlenspalten rechtsbündig, kein Schatten oder dunkle Zeilen mehr; Zwischensumme/Rabatt nur bei Rabatt, sonst „Nettobetrag“.
- Empfängerfeld je Dokumentart („RECHNUNG AN“, „ANGEBOT FÜR“, „RECHNUNGSEMPFÄNGER“).
- Fußbereich als drei Felder: Bankverbindung, Verwendungszweck (= Rechnungsnummer), Zahlbar bis; beim Angebot Gültigkeit und Hinweis zu Nettopreisen. Der Demo-Hinweis im Angebot entfällt.
- Rechnungen zeigen „Leistungsdatum: wie Rechnungsdatum“, wenn kein Abrechnungszeitraum gesetzt ist (bitte steuerlich prüfen).
- Handy: Tabellen passen ohne seitliches Scrollen; Mahnung blendet die Spalte „Datum“ aus. Druck: Farben bleiben erhalten, Zeilen und Fußbereich werden nicht zerschnitten.
- Geändert: core.js (docHTML), style.css (nur .doc-Block am Ende). Test local-feature-test an neue Zeilenstruktur angepasst.

## Nachtrag 22 – Auftragsarchiv + Titel „Vorauszahlung“
- Projekte/Aufträge erhalten beim Status „Abgeschlossen“ automatisch ein Abschlussdatum (`doneAt`); beim Wiederöffnen wird es entfernt. Bereits abgeschlossene Projekte erhalten das Datum „heute“ (das echte Datum ist nicht bekannt).
- 30 Tage nach Abschluss wird der Auftrag automatisch von `NX.db.projects` nach `NX.db.projectArchive` verschoben (Abgleich beim Start, bei jedem Speichern, alle 30 s und bei Fokus). Es wird nichts gelöscht; Rechnungen/Angebote bleiben unverändert.
- Archivierte Aufträge erscheinen nicht mehr in Projektliste, Auswahlfeldern, Kalender und Kennzahlen, sondern nur im Bereich „Archiv“ unter Projekte (Suche über das Projekt-Suchfeld und die globale Suche, Detailansicht, „Wiederherstellen“ → Status „Laufend“).
- Neue IDs/Auftragsnummern berücksichtigen das Archiv (keine Doppelvergabe).
- Dokumente: Die „Vorauszahlungsrechnung“ heißt im Dokument und im Fenstertitel nur „Vorauszahlung“.
- Neuer Test: tests/browser/auftrag-archiv-test.py.

## Nachtrag 23 – Status-Dropdown entfernt
- In Anfragen, Projekten, Angebote, Rechnungen und Userverwaltung ist das Status-Dropdown neben dem Suchfeld entfernt (ausgeblendet). Gefiltert wird nur noch über die Status-Buttons darunter. Änderung zentral in `NX.listView` (core.js).

## Nachtrag 24 – Skalierung auf allen Geräten
- Neuer Test `tests/browser/skalierung-test.py`: prüft 10 öffentliche Seiten, Portal-Login, Admin-Login und alle 18 Admin-Ansichten bei 15 Bildschirmgrößen (320 px bis 2560 px, Hoch- und Querformat, Handy, Tablet, PC) sowie Dokumente und Formulare/Fenster bei 5 Größen auf seitliches Scrollen und herausragende Elemente.
- Fund und Korrektur: Datumssuche im Kalender lief bei 320 px Breite 13 px über den Rand (Grid-Spalten mit `minmax(0,1fr)`).
- Sicherheitsnetz: `overflow-x: clip` auf html/body (öffentlich in public.css, Admin per admin-extras.js) und `max-width:100%` für Bilder/Videos. Der Viewport-Meta-Tag (`width=device-width, initial-scale=1`) ist auf allen Seiten gesetzt; Zoomen bleibt für Nutzer möglich (Barrierefreiheit).

## Nachtrag 25 – Datum läuft automatisch weiter
- `NX.today()` liest die Gerätezeit bei jedem Aufruf; neu überwacht `NX.dayWatch` (core.js) den Tageswechsel (Prüfung alle 20 s, exakter Timer auf Mitternacht, außerdem bei Fokus/Sichtbarkeit/Seitenwechsel) und sendet das Ereignis `nx:daychange`.
- Admin (admin-extras.js): Kalender springt auf den neuen Tag, wenn er auf „heute“ stand; die aktuelle Ansicht wird neu gezeichnet (Heute-Markierung, Fälligkeiten, Kennzahlen), automatische Archivierung und Erinnerungen werden sofort geprüft. Offene Fenster/Eingaben werden nicht gestört, das Neuzeichnen holt sich nach dem Schließen nach.
- Funktioniert rein lokal (ohne Server) mit der Uhr des Geräts. Beispieldaten aus der Erstinstallation behalten ihre festen Datumswerte.
- Neuer Test: tests/browser/tageswechsel-test.py (simulierte Uhr über Mitternacht).

## Nachtrag 26 – Menüleiste fix + Nach-oben-Button
- Menüleiste (Logo, Burger) ist auf allen Seiten und Geräten fest oben (`position: fixed`): öffentliche Seiten, Kundenportal und Admin. Geprüft nach dem Scrollen ans Seitenende.
- Neuer einheitlicher Nach-oben-Button rechts unten (core.js, `.nx-ax-top`): erscheint erst nach 300 px Scrollen, gilt für Handy, Tablet und PC, öffentliche Seiten, Portal und Admin. Er weicht der mobilen „Projekt anfragen“-Leiste der Startseite aus und berücksichtigt die Safe-Area (iPhone).
- Der alte Button (nur Desktop, nur drei Seiten, erst nach 900 px) wurde entfernt.
- Neuer Test: tests/browser/nach-oben-test.py (130 Prüfungen).

## Nachtrag 27 – Menüleiste bleibt am Handy sicher stehen
- Ursache (wahrscheinlich): Auf den öffentlichen Seiten hatte `body` ein `overflow-x: hidden`. In mobilen Browsern (v. a. iPhone/Safari) kann das dazu führen, dass fixierte Elemente wie die Menüleiste beim Scrollen mitwandern. Entfernt.
- Das Sicherheitsnetz gegen seitliches Scrollen sitzt jetzt nur noch auf `html` (`overflow-x: clip`), nicht mehr auf `body`; so bleibt der Seitenbereich selbst der Scroll-Bereich.
- Neuer Test: tests/browser/leiste-fix-test.py (mobile Emulation, Leiste vor/nach mehrmaligem Scrollen an gleicher Position; Body ohne eigenen Scroll-Container). Nicht auf echten iPhone-Geräten prüfbar – dort bitte gegenprüfen.

## Nachtrag 28 – Menüleiste scrollt mit der Seite weg (ersetzt Nachtrag 26/27 „fix oben“)
- Auf Wunsch (alle Geräte): Die Kopfleiste mit Logo und Burger ist nicht mehr fixiert. Sie ist nur ganz oben auf der Seite sichtbar und scrollt beim Runterscrollen mit nach oben weg (öffentliche Seiten, Portal: `.nx-hdr` jetzt `position: absolute`; Admin: Klasse `nx-ax-hdr-scroll` per admin-extras.js).
- Admin-Seitenmenü am PC rückt beim Scrollen bis ganz nach oben (`top: 0`); am Handy bleibt das Burger-Menü unverändert (öffnet sich unter der Leiste, schließt beim Scrollen).
- Der Nach-oben-Button (Nachtrag 26) bleibt und bringt zurück zur Leiste.
- Tests angepasst: leiste-fix-test.py, nach-oben-test.py.

## Nachtrag 29 – Dashboard im modernen Glas-Look
- Karten und Kennzahlen mit Glas-Effekt, Violett-Verlauf (Farben wie gewohnt), weichem Leuchten im Hintergrund und Farbverlauf-Schaltflächen (angelehnt an ein modernes „Vision“-Dashboard, eigenständig gestaltet).
- Runde Symbol-Plaketten an den Kennzahlen (nur Dekoration, Werte unverändert aus NX.db).
- Desktop mit genug Höhe: Kennzahlen 4 × 2; bei niedrigen Bildschirmen bleibt die kompakte Einzeilen-Ansicht ohne Symbole.
- Seitenleiste mit Verlaufshintergrund; keine Daten, Schlüssel oder Funktionen geändert.

## Nachtrag 30 – Backend und Datenbank (Ample)
- Neuer Ordner `server/`: Node-Server (nur Paket `pg`) mit Postgres-Datenbank (Tabellen `kv`, `sessions`), liefert zugleich die Webseite aus `public/`.
- Anmeldung für Admin und Kunden wird auf dem Server geprüft (Sitzungs-Cookie, 8 Stunden, Begrenzung gegen Passwort-Raten).
- Je nach Rolle bekommt der Browser nur erlaubte Daten: Admin alles, Kunde nur eigene Daten, Besucher nur öffentliche Inhalte (keine Passwort-Hashes).
- Schreiben: Admin ersetzt den Datenbestand; Kunden ändern nur eigene Datensätze; Besucher können Anfragen, Registrierungen und Passwort-Reset (nur bei vorgemerktem Reset) anlegen.
- Die Seite erkennt den Server automatisch (`/api/db`). Ohne Server (VS Code Live Server) läuft alles wie bisher im Browser-Speicher; localStorage-Schlüssel sind unverändert.
- Tests: `tests/server/backend-test.py` (22 Prüfungen, mit Postgres-Attrappe). Archiv zum Hochladen: `build_ample/make_ample.sh`.

## Nachtrag 31 – Datenbank ohne Test- und Kundendaten
- Beim ersten Start legt der Server nur Zugang, Version und Einstellungen an; Kunden, Anfragen, Projekte, Angebote, Rechnungen, Support, Aktivitäten usw. bleiben leer (`stripCustomerData`).
- Umgebungsvariable `NX_RESET_ID=<Kennung>` leert die Datenbank einmalig beim Start (je Kennung nur einmal).
- Browser-Reste einer leeren Server-Datenbank werden verworfen, damit keine alten Testdaten zurückgeschrieben werden.

## Nachtrag 32 – Ersteinrichtung, keine Zugangsdaten im Code, sichere Passwörter, Admin-Konten
- Kein Admin-Zugang und keine Demo-Daten mehr im Code: `seed()` liefert leere Startdaten (`auth: null`). Beispieldaten liegen nur noch in `tests/fixtures/demo-seed.js` und werden von `tests/serve.py` für Testläufe eingespielt.
- Ersteinrichtung beim ersten Aufruf von `/admin/` (Benutzername, Passwort mind. 12 Zeichen mit Buchstaben und Zahlen). Mit Server zusätzlich Einrichtungs-Code (`NX_SETUP_CODE`); der Server erlaubt die Einrichtung nur einmal.
- Passwörter: Browser sendet nur den Hash, der Server speichert ihn zusätzlich mit scrypt (`s1$…`). Admin-Konten liegen in der Tabelle `kv` (Schlüssel `nx_admins`), nicht mehr im Datenobjekt.
- Weitere Administratoren: Karte „Administratoren“ unter „Passwort ändern“ (anlegen, Passwort setzen, löschen).
- Entfernt: Demo-Kontohinweis im Kundenportal, „Demo“-Texte in admin.js/portal.js/Startseite, persönliche FormSubmit-Adresse aus den Standardeinstellungen (bitte unter Website-Einstellungen eintragen).
- Veraltete Admin-Seiten überschreiben keine neuen Registrierungen/Anfragen/Automatik-Ergebnisse (Revisionsmarke `_r`) und keine Kundenpasswörter.

## Nachtrag 33 – Server-Sicherungen, Dateien, Automatik
- Sicherungen: täglich automatisch (30 Tage), manuell, Download und Wiederherstellung im Menü „Backup“ (vor jeder Wiederherstellung wird der aktuelle Stand gesichert).
- Dateien: neuer Menüpunkt „Dateien“ (Upload bis 10 MB je Datei, Zuordnung zu Kunde/Projekt/Rechnung, Speicherung in Postgres, 400 MB gesamt); Kunden sehen im Portal den Reiter „Dateien“ nur mit ihren Dateien. Auslieferung immer als Download.
- Automatik (`server/automation.js`): Monatsrechnungen als Entwurf, sobald fällig; optional Zahlungserinnerung/1. und 2. Mahnung als Dokument. Es wird nichts versendet. Schalter in „Einstellungen“; Standard: Monatsrechnungen an, Mahnwesen aus.
- Tests: `tests/server/backend-test.py` (60 Prüfungen). Der Menüpunkt „Dateien“ (nach „Website-Einstellungen“) ist in admin.js ergänzt; Hashes in `tests/admin-unchanged-test.js` aktualisiert.

## Nachtrag 34 – Getrennte Admin-Seite (zwei Apps, eine Datenbank)
- Derselbe Code läuft als zwei Apps mit derselben Datenbank, gesteuert über `NX_MODE`: `public` (Webseite + Kundenportal; kein `/admin/`, keine Admin-Skripte, keine Admin-Schnittstellen, Admin-Login serverseitig verweigert) und `admin` (nur Admin; `/` leitet nach `/admin/`, öffentliche Seiten leiten zu `NX_PUBLIC_URL`, Kunden-Login und Schreibzugriffe ohne Admin-Sitzung werden verweigert). `all` (Standard) verhält sich wie bisher.
- Wartung (Sicherungen, Automatik) läuft mit Datenbank-Sperre, damit zwei Apps sie nicht doppelt ausführen.
- Test: `tests/server/modus-test.py` (17 Prüfungen), `tests/server/backend-test.py` weiterhin 60/60.

## Nachtrag 35 – Test- und Demo-Inhalte entfernt
- Entfernt: Ordner `tests/` (inkl. Beispieldaten), Testberichte, Screenshots, Demo-Bankbewegungen und Demo-Schaltflächen in der Buchhaltung, Schaltflächen „Demo-Daten zurücksetzen“, Seeding-Hook für Testdaten, Hinweis „Lokale Vorschau (Demo-Daten)“ in der Fußzeile. Frühere Nachträge nennen die Tests noch als Verlauf.

## Nachtrag 36 – Kontoauszug-Import (CSV, Excel, PDF)
- Buchhaltung → „Bank & Zahlungsabgleich“: Knopf „Kontoauszug importieren“. Unterstützt CSV (Trennzeichen und Zeichensatz automatisch), Excel `.xlsx` und PDF (mit Text). Die Datei wird nur im Browser gelesen.
- Spalten werden an den Überschriften erkannt (Datum, Betrag oder Soll/Haben, Text, Name); sonst Zuordnung per Auswahl. PDF: Zeilen mit Datum und Betrag; Option „letzte/vorletzte Zahl“ (Saldo). Vorschau mit Auswahl und Einnahme/Ausgabe je Zeile; doppelte Buchungen werden erkannt.
- Zahlungen mit Rechnungsnummer (R-JJJJ-NNNN) im Text werden automatisch der Rechnung zugeordnet, sofern der Betrag zum offenen Betrag passt.
- Mitgelieferte Bibliotheken (`assets/vendor/`): pdf.js (Apache-2.0) und JSZip (MIT). Entfernt: „Synchronisierung testen“.

## Nachtrag 37 – Layout, Live-Abgleich, Benachrichtigungen
- Admin: feste Arbeitsfläche (Kopf und Fuß immer sichtbar), Seitenwahl (‹ 1 2 3 ›) für Menü und Listen bei Platzmangel (`assets/js/admin-layout.js`). Öffentliche Seite: Kopfleiste bleibt oben. Nach-oben-Button entfernt.
- Live-Abgleich (`assets/js/live-sync.js`): die Administration prüft alle 4 s (im Hintergrund alle 15 s), ob sich die Datenbank geändert hat, und übernimmt Neues in die offene Seite, sobald gerade nichts bearbeitet wird. Neue Anfragen, Kundenregistrierungen, Support-Anfragen und Chat-Nachrichten lösen Hinweis, Ton, Tab-Titel-Zähler und (nach Erlaubnis über die Glocke in der Kopfleiste) eine Systembenachrichtigung am PC/Smartphone aus (`admin/sw.js`, nur über HTTPS).

## Nachtrag 38 – Export-Auswahl, Beleg-/Kontoauszug-Import, Mitarbeiter-Rechte

- **Export überall mit Auswahl CSV / Excel / PDF** (`assets/js/export.js`, Excel mit JSZip, PDF mit eigenem Schreiber).
- **Import von Kontoauszügen und vom Firmenkonto bezahlten Rechnungen** als PDF oder Foto. Handy: PDF oder Foto (Galerie oder Kamera). PC: nur PDF. Kein OCR: Fotos werden mit Vorschau manuell erfasst, PDFs über Textmuster gelesen und vor dem Übernehmen geprüft.
- **Buchhaltung:** der Stand wird bei jeder Ansicht neu aus den Daten geladen (verhindert veraltete Daten nach neuem Login).
- **Mitarbeiter-Konten (nur mit Server):** In der Userverwaltung über „+ Neuer Benutzer“ wählbar: Kunde, Mitarbeiter oder Administrator. Der separate Administratoren-Bereich unter „Passwort ändern“ entfällt.
  - Mitarbeiter haben Zugang zum Adminbereich, sehen aber nur freigegebene Bereiche: Anfragen, Kalender, Projekte & Support, Verrechnung, Buchhaltung, Finanzen, Zeiterfassung, Userverwaltung (Kunden), Einstellungen, Dateien.
  - Die Rechte werden **auf dem Server** bei jeder Anfrage aus dem Konto gelesen: nicht freigegebene Daten werden gar nicht ausgeliefert, Schreibzugriffe werden verworfen, Backups, Konten und Automatik bleiben Administratoren vorbehalten. Änderungen an Rechten oder Sperren wirken sofort.
  - Kunden können sich nie im Adminbereich anmelden. Eigenes Konto und letzter Administrator können nicht gelöscht, gesperrt oder herabgestuft werden.
  - Kunden-Datensätze können mit Server nicht mehr die Rolle „Mitarbeiter“ erhalten (diese Rolle sperrte das Kundenportal).

## Nachtrag 39 – Dateien direkt an Anfrage und Projekt, kleine Korrekturen
- Der Menüpunkt „Dateien“ im Adminbereich entfällt (auch das Mitarbeiter-Recht „Dateien“). Dateien werden dort hinzugefügt, wo sie gebraucht werden: im Dialog einer **Anfrage** („Dateien zur Anfrage“, intern – der Kunde sieht sie nie) und im Dialog eines **Projekts** (für den Kunden im Portal sichtbar; Dateien der ursprünglichen Anfrage bleiben intern und werden dort mit „aus der Anfrage“ angezeigt).
- Mitarbeiter dürfen Dateien nur in Bereichen sehen/hochladen/löschen, die ihnen freigegeben sind (Anfragen bzw. Projekte); Administratoren überall.
- Kundenportal: Knopf „Konto erstellen“ (statt „Konto lokal erstellen“). Selbst registrierte Kunden erhalten immer die Rolle „Kunde“ (Server erzwingt das).

## Nachtrag 40 – Kopfleiste und Profil
- Admin-Kopfleiste: Titel „Administration“ entfernt; Live-Anzeige und Glocke rechts, daneben der runde Profil-Knopf mit den Initialen des angemeldeten Kontos (aus Name, sonst Benutzername), dann „Abmelden“.
- Profil-Dialog (Knopf mit Initialen): jeder Administrator/Mitarbeiter ändert Name, Benutzername und Passwort (Passwort nur mit bisherigem Passwort). Der Menüpunkt „Passwort ändern“ entfällt. Server: `PUT /api/me`.
- Administratoren ändern in der Userverwaltung Name, Benutzername und Passwort jedes Kontos. Danach werden dessen andere Anmeldungen beendet. Das Passwort kann nur noch über diese Wege geändert werden (nicht mehr über die Datensynchronisierung).

## Nachtrag 41 – Handy-Menü, Kundenprofil
- Handy: das geöffnete Admin-Menü ist undurchsichtig (zuvor schien der Hintergrund durch).
- Kundenportal: Meldungen „Profil gespeichert.“ / „Anfrage gespeichert.“ (statt „lokal“).
- **Fehlerbehebung:** Nach Registrierung oder dem Festlegen eines neuen Passworts war der Kunde noch nicht serverseitig angemeldet, Profiländerungen wurden bis zur nächsten Anmeldung nicht in der Datenbank gespeichert. Jetzt meldet das Portal den Kunden dort sofort am Server an.

## Nachtrag 42 – Ablauf Anfrage → Projekt → Dokumente
- Anfrage: Knopf „Annehmen und Projekt anlegen“. Die angenommene Anfrage verschwindet aus „Anfragen“ (bleibt im Projekt verknüpft, ihre Dateien erscheinen dort) und der Projekt-Dialog öffnet sich sofort.
- Projekt-Dialog: Bereich „Dokumente zum Projekt“ mit „+ Kostenvoranschlag“, „+ Angebot“, „+ Rechnung“ (Kunde und Projekt vorbelegt) sowie Ansehen, Bearbeiten und „Per E-Mail senden“ je Dokument. Die Menüpunkte unter Verrechnung bleiben als Gesamtübersicht.

## Nachtrag 43 – Dokumente im Kundenportal je Projekt
- Kundenportal → Projekte: jede Projektkarte zeigt „Dokumente“ (Kostenvoranschlag, Angebot, Rechnungen, Zahlungserinnerungen, Mahnungen) mit Status und „Ansehen“. Das Menü „Dokumente“ bleibt als Gesamtliste.
- Server: Der Kunde erhält über die Schnittstelle nur noch versendete Angebote, nicht-Entwurf-Rechnungen und zugehörige Erinnerungen/Mahnungen – Entwürfe sind für Kunden nie abrufbar.

## Nachtrag 44 – Admin-Header
- Header: links nur das Logo, in der Mitte die Suche, rechts Live, Glocke und der Kreis mit den Initialen. „Abmelden“ steht jetzt im Profil-Fenster.
- Fehlerbehebung: Nach hartem Neuladen fehlte teils die Live-Anzeige (Profil-Button saß in der Mitte); sie wird nun zuverlässig eingehängt.
- Fehlerbehebung: Nach Verkleinern und Vergrößern des Fensters landete die Suche vor dem Logo; die Reihenfolge bleibt jetzt immer gleich.

## Nachtrag 45 – „Senden“ statt „E-Mail“
- Angebote, Kostenvoranschläge, Rechnungen, Erinnerungen und Mahnungen haben statt „E-Mail“ den Knopf **Senden** (Listen, Dokument-Dialoge und Projekt-Dialog). Im Dialog speichert er zuerst.
- Senden gibt das Dokument im Kundenportal frei (Angebot „Entwurf“ → „Versendet“, Rechnung kein Entwurf mehr) und verschickt die E-Mail direkt an die Adresse des Kunden, ohne Vorschau. Die Mail enthält die wichtigsten Angaben und den Link zum Kundenportal.
- Der Versand läuft über FormSubmit (wie bisher); hat der Kunde keine E-Mail-Adresse, wird nur im Portal freigegeben. Der Server liefert dem Admin dafür die öffentliche Adresse (`auth.publicUrl`).

## Nachtrag 46 – Eine E-Mail für alles
- Einstellungen: der Punkt „E-Mail (FormSubmit)“ entfällt. Anfragen, Kontaktnachrichten, Termin-Erinnerungen und Kunden-Mails nutzen die E-Mail-Adresse aus den Unternehmensdaten (eine früher hinterlegte FormSubmit-Adresse gilt nur als Ersatz, solange dort nichts steht).

## Nachtrag 47 – Annehmen/Ablehnen und Zahlungsmeldung
- Kundenportal (Dokumente und Projekte): Bei versendeten Angeboten und Kostenvoranschlägen gibt es **Annehmen** und **Ablehnen** (Ablehnen nur mit Begründung). Die Entscheidung bleibt sichtbar.
- Bei Rechnungen, Zahlungserinnerungen und Mahnungen gibt es **Ich habe bezahlt**. Danach steht dort „Zahlung gemeldet – wird von uns geprüft“.
- Admin: Dashboard-Handlungsbedarf und Hinweise (Glocke) für angenommen/abgelehnt (mit Grund) und gemeldete Zahlungen. Im Angebot **Entwicklung starten** (Projekt wird „Laufend“). In der Rechnung **Zahlung bestätigen** (bucht die Zahlung) oder **Nicht eingegangen**. Eine Rechnung gilt erst nach deiner Bestätigung als bezahlt.
- Kontoauszug-Import: erkannte Zahlungen werden nur noch **vorgeschlagen** (Hinweis an der Rechnung) und erst nach deiner Bestätigung gebucht.
- Server: Kunden dürfen nur Annehmen/Ablehnen (mit Grund) eigener versendeter Angebote und eine Zahlungsmeldung zu eigenen Rechnungen setzen; ein älterer Admin-Stand überschreibt solche Meldungen nicht.

## Nachtrag 48 – E-Mail-Versand und „Senden“
- **Fehlerbehebung E-Mail:** Der Server setzte „Referrer-Policy: same-origin“. Dadurch schickte der Browser an FormSubmit keine Herkunftsangabe mit, und FormSubmit lehnte jede Mail mit „Make sure you open this page through a web server“ ab. Jetzt wird die Herkunft (nur die Adresse der Seite) mitgeschickt. Betrifft alle Mails (Senden, Anfragen, Kontakt, Termin-Erinnerungen).
- „Senden“ meldet jeden Schritt (im Portal freigegeben, E-Mail wird gesendet, Ergebnis), hat eine Zeitgrenze von 20 Sekunden für den Mail-Dienst und zeigt Fehler im Klartext.

## Nachtrag 49 – Zahlung bestätigen direkt in der Liste
- Rechnungen: bei gemeldeter oder im Kontoauszug erkannter Zahlung erscheint in der Zeile der Knopf **Zahlung bestätigen** (Dialog mit Betrag und Datum, „Zahlung bestätigen“ oder „Nicht eingegangen“). Der Handlungsbedarf im Dashboard öffnet denselben Dialog direkt.

## Nachtrag 50 – Sicherheit, Barrierefreiheit, Texte (Dezember 2026)
- Sicherheits-Header (CSP, X-Frame-Options, HSTS, Permissions-Policy) auf allen Antworten.
- Login-/Registrierungs-Sperre nutzt die letzte (vom Proxy gesetzte) IP aus X-Forwarded-For.
- Kundenpasswörter: mindestens 12 Zeichen mit Buchstaben und Zahl (wie im Admin).
- Interne Zeiteinträge werden nie an Kunden ausgeliefert.
- Kunden können gegen eine Rechnung einen Einwand (Grund Pflicht) erheben; Admin sieht ihn im Handlungsbedarf und in der Rechnungsliste und markiert ihn als erledigt.
- Datenschutz- und Kontakttext an die Serverspeicherung angepasst.
- Barrierefreiheit: Skip-Link, größere Touch-Ziele, besserer Textkontrast, reduzierte Bewegung.

## Nachtrag 51 – Sicherheit & Datenschutz (Runde 2)
- Passwort-Zurücksetzen/Aktivierung nur noch mit **Aktivierungscode** (8 Zeichen, 7 Tage gültig, vom Admin im Kundendialog/„Passwort zurücksetzen" angezeigt). Neuer Endpunkt `POST /api/activate` (Rate-Limit, max. 10 Fehlversuche je Code); der öffentliche Schreibweg setzt keine Passwörter mehr.
- `POST /api/probe`: liefert nur, ob für eine E-Mail eine Aktivierung offen ist (keine Kundenliste mehr öffentlich).
- Öffentliche Ansicht enthält keine Kunden mehr; Einstellungen per Whitelist (öffentlich / Kunde getrennt).
- Registrierung erzwingt Status „aktiv", doppelte E-Mail wird mit Hinweis abgewiesen.
- Datenschutzerklärung: Punkte 3, 5, 6, 7, 9, 10 an die tatsächliche Verarbeitung angepasst (Hoster Ample, FormSubmit, Session-Cookie, Aktivierungscode).
- Hinweis: Bestehende Kunden mit offener Aktivierung brauchen einmal „Passwort zurücksetzen" im Admin, um einen Code zu erhalten.

## Nachtrag 52 – SEO
- Alle Seiten: Beschreibung und Open-Graph-Angaben; Kundenportal mit `noindex`.
- Server liefert `/robots.txt` und `/sitemap.xml` (Basis `NX_PUBLIC_URL`); die Admin-App sperrt alles; Admin und Kundenportal senden `X-Robots-Tag: noindex`.
- Offen: Leistungen und Projekte werden per JavaScript befüllt (Suchmaschinen sehen wenig Text); kein Vorschaubild (`og:image`) und keine strukturierten Daten, da Firmendaten noch fehlen.

## Nachtrag 53 – Gleichzeitige Speicherungen
- Schreibzugriffe auf die Hauptdaten (`PUT /api/db`, `/api/activate`) laufen nacheinander (Sperre im Server plus Postgres-Advisory-Lock, auch zwischen öffentlicher und Admin-App). So gehen Änderungen nicht verloren, wenn viele Kunden gleichzeitig speichern.

## Nachtrag 54 – Testdaten löschen, Darstellung
- Backup-Seite: Knopf „Testdaten löschen“ (legt vorher automatisch eine Sicherung an und löscht Kunden, Anfragen, Angebote, Rechnungen, Mahnungen, Projekte, Zeiten, Verträge, Nachrichten und Protokolle; Administrator-Konto und Einstellungen bleiben). „Manuelle Sicherung“ und „Automatisches Backup“ stehen nebeneinander.
- Finanzübersicht: Monate ohne Rechnungen und ohne Zahlungseingang werden ausgeblendet.
- Buchhaltung: Abstände, Tab-Leiste mit aktivem Reiter, Bankverbindung „manuell“ statt „manual“. Verträge: Abstand zwischen Werkzeugleiste und Tabelle.
- Einstellungen: Speichern-Knopf klebt nicht mehr am unteren Rand (liegt am Ende des Formulars). Auswahl-Kacheln der Server-Automatik neu gestaltet. Dashboard: lange Handlungsliste scrollt, Schnellaktionen sind alle gleich.
- Server: auch die Automatik (Monatsrechnungen/Mahnungen) schreibt über die Sperre; fehlende Mahn-Einstellungen werden mit Standardwerten ergänzt.

## Nachtrag 55 – Infotexte entfernt, Admin-Layout vereinheitlicht
- Erklärtexte entfernt (Backup, Archiv, Server-Sicherungen, Automatik, Bankimport, Beleg, Rechnungsformular, Ersteinrichtung, Portal: Dateien/Passwort/Löschung, leere Katalogeinträge gekürzt). Pflicht-, Rechts- und Fehlertexte bleiben.
- Testdaten-Button steht ohne Zusatztext rechts unter den Backup-Karten; Backup-Karten volle Breite.
- Admin: einheitliche Seitentitel, Karten, Kennzahlen-Raster, Filterleisten, Tabellen (Kopfzeilen, Abstände, Aktionsspalte), Seitenmenü-Abstände, Schnellaktionen mit fester Kachelhöhe.

## Nachtrag 56 – Sicherheit, Leistung, Bedienung (Prüfpunkte A1–A5, C1–C2, D1)
- Kundenportal: Kunden können E-Mail, Rolle und fremde Felder nicht mehr ändern (nur Name, Telefon, Adresse); Support-Tickets nur neu anlegen, Chat nur anhängen, Anfragen nur eigene neue. Kunden sehen keine fremden Anfragen mehr.
- Größenlimits je Rolle (Admin/Mitarbeiter 12 MB, Kunde 3 MB, anonym 1 MB); Textfelder werden gekürzt. Anfrage-Daten werden serverseitig normalisiert (Datum/Status immer vorhanden).
- Anonyme Anfragen blockieren die globale Sperre nicht mehr (Body wird vor der Sperre gelesen); Server-Timeouts gesetzt; Statistik-Schlüssel begrenzt.
- Pfade mit doppeltem Schrägstrich/Backslash/`..` erreichen das Admin-JS in der öffentlichen App nicht mehr.
- Registrierung: belegte Kundennummer wird serverseitig neu vergeben, das Portal übernimmt die vergebene Nummer.
- gzip + ETag/Cache für Textdateien (CSS 133 → 29 KB); sieben ungenutzte Bilder entfernt.
- Dialoge: Fokus wandert in den Dialog, Tab bleibt darin, beim Schließen zurück zum Auslöser.

## Nachtrag 57 – Sitzungen und Anmeldung (Prüfpunkte A6–A8, A12)
- Kunden-Sitzungen enden sofort, wenn das Konto gesperrt, inaktiv oder gelöscht wird. Nach einer Passwortänderung werden alle anderen Sitzungen des Kunden beendet.
- Passwort ändern im Portal prüft das alte Passwort jetzt auch am Server.
- Login-Begrenzung: Versuche zählen sofort (auch bei parallelen Anfragen), zusätzlich eine Grenze je Konto; ein Erfolg nimmt den Eintrag zurück. Unbekannte Konten kosten gleich viel Rechenzeit wie bekannte.
- `/api/probe` gibt keine Kundennummer mehr zurück; Fehlermeldungen enthalten keine Datenbanktexte mehr.
- Aktivierungscode: Die Sperre nach 10 Fehlversuchen gilt nur noch 15 Minuten (vorher bis zum neuen Code durch den Admin), damit Fremde einen Kunden nicht dauerhaft aussperren können.
- Login-, Aktivierungs-, Registrierungs- und Anfrage-Zähler werden in der Datenbank gespeichert (Tabelle `rl`): sie bleiben nach einem Neustart erhalten und gelten für beide Apps.
- Bewusst nicht geändert: A7 (Hash in der Sitzung), da dafür der Anmeldeablauf umgebaut werden müsste.

## Nachtrag 58 – Suchmaschinen-Grundlagen (Prüfpunkt E)
- Der Server fügt in jede öffentliche Seite (außer dem Kundenportal, das auf `noindex` steht) automatisch die Canonical-Adresse und `og:url` mit der echten Domain ein; auf der Startseite zusätzlich JSON-LD (Organization: Name, Adresse der Website, Logo, Kurzbeschreibung). Es werden keine Kontaktdaten erfunden.
- Sitemap enthält `lastmod` je Seite.
- Meta-Beschreibungen von Impressum und Projekte ausführlicher.

## Nachtrag 59 – Bedienbarkeit (Prüfpunkte D2/D3)
- Footer-Links, Rechtslinks, Filter-Chips und Portal-Reiter sind mindestens 44 px hoch; Einwilligungs-Kästchen 22 px statt 13 px.
- Überschriftenstruktur: Footer-Überschriften sind als Ebene 2 ausgezeichnet (kein Sprung von H1 auf H4), Leistungen und Über uns haben eine unsichtbare H2 vor den Karten, die Anmeldung im Kundenportal ist als H1 ausgezeichnet.

## Nachtrag 60 – Testdaten löschen vollständig
- „Testdaten löschen“ entfernt jetzt auch alle hochgeladenen Dateien sowie Ausgaben, Bankbuchungen, Belege, Anlagen und das Änderungsprotokoll der Buchhaltung. Steuer-Einstellungen und Kategorien bleiben erhalten. Vorher wird weiter automatisch eine Sicherung angelegt.

## Nachtrag 61 – Anbieter-Unabhängigkeit
- `.env.example` mit allen Variablen (ohne Werte); `.gitignore` schließt `.env`, Exporte und Schlüssel aus. Neue Variable `DATABASE_SSL` (auto/require/verify/disable).
- Datenbank-Aufbau als SQL-Migrationen in `server/migrations/` (001 Grundtabellen, 002 Zähler); der Server führt neue Dateien beim Start aus (Tabelle `schema_migrations`, Sperre gegen gleichzeitigen Start). Bestehende Datenbanken bleiben unverändert (alle Befehle wiederholbar). Das Build-Skript kopiert den Ordner mit.
- `tools/backup-export.sh` (pg_dump → sofort mit age verschlüsselt → optional rclone-Upload, Aufbewahrung) und `tools/restore.sh`.
- `UMZUG.md`: Umzugsanleitung, Speicherort-Empfehlung, Domain.

## Nachtrag 62 – Bilder verkleinert (Prüfpunkt C3)
- Hero-Hintergrund als WebP (80 KB statt 332 KB), JPG-Fallback neu gepackt (125 KB); Hero-Logo, Kopf-Symbol und Footer-Logo als WebP-Varianten über `<picture>`/`image-set` (Fallback bleibt PNG/JPG). Die Startseite lädt rund 195 KB statt rund 650 KB Bilder.

## Nachtrag 63 – Rechtstexte nutzen die Unternehmensdaten aus dem Admin
- Impressum, Datenschutzerklärung und AGB übernehmen Inhaber, Straße, PLZ, Ort, Telefon, E-Mail und UID automatisch aus Admin → Einstellungen → Unternehmensdaten. `assets/js/legal.js` gilt nur noch als Vorgabe, wenn dort etwas leer ist. Solange Pflichtangaben fehlen, bleiben die Platzhalter sichtbar; der Betreiber-Hinweis verweist auf die Einstellungen.

## Nachtrag 64 – Monitoring der Kunden-Webseiten (lokal, noch nicht veröffentlicht)
- Neue Migration `003_monitoring.sql` (Tabellen `monitor_sites`, `monitor_checks`, `monitor_alerts`; bestehende Tabellen unverändert). Nur in der Admin-App aktiv; die Public-App antwortet auf `/api/monitor/*` mit 404.
- `server/monitoring.js`: Erreichbarkeit/Antwortzeit (HTTP-Status < 400 = online, 10 s Zeitlimit), täglich SSL-Ablauf (aus dem Zertifikat) und Domain-Ablauf (RDAP, sonst Handeintrag), Warnung nach 2 Fehlversuchen in Folge, Entwarnung bei Wiederkehr, Ablaufwarnungen bei 30 und 7 Tagen, Prüfergebnisse älter als 90 Tage werden täglich gelöscht. Nur eingetragene Adressen; private/interne Netze, fremde Ports, Zugangsdaten in der Adresse sind gesperrt.
- Jede Webseite gehört einem Kunden (Server prüft die Kunden-ID). Läufe: `POST /api/monitor/run` und `/api/monitor/run/daily` mit Job-Token oder Admin-Sitzung, mit Sperre gegen Doppelläufe; eingebauter Zeitgeber als Rückfall (`MONITOR_INTERNAL=off` schaltet ihn ab).
- `server/mailer.js`: Mailversand über austauschbaren Anbieter (FormSubmit, optional Brevo), nur über Umgebungsvariablen (`MAIL_PROVIDER`, `ALERT_TO`, bei Brevo `MAIL_*`); ohne Einstellung erscheinen Warnungen nur im Adminbereich. Knopf „Test-Mail senden“ auf der Monitoring-Seite (max. 5 pro Stunde). FormSubmit-Versand vom Server ist noch ungetestet (kein Internet in der Werkstatt).
- Adminseite „Monitoring“ (nur Administratoren): Status, Antwortzeit, Verfügbarkeit 30 Tage, SSL-/Domain-Ablauf, letzte Ausfälle, offene Warnungen, Verlauf, „Jetzt prüfen“, Hinweis wenn die letzte Prüfung über 15 Minuten zurückliegt.
- Geprüft lokal: Anlegen/Ändern/Löschen, Warnung/Entwarnung ohne Doppelmeldung, Ablaufstufen, SSL-Auslese, Token-Schutz, Sperre privater Ziele, Public-App ohne Zugriff, bisherige Regressionstests grün.

## Nachtrag 65 – Support-System (lokal, noch nicht veröffentlicht)
- Neue Migration `004_support.sql` (Tabellen `support_tickets`, `support_messages`, `support_files`; bestehende Daten und Tabellen unverändert). Die alten Support-Einträge im Kunden-JSON bleiben unberührt und erscheinen im Admin nur noch, falls welche vorhanden sind.
- `server/support.js`: Kunde legt Anfragen an (Art Problem/Änderung/Erweiterung, Dringlichkeit, optional eigene Webseite aus dem Monitoring, Beschreibung, bis zu 3 Dateien je Nachricht, je 5 MB, PNG/JPG/WEBP/GIF/PDF mit Inhaltsprüfung, insgesamt 100 MB), sieht Status (Neu, In Arbeit, Wartet auf Kunde, Erledigt) und schreibt mit uns. Die Kunden-ID kommt immer aus der Sitzung; fremde Anfragen, Nachrichten, Dateien und Webseiten sind für andere Kunden nicht erreichbar (404). Grenzen: 5 neue Anfragen und 30 Nachrichten pro Stunde, höchstens 20 offene Anfragen.
- Admin-Seite „Support“ (Bereich Projekte): Liste mit Filtern (Status, Art, Kunde, Suche in Betreff und Nachrichten), Antworten, Status und Dringlichkeit ändern, interne Notizen und Dateien, die der Kunde nie sieht. Antwort setzt „Neu“ auf „In Arbeit“; antwortet der Kunde auf „Wartet auf Kunde“, geht es zurück auf „In Arbeit“, bei „Erledigt“ auf „Neu“.
- Benachrichtigung: Sammel-Mail (nur Betreff, Kunde, Art, Dringlichkeit) an den Admin, ausgelöst alle 2 Minuten in der Admin-App bzw. beim Monitoring-Lauf; ohne Mail-Einstellung nur die Markierung „Neu“ in der Liste.
- Kundenportal: „Support & Wartung“ zeigt zusätzlich „Meine Webseiten“ mit Status aus dem Monitoring (nur die eigenen, ohne interne Notizen).
- Geprüft lokal: Kundentrennung, interne Notizen unsichtbar, Dateiregeln, Statuslogik, Mengenbegrenzung, Benachrichtigung; Oberfläche am Desktop und Handy; alle bisherigen Regressionstests grün.

## Nachtrag 66 – Kundenübersicht (lokal, noch nicht veröffentlicht)
- Neue Migration `005_leistungen.sql` (Tabelle `customer_services`; nur neu). Keine Passwörter: gespeichert werden nur Anmelde-Adresse, Benutzername und ein Hinweis, wo die Zugangsdaten liegen (z. B. Passwort-Manager).
- `server/customerinfo.js` (nur Administratoren, nur Admin-App): je Kunde Webseiten aus dem Monitoring, Leistungen (Webseite, Domain, Hosting, Zertifikat, Wartung, Sonstiges) mit Anbieter, Ablaufdatum, automatischer Verlängerung und optionaler Zuordnung zu einer Webseite des Kunden, offene Support-Anfragen. Übersicht aller Kunden mit Zählern, nächstem Ablauf und „Anstehende Abläufe (60 Tage)“.
- Erinnerungen bei 30 und 7 Tagen vor Ablauf, je einmal (Mail, falls eingerichtet; sonst Anzeige in der Übersicht). Ändert sich das Datum, beginnt die Erinnerung von vorn. Läuft im täglichen Monitoring-Lauf.
- Admin-Seite „Kundenübersicht“; Zeilenklicks der neuen Seiten funktionieren auch auf Folgeseiten der Tabellen.
- Geprüft lokal: Zugriffsschutz, Eingabeprüfung, Kundentrennung, Zähler, Erinnerungsstufen, Oberfläche; alle bisherigen Tests grün.

## Nachtrag 67 – Wissensdatenbank (lokal, noch nicht veröffentlicht)
- Neue Migration `006_wissen.sql` (Tabelle `kb_articles`; nur neu). Artikelarten: Anleitung, Lösung (Problem/Lösung), Vorlage (Antwort-Vorlage). Mit Kategorie, Schlagwörtern, optionaler Kundenzuordnung.
- `server/kb.js`: Administratoren und Mitarbeiter mit Bereich „Projekte“ lesen und bearbeiten, nur Administratoren löschen. Kunden sehen im Portal (neu: „Hilfe & Anleitungen“) nur Artikel, die freigegeben sind und allgemein sind oder zu ihnen gehören. Vorlagen sind immer intern (auch bei gesetzter Freigabe). Fremde Kundenartikel und interne Artikel liefern 404.
- Admin-Seite „Wissensdatenbank“ mit Filtern (Art, Kategorie, Kunde, Suche in Titel/Text/Schlagwörtern), Ansicht, Bearbeiten, „Text kopieren“. Darstellung sicher: Text wird zuerst maskiert, dann nur Absätze, Listen („- “), Zwischenüberschriften („## “), **fett** und https-Links erzeugt; Skript-Text wird nie ausgeführt.
- Im Support-Antwortfenster gibt es „Vorlage einfügen“ (allgemeine Vorlagen und Vorlagen des jeweiligen Kunden).
- Geprüft lokal: Sichtbarkeitsregeln, Kundentrennung, Suche, Freigabe/Löschen, Maskierung, Oberfläche Desktop/Handy; alle bisherigen Tests grün.

## Nachtrag 68 – Datenschutz-Ergänzung und Löschung gelöschter Kunden (14.12.2026, lokal)
- `datenschutz.html`: Absätze zu Support-Anfragen, Webseiten-Überwachung/Leistungsübersicht und Hilfe & Anleitungen (unter Punkt 6), Speicherdauer (Punkt 10) um Löschung dieser Daten und 90 Tage Prüfverlauf ergänzt. FormSubmit-Abschnitte unverändert.
- Neu `server/retention.js`: Im täglichen Lauf der Admin-App werden Support-Anfragen (samt Nachrichten und Anhängen), Leistungen, überwachte Webseiten (samt Verlauf und Meldungen) und kundenbezogene Wissensartikel von Kunden gelöscht, die im Kundenbestand nicht mehr vorkommen (also nach Ablauf der 30-Tage-Frist). Allgemeine Artikel bleiben. Sicherheitsbremse: ohne lesbaren Kundenbestand wird nichts gelöscht.
- Lokal getestet: Daten eines unbekannten Kunden entfernt, Daten eines vorhandenen Kunden und allgemeine Artikel bleiben.

## Nachtrag 69 – Mail-Empfänger aus den Unternehmensdaten (14.12.2026, lokal)
- `server/mailer.js`: Standardanbieter ist FormSubmit; Empfänger ist die E-Mail-Adresse aus Admin → Einstellungen → Unternehmensdaten (Feld E-Mail bzw. FormSubmit-Adresse). Keine Umgebungsvariablen mehr nötig. `ALERT_TO` und `MAIL_PROVIDER` bleiben als optionale Überschreibung (`MAIL_PROVIDER=none` schaltet Mails aus). Die Adresse wird bei jedem Versand und minütlich neu gelesen; ungültige Adressen werden ignoriert.
- Monitoring-Hinweis und `.env.example` angepasst. Lokal getestet (leer/gesetzt/ungültig/none); der echte Versand an FormSubmit ist ohne Internet nicht prüfbar.

## Nachtrag 70 – Kundenportal: Optik (15.12.2026, lokal)
- Nur `assets/css/public.css` (Block „Kundenportal“, gilt nicht für den Admin): Navigation links als Glas-Karte mit Farbverlauf-Auswahl und abgesetztem „Abmelden“, Inhalte als Karten mit einheitlichem Abstand, Überschriften größer, Kennzahl-Kacheln und Tabellen im Seitenstil, „Konto löschen“ als dezent roter Bereich, Formulare volle Breite.
- Handy: Navigation als waagrechte Pillen-Leiste statt hoher Spalte; Karten mit kleineren Rändern.
- Lokal geprüft: alle Portalseiten Desktop und Handy, kein waagrechtes Scrollen, keine Konsolenfehler.

## Nachtrag 71 – Admin-Menü: neue Reihenfolge (15.12.2026, lokal)
- `assets/js/admin.js`: Dashboard, Kalender, Anfragen, Projekte, Support, Kundenübersicht, Monitoring, Wissensdatenbank, Zeiterfassung, Verrechnung, Finanzen, Buchhaltung, Userverwaltung, Website-Einstellungen, Einstellungen, Backup.

## Nachtrag 72 – Monitoring: eigene Seiten und Monitoring-Ansicht (15.12.2026, lokal)
- Eigene Seiten (Hauptseite, Adminbereich) lassen sich ohne Kunde überwachen: reservierter Wert `intern` statt Kunden-ID (keine Migration). Auswahl „NEXORA – eigene Seite“ im Formular und Schnellknöpfe „＋ NEXORA Hauptseite / Adminbereich“ (Adresse aus `NX_PUBLIC_URL` bzw. aktueller Adresse). Eigene Seiten stehen oben; `retention.js` löscht sie nicht.
- Neue Ansicht statt Tabelle: Statusbanner (alles erreichbar / n gestört), je Webseite eine Karte mit Status, Verfügbarkeit 30 Tage / 7 Tage / 24 Std., letzter Antwortzeit, Balkenreihe der letzten 60 Prüfungen, Antwortzeit-Verlauf, Ø/schnellste/langsamste Antwort, SSL- und Domain-Ablauf, letzter Ausfall, offene Warnungen, Verlauf/Bearbeiten.
- `server/monitoring.js` liefert dafür zusätzliche Kennzahlen. Lokal geprüft (Desktop/Handy, Anlegen, ungültiger Kunde 404/400, tägliches Aufräumen, Regressionstest Monitoring ALL PASS).

## Nachtrag 73–75 – Sicherheitsprüfung 31.12.2026: H1, M2, M4
- **H1 (Anfragen anderer):** Das Kundenportal liefert Anfragen nur noch über die Kundennummer (`customerId`), nicht mehr über die E-Mail-Adresse. Grund: Die E-Mail eines neuen Kontos ist nicht bestätigt, so konnte jemand mit fremder Adresse fremde Anfragen sehen. Folge: Anfragen, die jemand vor der Registrierung ohne Anmeldung gestellt hat, erscheinen nicht im Portal (der Admin sieht sie weiterhin).
- **M2 (Sitzungen):** In der Tabelle `sessions` steht nur noch ein Hash des Tokens (`sha256`), der Passwort-Hash der Sitzung ist mit dem Token verschlüsselt (AES-256-GCM, `e1$…`). Wer nur die Datenbank liest, kann keine Sitzung übernehmen oder den Passwort-Hash lesen. Migration `007_sitzungen_gesichert.sql` beendet alte Sitzungen einmalig (alle melden sich neu an).
- **M4 (Anfragen von fremden Seiten):** Schreibende API-Aufrufe (POST/PUT/DELETE) mit `Sec-Fetch-Site: cross-site` oder `same-site` werden mit 403 abgelehnt (Schutz auch gegen Schwesterseiten unter derselben Hauptdomain). Aufrufe ohne diesen Header (Skripte, Ample-Jobs) bleiben möglich.
- Nicht umgesetzt: M3 (Passwortregeln im Server) – der Server erhält nur einen Hash und kann die Stärke nicht prüfen; Aufwand hoch, Nutzen gering (betrifft nur das eigene Konto).
- Lokal getestet: Suite Login/Zugriff/Admin/Eingaben (alle bisherigen Prüfungen unverändert) plus neue Tests für H1/M2/M4, Browser-Anmeldung Portal und Admin mit Reload.

## Nachtrag 76 – M3: Passwortregeln im Server
- Neuer Aufruf `POST /api/pwapprove` (max. 30 je 15 Min. und IP): Der Browser meldet ein neues Passwort einmal im Klartext (nur HTTPS, wird nie gespeichert oder protokolliert). Der Server prüft die Regeln (mindestens 12 Zeichen, Buchstaben und Zahlen), berechnet den Hash selbst und merkt sich ihn 10 Minuten (Tabelle `pw_approved`, nur als Hash des Hashs, Migration `008_passwortregeln.sql`).
- Neue Passwörter werden nur angenommen, wenn ihr Hash freigegeben wurde: Registrierung, Aktivierung per Code, Passwortwechsel im Portal, eigenes Admin-Passwort, Anlegen/Ändern von Admin- und Mitarbeiterkonten, Ersteinrichtung. Der Browser ruft dafür `NX.hashNew()` (statt `NX.hash`) auf.
- Bestehende Passwörter bleiben gültig. Lokal getestet: alle bisherigen Prüfungen, neue Tests je Weg, Browser: Registrierung (schwach blockiert, stark angelegt), Passwortwechsel im Portal.

## Nachtrag 77 – Zwei-Faktor, Schritt 1: Passkeys (Fingerabdruck / Face ID)
- Neue Migration `009_passkeys.sql`: Tabellen `passkeys` (öffentlicher Schlüssel je Gerät) und `mfa_tickets` (kurzlebige Bestätigungen, 5 Minuten, höchstens 5 Versuche).
- Anmeldung: Nach richtigem Passwort fragt der Server bei Konten mit Passkey zuerst den Passkey ab (`POST /api/login2`); erst danach beginnt die Sitzung. Gilt für Kunden, Mitarbeiter und Administratoren, auch bei der Aktivierung per Code. Geprüft werden Challenge, Domain (Origin und rpId), Anwesenheit und Verifizierung (Fingerabdruck/Gesicht/Sperre), Signatur (ES256 und RS256, mit Node-Bordmitteln, keine neuen Pakete) und der Zähler (Klon-Schutz).
- Verwalten (`/api/mfa/…`): eigene Passkeys anzeigen, hinzufügen und entfernen (jeweils mit Passwort-Bestätigung, höchstens 10 je Konto). Oberfläche: Mein Profil (Verwaltung) und Kundenportal → Mein Profil.
- Zurücksetzen (`POST /api/mfa/reset`, nur Administratoren), falls jemand sein Gerät verliert: Knopf „Passkeys zurücksetzen“ im Kunden- und im Mitarbeiter-/Admin-Dialog. Beim Umbenennen eines Kontos wandern die Passkeys mit, beim Löschen werden sie entfernt.
- Noch freiwillig. Die Pflicht für alle kommt erst, wenn auch Mail-Code und Authenticator-App fertig sind.
- Lokal getestet: 26 Server-Prüfungen (falscher Origin/Challenge/Signatur, fehlende Verifizierung, Wiederverwendung, Zähler, Ablauf, Versuchsgrenze, fremde Konten, Reset) und Browser mit virtuellem Authenticator für Admin und Kundenportal (einrichten, Anmeldung mit Passkey, Reset).

## Nachtrag 78 – Zwei-Faktor, Schritt 2: Authenticator-App und Wiederherstellungscodes
- Neue Migration `010_authenticator.sql`: Tabellen `totp` (Schlüssel je Konto) und `mfa_recovery` (Wiederherstellungscodes, nur als Hash).
- Authenticator-App (TOTP nach RFC 6238: SHA-1, 6 Stellen, 30 Sekunden, ±1 Zeitfenster; ein Code gilt nur einmal): Einrichtung unter Mein Profil (Admin/Mitarbeiter) bzw. Kundenportal → Mein Profil mit QR-Code und Schlüssel zum Abtippen. Erst nach Eingabe eines richtigen Codes aktiv. Danach 10 Wiederherstellungscodes (werden einmal angezeigt, jeder gilt einmal); neue Codes und Entfernen der App jeweils mit Passwort.
- Anmeldung: Hat das Konto Passkey und/oder App, kommt nach dem Passwort die Passkey-Abfrage; wer sie abbricht (oder keinen Passkey hat), gibt den App-Code oder einen Wiederherstellungscode ein. Je Konto höchstens 10 falsche Codes in 15 Minuten, je Bestätigung höchstens 5 Versuche.
- Der App-Schlüssel liegt verschlüsselt (AES-256-GCM) in der Datenbank. Mit der optionalen Einstellung `NX_MFA_KEY` (beliebiger langer Text) hängt die Verschlüsselung zusätzlich an einem Schlüssel außerhalb der Datenbank.
- QR-Code: `assets/js/qr.js` enthält „QRCode for JavaScript“ von Kazuhiko Arase (MIT-Lizenz, Hinweis in der Datei); wird nur beim Einrichten geladen und läuft im Browser.
- „Passkeys zurücksetzen“ (Admin) entfernt jetzt auch App und Wiederherstellungscodes; beim Umbenennen oder Löschen eines Kontos wandern bzw. verschwinden sie mit.
- Lokal getestet: 26 Server-Prüfungen für die App (falscher/alter/doppelt genutzter Code, Wiederherstellungscode einmalig, Ticket- und Konto-Sperre, Reset) plus die 26 Passkey-Prüfungen, Browser (Einrichten mit QR, Anmeldung mit App-Code und mit Wiederherstellungscode, Abbruch). Der QR-Code wurde mit einem Scanner-Programm gegengelesen.

## Nachtrag 79 – Anmeldesperre und Passwort-Regeln (31.12.2026)
- Nach 5 falschen Anmeldeversuchen (je Konto, egal von welcher Adresse) ist der Zugang 15 Minuten gesperrt, auch mit richtigem Passwort. Ab 3 verbleibenden Versuchen steht „Noch 3/2/1 Versuch(e) übrig“, beim letzten Fehlversuch der Hinweis auf die Sperre. Eine erfolgreiche Anmeldung setzt die Zählung zurück (wieder 5 Versuche). Unbekannte Konten verhalten sich gleich (kein Rückschluss, ob es ein Konto gibt). Dasselbe gilt für die Code-Eingabe der zweiten Bestätigung (App-/Wiederherstellungscode).
- Neue Passwort-Regel (Server und Browser): mindestens 12 Zeichen mit Groß- und Kleinbuchstaben, Zahl und Sonderzeichen. Bestehende Passwörter bleiben gültig, gelten aber beim nächsten Ändern die neue Regel.
- Stärkeanzeige „schwach / mittel / stark“ unter jedem Feld für ein neues Passwort (Registrierung, Aktivierung, Passwort ändern, Benutzer anlegen, Ersteinrichtung): schwach = Regel nicht erfüllt (mit Liste, was fehlt), mittel = Regel erfüllt, stark = zusätzlich mindestens 16 Zeichen.
- Lokal getestet: 16 neue Prüfungen (Regel, Zähler, Zurücksetzen, Sperre, unbekanntes Konto) und Browser (Anzeige, Meldungen).

## Nachtrag 80 – E-Mail über Brevo: Mail-Code und Registrierungs-Bestätigung (31.12.2026)
- Neue Einstellungen (nur als Umgebungsvariablen, nie im Code): `BREVO_API_KEY` (API-Schlüssel des kostenlosen Brevo-Tarifs) und `MAIL_FROM` (bei Brevo bestätigte Absenderadresse); optional `MAIL_FROM_NAME`. Fehlt eines davon, bleibt alles wie bisher (keine Mails, keine Bestätigung, kein Mail-Code).
- Mail-Code: Ist Brevo eingerichtet, bekommt jedes Konto mit E-Mail-Adresse nach dem Passwort einen 6-stelligen Code (10 Minuten gültig, nur der Hash liegt im Anmelde-Ticket, höchstens 5 Codes pro Stunde und Konto). Bei Passkey/App ist „Code per E-Mail senden“ eine Alternative. Wer die Mail nicht zustellen kann (Brevo-Fehler), wird nicht angemeldet.
- Kunden verwenden die E-Mail-Adresse ihres Kontos. Mitarbeiter und Admins haben jetzt ein Feld „E-Mail-Adresse“ (Benutzerverwaltung und Mein Profil); ohne Adresse gibt es für sie keinen Mail-Code.
- Registrierung: Bei neuen Kunden geht eine Mail mit Bestätigungslink (48 Stunden gültig, einmalig) an die angegebene Adresse; bis zur Bestätigung ist die Anmeldung gesperrt, ein erneuter Anmeldeversuch sendet den Link nochmals (höchstens alle 10 Minuten). Bestehende Kunden sind nicht betroffen; wer einen Aktivierungscode vom Admin einlöst, gilt als bestätigt. Neue Tabelle `email_confirm` (Migration 011).
- Lokal getestet: 22 Prüfungen mit einem Attrappen-Brevo (Bestätigung, Mail-Code richtig/falsch/abgelaufen/fremdes Ticket, Versandfehler, Mitarbeiter, neuer Code) und im Browser.
