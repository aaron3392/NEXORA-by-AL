-- Kurzzeitig gemerkte, vom Server geprüfte Passwort-Hashes (nur als Hash des Hashs, 10 Minuten)
create table if not exists pw_approved (h text primary key, exp bigint not null);
