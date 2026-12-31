-- Zwei-Faktor: Authenticator-App (TOTP) und Wiederherstellungscodes
create table if not exists totp (
  role text not null,
  uid text not null,
  secret text not null,
  confirmed boolean not null default false,
  last_step bigint not null default 0,
  created bigint not null,
  primary key (role, uid)
);
create table if not exists mfa_recovery (
  role text not null,
  uid text not null,
  h text not null,
  primary key (role, uid, h)
);
