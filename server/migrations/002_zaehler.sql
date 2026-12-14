-- 002: Zähler gegen Missbrauch (Login-, Aktivierungs-, Registrierungs-Versuche); gilt für beide Apps.
create table if not exists rl (
  key text not null,
  t bigint not null
);
create index if not exists rl_key on rl(key);
