-- Sitzungen speichern nur noch einen Hash des Tokens und den Passwort-Hash verschlüsselt.
-- Bestehende Sitzungen (Klartext-Token) werden beendet; alle melden sich einmal neu an.
delete from sessions;
