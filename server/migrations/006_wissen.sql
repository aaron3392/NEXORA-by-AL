-- 006: Wissensdatenbank (Anleitungen, Problem/Lösung, Antwort-Vorlagen).
-- customer_id leer = allgemein; mit Wert = gehört zu diesem Kunden. Für Kunden sichtbar nur, wenn visible_to_customers gesetzt ist
-- und der Artikel allgemein ist oder zu ihnen gehört; Vorlagen sind immer intern.
create table if not exists kb_articles (
  id bigserial primary key,
  title text not null,
  kind text not null default 'Anleitung' check (kind in ('Anleitung', 'Lösung', 'Vorlage')),
  category text not null default '',
  tags text not null default '',
  body text not null,
  customer_id text,
  visible_to_customers boolean not null default false check (not (visible_to_customers and kind = 'Vorlage')),
  author text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists kb_articles_customer on kb_articles(customer_id);
create index if not exists kb_articles_visible on kb_articles(visible_to_customers) where visible_to_customers;
