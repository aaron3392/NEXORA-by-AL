-- 003: Monitoring der Kunden-Webseiten (nur neue Tabellen, bestehende bleiben unberührt).
-- customer_id verweist auf die Kunden-ID im Kundenbestand (JSON in kv); der Server prüft sie beim Anlegen.
create table if not exists monitor_sites (
  id bigserial primary key,
  customer_id text not null,
  name text not null,
  url text not null,
  domain text not null default '',
  note text not null default '',
  active boolean not null default true,
  domain_expires date,
  domain_expires_manual boolean not null default false,
  ssl_expires date,
  ssl_checked_at timestamptz,
  fail_streak integer not null default 0,
  last_ok boolean,
  last_status integer,
  last_ms integer,
  last_error text not null default '',
  last_checked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists monitor_sites_customer on monitor_sites(customer_id);

create table if not exists monitor_checks (
  id bigserial primary key,
  site_id bigint not null references monitor_sites(id) on delete cascade,
  checked_at timestamptz not null default now(),
  ok boolean not null,
  status integer,
  ms integer,
  error text not null default ''
);
create index if not exists monitor_checks_site_time on monitor_checks(site_id, checked_at desc);
create index if not exists monitor_checks_time on monitor_checks(checked_at);

-- Meldungen: Ausfall (down), Zertifikat (ssl), Domain (domain). Je Webseite und Art höchstens eine offene Meldung.
create table if not exists monitor_alerts (
  id bigserial primary key,
  site_id bigint not null references monitor_sites(id) on delete cascade,
  kind text not null check (kind in ('down', 'ssl', 'domain')),
  level integer not null default 0,
  detail text not null default '',
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  notified_at timestamptz,
  notify_error text not null default ''
);
create unique index if not exists monitor_alerts_open on monitor_alerts(site_id, kind) where closed_at is null;
create index if not exists monitor_alerts_time on monitor_alerts(opened_at desc);
