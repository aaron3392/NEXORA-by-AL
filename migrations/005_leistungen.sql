-- 005: Leistungen/Verträge je Kunde (Domain, Hosting, Zertifikat, Wartung …) mit Ablaufdatum und Erinnerung.
-- Enthält bewusst KEINE Passwörter: nur Hinweise, wo die Zugangsdaten liegen (z. B. im Passwort-Manager).
create table if not exists customer_services (
  id bigserial primary key,
  customer_id text not null,
  site_id bigint references monitor_sites(id) on delete set null,
  kind text not null check (kind in ('Webseite', 'Domain', 'Hosting', 'Zertifikat', 'Wartung', 'Sonstiges')),
  name text not null,
  provider text not null default '',
  url text not null default '',
  expires_on date,
  auto_renew boolean not null default false,
  login_url text not null default '',
  login_user text not null default '',
  secret_location text not null default '',
  note text not null default '',
  reminded_level integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists customer_services_customer on customer_services(customer_id);
create index if not exists customer_services_expires on customer_services(expires_on);
