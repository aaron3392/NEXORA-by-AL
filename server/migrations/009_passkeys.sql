-- Zwei-Faktor-Anmeldung: Passkeys (WebAuthn) und kurzlebige Bestätigungs-Tickets
create table if not exists passkeys (
  id text primary key,
  role text not null,
  uid text not null,
  pub text not null,
  alg integer not null,
  counter bigint not null default 0,
  name text not null default '',
  created bigint not null,
  last bigint
);
create index if not exists passkeys_user_idx on passkeys (role, uid);
create table if not exists mfa_tickets (
  id text primary key,
  kind text not null,
  role text not null,
  uid text not null,
  challenge text not null,
  data text not null default '',
  tries integer not null default 0,
  exp bigint not null
);
