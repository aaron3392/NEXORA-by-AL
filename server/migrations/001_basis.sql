-- 001: Grundtabellen von NEXORA by AL (Standard-PostgreSQL, keine Erweiterungen nötig).
-- Alle Befehle sind wiederholbar ("if not exists"), damit sie auch auf einer bereits bestehenden Datenbank laufen.

-- Hauptdaten, Einstellungen und Statistik als Schlüssel/Wert (JSON) mit Versionszähler
create table if not exists kv (
  key text primary key,
  value jsonb not null,
  rev bigint not null default 1,
  updated_at timestamptz not null default now()
);

-- Anmeldungen (Admin, Mitarbeiter, Kunden); Token steht im HttpOnly-Cookie
create table if not exists sessions (
  token text primary key,
  role text not null,
  uid text not null,
  exp bigint not null
);
alter table sessions add column if not exists ph text;

-- Server-Sicherungen (Momentaufnahmen der Hauptdaten)
create table if not exists backups (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  kind text not null,
  data jsonb not null
);

-- Hochgeladene Dateien (liegen in der Datenbank, wandern also mit)
create table if not exists files (
  id text primary key,
  owner text not null,
  name text not null,
  mime text not null,
  size integer not null,
  data bytea not null,
  created_at timestamptz not null default now(),
  uploaded_by text
);
