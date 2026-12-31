-- Registrierung: E-Mail-Bestätigung (ein Eintrag = Adresse noch nicht bestätigt)
create table if not exists email_confirm (
  cid text primary key,
  h text not null,
  exp bigint not null,
  last_sent bigint not null default 0
);
