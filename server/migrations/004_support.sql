-- 004: Support-System (Anfragen, Nachrichten, Anhänge). Nur neue Tabellen.
-- customer_id = Kunden-ID aus dem Kundenbestand; der Server setzt sie immer aus der Sitzung, nie aus Browser-Eingaben.
create table if not exists support_tickets (
  id bigserial primary key,
  customer_id text not null,
  type text not null check (type in ('Problem', 'Änderung', 'Erweiterung')),
  subject text not null,
  urgency text not null default 'normal' check (urgency in ('niedrig', 'normal', 'hoch', 'dringend')),
  status text not null default 'neu' check (status in ('neu', 'in_arbeit', 'wartet_auf_kunde', 'erledigt')),
  site_id bigint references monitor_sites(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  unread_staff boolean not null default true,
  unread_customer boolean not null default false,
  notify_pending boolean not null default true
);
create index if not exists support_tickets_customer on support_tickets(customer_id, updated_at desc);
create index if not exists support_tickets_status on support_tickets(status, updated_at desc);

create table if not exists support_messages (
  id bigserial primary key,
  ticket_id bigint not null references support_tickets(id) on delete cascade,
  author_role text not null check (author_role in ('customer', 'staff')),
  author_name text not null default '',
  body text not null,
  internal boolean not null default false check (not (internal and author_role = 'customer')),
  created_at timestamptz not null default now()
);
create index if not exists support_messages_ticket on support_messages(ticket_id, created_at);

create table if not exists support_files (
  id text primary key,
  ticket_id bigint not null references support_tickets(id) on delete cascade,
  message_id bigint not null references support_messages(id) on delete cascade,
  name text not null,
  mime text not null,
  size integer not null,
  data bytea not null,
  created_at timestamptz not null default now()
);
create index if not exists support_files_message on support_files(message_id);
