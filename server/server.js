'use strict';
/* NEXORA by AL – Server. Speichert die Daten in Postgres (Tabelle kv), prüft Anmeldungen serverseitig
   und liefert je nach Rolle (Admin / Kunde / Besucher) nur die erlaubten Daten. Die Webseite selbst liegt in ./public. */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const { Pool } = require('pg');
const automation = require('./automation');
const monitoring = require('./monitoring');
const support = require('./support');
const customerinfo = require('./customerinfo');
const kb = require('./kb');
const PORT = process.env.PORT || 3000, ROOT = path.join(__dirname, 'public'), DBKEY = 'nx_db_v1', SESSION_MS = 8 * 36e5;
/* Betriebsart: "public" (Webseite + Kundenportal, ohne Admin), "admin" (nur Administration) oder "all" (alles in einer App). Beide Apps teilen sich dieselbe Datenbank. */
const MODE = ['public', 'admin'].includes(process.env.NX_MODE) ? process.env.NX_MODE : 'all', PUBLIC_URL = String(process.env.NX_PUBLIC_URL || '').replace(/\/$/, '');
const ADMIN_KV = /^(nx_accounting_v1|nexora_cal_reminders)$/, STAT_KV = /^nexora_stat_(visits|logins)$/;

let pool;
/* DATABASE_SSL: "auto" (Standard: erst ohne, dann mit TLS probieren), "require" (nur TLS), "disable" (ohne TLS); "verify" = TLS mit Zertifikatsprüfung */
const DB_SSL = String(process.env.DATABASE_SSL || 'auto').toLowerCase();
function mkPool(ssl) { return new Pool({ connectionString: process.env.DATABASE_URL, ssl: ssl ? { rejectUnauthorized: DB_SSL === 'verify' } : false, max: 5 }); }
/* Migrationen aus server/migrations/*.sql der Reihe nach ausführen (jede Datei einmal; Sperre, damit die zwei Apps nicht gleichzeitig starten) */
async function runMigrations() {
  const dir = path.join(__dirname, 'migrations');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /^\d+_.+\.sql$/.test(f)).sort() : [];
  const cl = await pool.connect();
  try {
    await cl.query('select pg_advisory_lock(7351002)');
    await cl.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())');
    const done = new Set(String(((await cl.query("select coalesce(string_agg(name, ','), '') as n from schema_migrations")).rows[0] || {}).n || '').split(',').filter(Boolean));
    for (const f of files) {
      if (done.has(f)) continue;
      await cl.query('begin');
      try { await cl.query(fs.readFileSync(path.join(dir, f), 'utf8')); await cl.query('insert into schema_migrations(name) values($1)', [f]); await cl.query('commit'); console.log('Migration angewendet:', f); }
      catch (e) { await cl.query('rollback').catch(() => { }); throw new Error('Migration ' + f + ' fehlgeschlagen: ' + e.message); }
    }
  } finally { try { await cl.query('select pg_advisory_unlock(7351002)'); } catch (e) { } cl.release(); }
}
async function initDb() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL fehlt');
  for (const ssl of (DB_SSL === 'disable' ? [false] : DB_SSL === 'auto' ? [false, true] : [true])) {
    try { pool = mkPool(ssl); await pool.query('select 1'); break; }
    catch (e) { if (ssl || DB_SSL !== 'auto') throw e; try { await pool.end(); } catch (x) { } }
  }
  await runMigrations();
}
async function kvGet(k) { const r = await pool.query('select value, rev from kv where key=$1', [k]); return r.rows[0] || null; }
async function kvPut(k, v) { const r = await pool.query('insert into kv(key,value,rev) values($1,$2,1) on conflict(key) do update set value=excluded.value, rev=kv.rev+1, updated_at=now() returning rev', [k, JSON.stringify(v)]); return Number(r.rows[0].rev); }
/* Schreibzugriffe auf die Hauptdaten nacheinander ausführen (auch zwischen öffentlicher und Admin-App): verhindert verlorene Änderungen, wenn viele gleichzeitig speichern */
let lockChain = Promise.resolve();
async function withLock(fn) { const run = lockChain.then(() => withDbLock(fn), () => withDbLock(fn)); lockChain = run.catch(() => { }); return run; }
async function withDbLock(fn) { const cl = await pool.connect(); try { await cl.query('select pg_advisory_lock(7351001)'); return await fn(); } finally { try { await cl.query('select pg_advisory_unlock(7351001)'); } catch (e) { } cl.release(); } }


/* ---------- Passwörter: der Browser sendet nur einen Hash; auf dem Server wird dieser zusätzlich mit scrypt gesichert ("s1$salt$hash") ---------- */
const isSecured = h => typeof h === 'string' && h.startsWith('s1$');
function secure(clientHash) { const salt = crypto.randomBytes(16).toString('hex'); return 's1$' + salt + '$' + crypto.scryptSync(String(clientHash), salt, 32).toString('hex'); }
function verifyPw(stored, clientHash) {
  if (!stored || !clientHash) return false;
  if (!isSecured(stored)) return safeEq(stored, clientHash);
  const [, salt, hex] = stored.split('$'); return safeEq(crypto.scryptSync(String(clientHash), salt, 32).toString('hex'), hex);
}
/* Passwort-Regeln im Server: Der Browser schickt nur einen Hash. Vor dem Festlegen eines Passworts meldet er es deshalb einmal im Klartext (nur über HTTPS, wird nie gespeichert oder protokolliert) bei /api/pwapprove an; der Server prüft die Regeln, berechnet den Hash selbst und merkt sich ihn (verschlüsselt, 10 Minuten). Neue Passwörter werden nur angenommen, wenn ihr Hash dort freigegeben wurde. */
const PW_MSG = 'Das Passwort braucht mindestens 12 Zeichen mit Groß- und Kleinbuchstaben, Zahlen und Sonderzeichen.';
const pwPolicy = pw => typeof pw === 'string' && pw.length >= 12 && pw.length <= 200 && /\p{Ll}/u.test(pw) && /\p{Lu}/u.test(pw) && /\d/.test(pw) && /[^\p{L}\d\s]/u.test(pw);
const pwKey = h => crypto.createHash('sha256').update('nx-pwok:' + h).digest('hex');
async function pwApproved(h) { if (typeof h !== 'string' || h.length < 32 || h.length > 200) return false; const r = await pool.query('select 1 as x from pw_approved where h=$1 and exp>$2', [pwKey(h), Date.now()]); return r.rows.length > 0; }
const ADMINS = 'nx_admins';
/* Mitarbeiter-Rechte: je Bereich lesbare (r) und beschreibbare (w) Datenfelder sowie Zusatzdaten (kv). Administratoren dürfen alles. */
const AREAS = {
  anfragen: { r: ['inquiries'], w: ['inquiries'] },
  kalender: { r: ['inquiries', 'projects'], w: [], kv: ['nexora_cal_reminders'] },
  projekte: { r: ['projects', 'projectArchive', 'support', 'reviews'], w: ['projects', 'projectArchive', 'support', 'reviews'] },
  verrechnung: { r: ['offers', 'invoices', 'reminders', 'subscriptions', 'projects', 'projectArchive', 'time'], w: ['offers', 'invoices', 'reminders', 'subscriptions'] },
  buchhaltung: { r: ['invoices'], w: [], kv: ['nx_accounting_v1'] },
  finanzen: { r: ['offers', 'invoices', 'reminders', 'subscriptions', 'projects', 'projectArchive', 'time'], w: [] },
  zeiterfassung: { r: ['time', 'projects', 'projectArchive'], w: ['time'] },
  kunden: { r: ['customers', 'chat'], w: ['customers', 'chat'] },
  einstellungen: { r: ['settings'], w: ['settings'] }
};
const cleanPerms = p => (isArr(p) ? p : []).filter((x, i, a) => AREAS[x] && a.indexOf(x) === i);
const isStaff = s => s && (s.role === 'admin' || s.role === 'employee');
const canArea = (s, a) => s && (s.role === 'admin' || (s.role === 'employee' && (s.perms || []).includes(a)));
async function getAdmins() { const r = await kvGet(ADMINS); return r && isArr(r.value) ? r.value : []; }
const adminName = a => String(a.user).toLowerCase();

/* ---------- Hilfsfunktionen ---------- */
const clone = o => JSON.parse(JSON.stringify(o));
const isArr = Array.isArray, isObj = o => o && typeof o === 'object' && !isArr(o);
/* Größenbegrenzung für Daten, die Anonyme oder Kunden schreiben dürfen (Texte, Felderanzahl, Tiefe) */
function clip(v, d) { d = d || 0; if (typeof v === 'string') return v.slice(0, 4000); if (typeof v === 'number') return Number.isFinite(v) ? v : 0; if (typeof v === 'boolean' || v === null) return v; if (d > 5) return null;
  if (isArr(v)) return v.slice(0, 100).map(x => clip(x, d + 1)); if (isObj(v)) { const o = {}; Object.keys(v).slice(0, 60).forEach(k => { if (k.length <= 60) o[k] = clip(v[k], d + 1); }); return o; } return null; }
/* Anfragen müssen immer die Pflichtfelder als Text tragen, sonst bricht die Anzeige im Admin (z. B. Sortierung nach Datum) */
function normInq(i) { const o = clip(i); ['first', 'last', 'email', 'phone', 'subject', 'message', 'status'].forEach(k => { if (typeof o[k] !== 'string') o[k] = k === 'status' ? 'Neu' : ''; }); if (typeof o.date !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(o.date)) o.date = new Date().toISOString().slice(0, 10); return o; }
const safeEq = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && crypto.timingSafeEqual(a, b); };
function readBody(req, max = 12e6) {
  return new Promise((ok, no) => { let n = 0; const ch = []; req.on('data', c => { n += c.length; if (n > max) { no(Object.assign(new Error('zu groß'), { code: 413 })); req.destroy(); } else ch.push(c); }); req.on('end', () => { try { ok(ch.length ? JSON.parse(Buffer.concat(ch).toString('utf8')) : {}); } catch (e) { no(Object.assign(new Error('JSON ungültig'), { code: 400 })); } }); req.on('error', no); });
}
function readRaw(req, max) {
  return new Promise((ok, no) => { let n = 0; const ch = []; req.on('data', c => { n += c.length; if (n > max) { no(Object.assign(new Error('Datei zu groß'), { code: 413 })); req.destroy(); } else ch.push(c); }); req.on('end', () => ok(Buffer.concat(ch))); req.on('error', no); });
}
/* Sicherheits-Header für alle Antworten */
const SEC = { 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://formsubmit.co; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'", 'X-Frame-Options': 'DENY', 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' };
function send(res, code, obj, extra) { const b = JSON.stringify(obj); res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SEC, extra || {})); res.end(b); }
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(s => s.trim().split('=')).filter(a => a[0]).map(a => [a[0], decodeURIComponent(a.slice(1).join('='))]));
const ipOf = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',').pop().trim();
const hits = new Map();
const DUMMY_PW = secure('x'.repeat(64));   /* gleiche Rechenzeit bei unbekannten Konten */
function limited(key, max, ms) { const n = Date.now(), a = (hits.get(key) || []).filter(t => n - t < ms); hits.set(key, a); return a.length >= max; }
function hit(key) { const t = Date.now(), a = hits.get(key) || []; a.push(t); hits.set(key, a); pool.query('insert into rl(key,t) values($1,$2)', [key, t]).catch(() => { }); }
/* Anmeldesperre: nach 5 Fehlversuchen 15 Minuten gesperrt (ab dem letzten Fehlversuch); ein Erfolg setzt die Zählung zurück */
const LOCK_MAX = 5, LOCK_MS = 9e5;
const failsOf = key => { const n = Date.now(); return (hits.get(key) || []).filter(t => n - t < LOCK_MS).length; };
const lockLeft = key => { const n = Date.now(), r = (hits.get(key) || []).filter(t => n - t < LOCK_MS); return r.length >= LOCK_MAX ? Math.max.apply(null, r) + LOCK_MS - n : 0; };
const clearHits = key => { hits.delete(key); pool.query('delete from rl where key=$1', [key]).catch(() => { }); };
const lockMsg = ms => 'Zu viele Fehlversuche. Der Zugang ist gesperrt. Bitte in ' + Math.max(1, Math.ceil(ms / 6e4)) + ' Minuten erneut versuchen.';
const leftMsg = (base, left) => left <= 0 ? 'Das war der letzte Versuch. Der Zugang ist jetzt für 15 Minuten gesperrt.' : (left <= 3 ? base + ' Noch ' + left + (left === 1 ? ' Versuch' : ' Versuche') + ' übrig.' : base);
function unhit(key) { const a = hits.get(key); if (a && a.length) { const t = a.pop(); pool.query('delete from rl where ctid in (select ctid from rl where key=$1 and t=$2 limit 1)', [key, t]).catch(() => { }); } }
/* Zähler liegen auch in der Datenbank: bleiben nach Neustart erhalten und gelten für beide Apps */
async function syncHits() {
  const n = Date.now(); await pool.query('delete from rl where t < $1', [n - 36e5]);
  const r = await pool.query("select coalesce(json_agg(json_build_array(key, t))::text, '[]') as j from rl"), m = new Map();
  JSON.parse((r.rows[0] || {}).j || '[]').forEach(([k, ts]) => { const a = m.get(k) || []; a.push(Number(ts)); m.set(k, a); });
  hits.forEach((a, k) => { const f = a.filter(t => n - t < 2e4); if (f.length) { const b = m.get(k) || []; f.forEach(t => { if (!b.includes(t)) b.push(t); }); m.set(k, b); } });
  hits.clear(); m.forEach((a, k) => hits.set(k, a));
}
setInterval(() => { const n = Date.now(); hits.forEach((a, k) => { const f = a.filter(t => n - t < 36e5); f.length ? hits.set(k, f) : hits.delete(k); }); }, 6e5).unref();

/* Sitzungen: in der Datenbank steht nur ein Hash des Tokens (aus der Tabelle allein lässt sich keine Sitzung übernehmen); der Passwort-Hash der Sitzung ist mit dem Token verschlüsselt (AES-256-GCM) */
const tokId = t => crypto.createHash('sha256').update('nx-sid:' + t).digest('hex');
const phKey = t => crypto.createHash('sha256').update('nx-ph:' + t).digest();
function encPh(t, ph) { ph = String(ph || ''); if (!ph) return ''; const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', phKey(t), iv), ct = Buffer.concat([c.update(ph, 'utf8'), c.final()]); return 'e1$' + iv.toString('hex') + '$' + c.getAuthTag().toString('hex') + '$' + ct.toString('hex'); }
function decPh(t, v) { try { const [k, iv, tag, ct] = String(v || '').split('$'); if (k !== 'e1') return ''; const d = crypto.createDecipheriv('aes-256-gcm', phKey(t), Buffer.from(iv, 'hex')); d.setAuthTag(Buffer.from(tag, 'hex')); return Buffer.concat([d.update(Buffer.from(ct, 'hex')), d.final()]).toString('utf8'); } catch (e) { return ''; } }
async function session(req) {
  const raw = cookies(req).nx_sid; if (!raw) return { role: 'none' };
  const t = tokId(raw);
  const r = await pool.query('select role, uid, exp, ph from sessions where token=$1', [t]);
  const s = r.rows[0]; if (s && ((MODE === 'public' && (s.role === 'admin' || s.role === 'employee')) || (MODE === 'admin' && s.role !== 'admin' && s.role !== 'employee'))) return { role: 'none' };
  if (!s || Number(s.exp) < Date.now()) { if (s) pool.query('delete from sessions where token=$1', [t]).catch(() => { }); return { role: 'none' }; }
  if (s.role === 'admin' || s.role === 'employee') {   /* Konto muss noch existieren und darf nicht gesperrt sein; Rechte stammen immer aus dem aktuellen Konto */
    const a = (await getAdmins()).find(x => adminName(x) === String(s.uid).toLowerCase());
    if (!a || a.status === 'gesperrt') return { role: 'none' };
    const role = a.role === 'employee' ? 'employee' : 'admin';
    return { role, uid: a.user, name: a.name || '', token: t, raw, ph: decPh(raw, s.ph), perms: role === 'employee' ? cleanPerms(a.perms) : null };
  }
  if (s.role === 'customer') {   /* Konto muss existieren und aktiv sein (Sperre/Löschung beendet die Sitzung sofort) */
    const row = await kvGet(DBKEY), c = row && (row.value.customers || []).find(x => x.id === s.uid);
    if (!c || c.status === 'gesperrt' || c.status === 'inaktiv' || c.status === 'geloescht' || c.role === 'Mitarbeiter') { pool.query('delete from sessions where token=$1', [t]).catch(() => { }); return { role: 'none' }; }
  }
  return { role: s.role, uid: s.uid, token: t, raw, ph: decPh(raw, s.ph) };
}
const cookieStr = (req, v, ms) => 'nx_sid=' + v + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + Math.floor(ms / 1000) + (/https/.test(req.headers['x-forwarded-proto'] || '') ? '; Secure' : '');

/* Startdaten ohne Kundendaten: nur Zugang (auth), Version und Einstellungen bleiben */
function stripCustomerData(db) { const o = clone(db); delete o.auth; Object.keys(o).forEach(k => { if (k === 'v' || k === 'settings') return; o[k] = isArr(o[k]) ? [] : isObj(o[k]) ? {} : o[k]; }); return o; }

/* ---------- Ansichten je Rolle ---------- */
function emptyShape(db) { const o = {}; Object.keys(db).forEach(k => { o[k] = isArr(db[k]) ? [] : isObj(db[k]) ? {} : db[k]; }); return o; }
/* Nur diese Einstellungen sind öffentlich; interne Werte (Stundensatz, Gebühren, letzte Rechnungspositionen …) nie */
const PUBLIC_SETTINGS = ['company', 'owner', 'street', 'zip', 'city', 'country', 'email', 'phone', 'vatId', 'formsubmit', 'packages', 'hosting', 'showcase', 'servicePrices'];
const CUSTOMER_SETTINGS = PUBLIC_SETTINGS.concat(['iban', 'bic', 'vatRate', 'dueDays', 'offerDays']);
const pick = (o, keys) => { const r = {}; keys.forEach(k => { if (o[k] !== undefined) r[k] = o[k]; }); return r; };
function publicView(db) {
  const v = emptyShape(db); delete v.auth;
  v.settings = pick(db.settings || {}, PUBLIC_SETTINGS); v.reviews = db.reviews || [];
  v.customers = [];   /* keine Kundenliste für Anonyme (Prüfung des Reset-Status über /api/probe) */
  v.inquiries = (db.inquiries || []).map(i => ({ id: i.id }));
  return v;
}
function customerView(db, id) {
  const v = publicView(db), mine = x => x && x.customerId === id;
  v.settings = pick(db.settings || {}, CUSTOMER_SETTINGS);
  v.customers = (db.customers || []).filter(c => c.id === id).map(c => { const x = Object.assign({}, c); delete x.resetCode; delete x.resetExp; delete x.resetFails; delete x.resetFailAt; return x; });
  ['projects', 'projectArchive', 'offers', 'invoices', 'reminders', 'support', 'subscriptions'].forEach(k => { if (isArr(db[k])) v[k] = db[k].filter(mine); });
  v.time = [];   /* interne Zeiteinträge sind nie für Kunden sichtbar */
  v.offers = (v.offers || []).filter(o => o.status !== 'Entwurf');   /* Entwürfe sieht der Kunde nie (auch nicht über die Schnittstelle) */
  v.invoices = (v.invoices || []).filter(i => !i.draft).map(i => { const o = Object.assign({}, i); delete o.bankHints; return o; });
  const vis = new Set(v.invoices.map(i => i.id)); v.reminders = (v.reminders || []).filter(r => vis.has(r.invoiceId));
  v.inquiries = (db.inquiries || []).filter(mine);   /* nur Anfragen mit dieser Kundennummer – die E-Mail-Adresse eines neuen Kontos ist nicht bestätigt */
  if (isObj(db.chat)) v.chat = db.chat[id] ? { [id]: db.chat[id] } : {};
  return v;
}
function employeeView(db, s) {
  const v = emptyShape(db), ro = new Set(['settings']), perms = s.perms || [];
  perms.forEach(p => { (AREAS[p] ? AREAS[p].r : []).forEach(k => ro.add(k)); });
  if (perms.some(p => p !== 'einstellungen')) ro.add('customers');
  ro.forEach(k => { if (db[k] !== undefined) v[k] = clone(db[k]); });
  v.customers = (v.customers || []).map(c => { const x = Object.assign({}, c); delete x.pwHash; delete x.resetCode; delete x.resetExp; delete x.resetFails; delete x.resetFailAt; return x; });
  v.auth = { user: s.uid, name: s.name || '', hash: s.ph || '', role: 'employee', perms, publicUrl: PUBLIC_URL };
  return v;
}
async function viewFor(s, db) {
  if (s.role === 'admin') { const v = clone(db); v.auth = { user: s.uid, name: s.name || '', hash: s.ph || '', role: 'admin', publicUrl: PUBLIC_URL }; return v; }
  if (s.role === 'employee') return employeeView(db, s);
  if (s.role === 'customer') { const v = customerView(db, s.uid); if (v.customers[0]) v.customers[0].pwHash = s.ph || ''; return v; }
  return publicView(db);
}
async function kvFor(s) {
  if (!isStaff(s)) return {};
  const o = {}, r = await pool.query("select key, value from kv where key like 'nx_accounting_v1' or key like 'nexora_cal_reminders' or key like 'nexora_stat_%'");
  r.rows.forEach(x => { if (s.role === 'admin' || /^nexora_stat_/.test(x.key) || (x.key === 'nx_accounting_v1' && canArea(s, 'buchhaltung')) || (x.key === 'nexora_cal_reminders' && canArea(s, 'kalender'))) o[x.key] = x.value; }); return o;
}

/* ---------- Schreiben ---------- */
function appendNew(out, key, add, max) { const have = isArr(out[key]) ? out[key] : (out[key] = []); const mx = have.reduce((m, x) => Math.max(m, Number(x && x.t) || 0), 0); const fresh = (isArr(add) ? add : []).filter(x => x && Number(x.t) > mx).slice(0, 20); if (fresh.length) { out[key] = fresh.concat(have).slice(0, max || 100); } }
function nextFreeId(list, wanted, prefix) { const ids = new Set(list.map(x => x.id)); if (wanted && !ids.has(wanted)) return wanted; let n = list.length + 1, p = prefix || 'A'; while (ids.has(p + '-' + (1000 + n))) n++; return p + '-' + (1000 + n); }
/* Felder, die ein Kunde selbst ändern darf (E-Mail, Rolle, interne Felder nur durch den Admin) */
const PROFILE_F = ['first', 'last', 'phone', 'street', 'no', 'zip', 'city', 'country'];
const LIFE_F = ['statusBefore', 'archivedBy', 'archivedAt', 'deletionRequestedAt', 'deletedAt', 'restoreUntil', 'deletionEmailStatus'];
function mergeCustomer(S, C, uid, ph, pwOk) {
  const out = clone(S), sc = (out.customers || []).find(c => c.id === uid), cc = (C.customers || []).find(c => c.id === uid);
  if (sc && cc) { const st = sc.status, oldPw = sc.pwHash;
    PROFILE_F.forEach(k => { if (typeof cc[k] === 'string') sc[k] = cc[k].slice(0, 120); });
    LIFE_F.forEach(k => { if (cc[k] === undefined) delete sc[k]; else if (typeof cc[k] === 'number' || typeof cc[k] === 'string') sc[k] = typeof cc[k] === 'string' ? cc[k].slice(0, 120) : cc[k]; });
    sc.pwHash = (cc.pwHash && cc.pwHash !== ph && typeof cc.pwOld === 'string' && pwOk && verifyPw(oldPw, cc.pwOld)) ? secure(cc.pwHash) : oldPw; if (cc.status !== 'aktiv' && cc.status !== 'loeschung_vorgemerkt') sc.status = st; if (st === 'gesperrt' || st === 'inaktiv') sc.status = st; }
  const mine = x => x && x.customerId === uid;
  if (isArr(C.support)) { const have = out.support = out.support || []; const known = new Set(have.map(x => x.id)); let n = 0;
    C.support.filter(x => x && mine(x) && typeof x.id === 'string' && !known.has(x.id) && n < 10).forEach(x => { n++; have.push({ id: x.id.slice(0, 40), customerId: uid, project: String(x.project || '').slice(0, 60), type: x.type === 'Wartung' ? 'Wartung' : 'Support', subject: String(x.subject || '').slice(0, 200), message: String(x.message || '').slice(0, 4000), status: 'Offen', date: String(x.date || '').slice(0, 10) }); }); }
  if (isArr(C.inquiries)) { const list = out.inquiries = out.inquiries || []; const own = new Set(list.filter(mine).map(x => x.id)); let n = 0;
    C.inquiries.filter(x => x && mine(x) && x.id && !own.has(x.id) && n < 10).forEach(i => { n++; const id = list.some(x => x.id === i.id) ? nextFreeId(list, '', 'A') : String(i.id).slice(0, 40); list.push(Object.assign(normInq(i), { id, customerId: uid })); }); }
  /* Entscheidung des Kunden zu Angeboten/Kostenvoranschlägen (annehmen oder mit Begründung ablehnen) und Zahlungsmeldung zu Rechnungen */
  if (isArr(C.offers)) C.offers.filter(mine).forEach(co => {
    const so = (out.offers || []).find(x => x.id === co.id && mine(x)); if (!so || so.status !== 'Versendet' || !isObj(co.decision)) return;
    const st = co.decision.st === 'Angenommen' || co.decision.st === 'Abgelehnt' ? co.decision.st : null; if (!st) return;
    const reason = String(co.decision.reason || '').trim().slice(0, 1000); if (st === 'Abgelehnt' && reason.length < 3) return;
    so.status = st; so.decision = { st, at: Date.now(), reason: st === 'Abgelehnt' ? reason : '' }; delete so.decisionSeen; delete so.started;
  });
  if (isArr(C.invoices)) C.invoices.filter(mine).forEach(ci => {
    const si = (out.invoices || []).find(x => x.id === ci.id && mine(x)); if (!si || si.draft || !isObj(ci.claim)) return;
    if (si.claim && si.claim.at && si.claim.at !== si.claimDone) return;
    si.claim = { at: Date.now() }; delete si.claimResult;
  });
  /* Einwand des Kunden gegen eine Rechnung (Grund ist Pflicht) */
  if (isArr(C.invoices)) C.invoices.filter(mine).forEach(ci => {
    const si = (out.invoices || []).find(x => x.id === ci.id && mine(x)); if (!si || si.draft || !isObj(ci.objection)) return;
    if (si.objection && si.objection.at && si.objection.at !== si.objectionDone) return;
    const reason = String(ci.objection.reason || '').trim().slice(0, 1000); if (reason.length < 3) return;
    si.objection = { at: Date.now(), reason };
  });
  const myProjects = new Set((out.projects || []).concat(out.projectArchive || []).filter(mine).map(p => p.id));
  if (isArr(C.reviews)) { const others = (out.reviews || []).filter(r => !myProjects.has(r.projectId)); out.reviews = others.concat(C.reviews.filter(r => r && myProjects.has(r.projectId)).slice(0, 50).map(r => clip(r))); }
  if (isObj(C.chat) && isArr(C.chat[uid])) {
    out.chat = out.chat || {}; const have = out.chat[uid] = isArr(out.chat[uid]) ? out.chat[uid] : [], inc = C.chat[uid], now = Date.now();
    have.forEach(m => { if (m && m.from === 'team' && !m.r && inc.some(x => x && x.from === 'team' && x.t === m.t && x.r === true)) m.r = true; });   /* nur "gelesen" darf der Kunde setzen */
    const mx = have.filter(m => m && m.from === 'me').reduce((a, m) => Math.max(a, Number(m.t) || 0), 0);
    inc.filter(x => x && x.from === 'me' && Number(x.t) > mx && typeof x.text === 'string' && x.text.trim()).slice(0, 20).forEach(x => have.push({ from: 'me', text: x.text.slice(0, 2000), t: Math.min(Number(x.t), now + 6e4), r: true }));
    if (have.length > 500) have.splice(0, have.length - 500);
  }
  appendNew(out, 'activity', clip(C.activity), 60); appendNew(out, 'mails', clip(C.mails), 100);
  return out;
}
function mergePublic(S, C, ip, okPw) {
  const out = clone(S);
  (C.customers || []).forEach(c => {
    if (!c || !c.id || !c.email) return;
    if (c.pwHash && !(okPw && okPw.has(c.pwHash))) return;   /* nur Passwörter, die der Server geprüft hat */
    {   /* Die öffentliche Ansicht kennt keine Kunden: eine vom Browser vergebene Kundennummer kann daher schon belegt sein – dann vergibt der Server eine freie. */
      if ((out.customers || []).some(x => String(x.email).toLowerCase() === String(c.email).toLowerCase())) return; if (limited('reg:' + ip, 5, 36e5)) return; hit('reg:' + ip); const nc = {}; ['id', 'first', 'last', 'email', 'phone', 'street', 'no', 'zip', 'city', 'country', 'created'].forEach(k => { nc[k] = typeof c[k] === 'string' ? c[k].slice(0, 120) : ''; }); if (!nc.id || (out.customers || []).some(x => x.id === nc.id)) nc.id = nextFreeId(out.customers || [], '', 'K'); out.customers.push(Object.assign(nc, { role: 'Kunde', status: 'aktiv', resetPending: false }, typeof c.pwHash === 'string' && c.pwHash ? { pwHash: secure(c.pwHash) } : {})); if (mailOn() && okMail(nc.email)) REGQ.push({ id: nc.id, email: nc.email, first: nc.first }); }
  });
  const known = new Set((out.inquiries || []).map(i => i.id));
  (C.inquiries || []).filter(i => i && i.subject && !known.has(i.id) && i.first && i.email).slice(0, 3).forEach(i => { if (limited('inq:' + ip, 20, 36e5)) return; hit('inq:' + ip); out.inquiries.push(Object.assign(normInq(i), { customerId: i.customerId && (out.customers || []).some(c => c.id === i.customerId) ? '' : (i.customerId || '') })); });
  appendNew(out, 'activity', clip(C.activity), 60);
  return out;
}
/* Neue Datensätze (Kunden, Anfragen, Support, Rechnungen …) tragen die Revision, in der sie entstanden sind (_r). So kann ein veralteter Admin-Stand sie nicht versehentlich löschen. */
const STAMPED = ['customers', 'inquiries', 'support', 'invoices', 'reminders', 'reviews'];
function stampNew(S, out, nr) { STAMPED.forEach(k => { const ids = new Set((S[k] || []).map(x => x.id)); (out[k] || []).forEach(x => { if (x && !ids.has(x.id) && !x._r) x._r = nr; }); }); return out; }
function mergeAdmin(S, C, base) {
  const out = clone(C);
  /* Datensätze, die nach dem Laden dieses Admin-Stands entstanden sind (Registrierungen, Anfragen, Automatik …), bleiben erhalten */
  STAMPED.forEach(k => { const have = new Set((out[k] || []).map(x => x.id)); (S[k] || []).filter(x => Number(x._r) > Number(base) && !have.has(x.id)).forEach(x => { (out[k] = out[k] || []).push(x); }); });
  /* Entscheidungen und Zahlungsmeldungen der Kunden gehen nicht durch einen älteren Admin-Stand verloren */
  (S.offers || []).forEach(so => { if (!so.decision) return; const co = (out.offers || []).find(x => x.id === so.id); if (co && (!co.decision || Number(co.decision.at) < Number(so.decision.at))) { co.decision = so.decision; co.status = so.decision.st; delete co.decisionSeen; delete co.started; } });
  (S.invoices || []).forEach(si => { if (!si.claim) return; const ci = (out.invoices || []).find(x => x.id === si.id); if (ci && si.claim.at !== ci.claimDone && (!ci.claim || Number(ci.claim.at) < Number(si.claim.at))) { ci.claim = si.claim; delete ci.claimResult; } });
  (S.invoices || []).forEach(si => { if (!si.objection) return; const ci = (out.invoices || []).find(x => x.id === si.id); if (ci && si.objection.at !== ci.objectionDone && (!ci.objection || Number(ci.objection.at) < Number(si.objection.at))) ci.objection = si.objection; });
  /* Kundenpasswörter und letzte Aktivität stammen vom Server */
  (out.customers || []).forEach(c => { const sc = (S.customers || []).find(x => x.id === c.id); if (sc) { if (sc.pwHash && isSecured(c.pwHash || sc.pwHash)) c.pwHash = sc.pwHash; if ((sc.lastActivity || 0) > (c.lastActivity || 0)) c.lastActivity = sc.lastActivity; } });
  (S.subscriptions || []).forEach(ss => { const cs = (out.subscriptions || []).find(x => x.id === ss.id); if (cs && (ss.generatedPeriods || []).length > (cs.generatedPeriods || []).length) Object.assign(cs, { nextDate: ss.nextDate, generatedPeriods: ss.generatedPeriods, lastInvoiceId: ss.lastInvoiceId }); });
  if (isObj(S.chat) && isObj(out.chat)) Object.keys(S.chat).forEach(id => { const a = out.chat[id] || [], seen = new Set(a.map(m => m.t + '|' + m.text)); const extra = (S.chat[id] || []).filter(m => !seen.has(m.t + '|' + m.text) && Number(m.t) > Date.now() - 36e5 * 24); if (extra.length) out.chat[id] = a.concat(extra).sort((x, y) => x.t - y.t); });
  return out;
}

async function startSession(req, res, sess, ph, db) {
  const tok = crypto.randomBytes(32).toString('hex'); await pool.query('delete from sessions where exp < $1', [Date.now()]);
  await pool.query('insert into sessions(token, role, uid, exp, ph) values($1,$2,$3,$4,$5)', [tokId(tok), sess.role, sess.uid, Date.now() + SESSION_MS, encPh(tok, ph)]);
  const row = await kvGet(DBKEY), v = await viewFor(Object.assign({ ph }, sess), db);
  return send(res, 200, { ok: true, role: sess.role, rev: Number(row.rev), db: v, kv: await kvFor(sess) }, { 'Set-Cookie': cookieStr(req, tok, SESSION_MS) });
}


/* ---------- Zwei-Faktor: Passkeys (WebAuthn, mit Node-Bordmitteln, ohne Zusatzpakete) ---------- */
const mfaRole = role => role === 'customer' ? 'customer' : 'staff';
const mfaUid = (role, uid) => role === 'customer' ? String(uid) : String(uid).toLowerCase();
const mfaId = raw => crypto.createHash('sha256').update('nx-mfa:' + raw).digest('hex');
const rpOf = req => { const host = String(req.headers.host || '').toLowerCase(); if (!/^[a-z0-9.\-]+(:\d{1,5})?$/.test(host)) return null; const https = /https/.test(req.headers['x-forwarded-proto'] || ''); return { id: host.replace(/:\d+$/, ''), origin: (https ? 'https' : 'http') + '://' + host }; };
async function mfaNew(kind, role, uid, data) {
  const raw = crypto.randomBytes(32).toString('base64url'), ch = crypto.randomBytes(32).toString('base64url');
  await pool.query('delete from mfa_tickets where exp < $1', [Date.now()]);
  await pool.query('insert into mfa_tickets(id, kind, role, uid, challenge, data, exp) values($1,$2,$3,$4,$5,$6,$7)', [mfaId(raw), kind, mfaRole(role), mfaUid(role, uid), ch, data || '', Date.now() + 3e5]);
  return { raw, ch };
}
async function mfaGet(kind, raw) {   /* Ticket holen; jeder Abruf zählt als Versuch (höchstens 5) */
  if (typeof raw !== 'string' || raw.length < 20 || raw.length > 100) return null;
  const r = await pool.query('update mfa_tickets set tries = tries + 1 where id=$1 and kind=$2 and exp>$3 and tries<5 returning id, role, uid, challenge, data', [mfaId(raw), kind, Date.now()]);
  return r.rows[0] || null;
}
const mfaDrop = raw => pool.query('delete from mfa_tickets where id=$1', [mfaId(raw)]).catch(() => { });
function webauthnClientOk(b64, type, challenge, rp) {
  try { const cd = JSON.parse(Buffer.from(String(b64 || ''), 'base64url').toString('utf8')); return !!cd && cd.type === type && typeof cd.challenge === 'string' && safeEq(cd.challenge, challenge) && cd.origin === rp.origin && cd.crossOrigin !== true; } catch (e) { return false; }
}
function webauthnAuth(buf, rp) {   /* authenticatorData prüfen: richtige Domain, Anwesenheit (UP) und Verifizierung (UV) */
  if (!Buffer.isBuffer(buf) || buf.length < 37) return null;
  if (!crypto.timingSafeEqual(buf.subarray(0, 32), crypto.createHash('sha256').update(rp.id).digest())) return null;
  const flags = buf[32]; if (!(flags & 1) || !(flags & 4)) return null;
  return { flags, counter: buf.readUInt32BE(33) };
}
async function passkeyList(role, uid) { const r = await pool.query('select id from passkeys where role=$1 and uid=$2', [mfaRole(role), mfaUid(role, uid)]); return r.rows.map(x => x.id); }
/* Authenticator-App (TOTP nach RFC 6238: SHA-1, 6 Stellen, 30 Sekunden) und Wiederherstellungscodes */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32 = buf => { let bits = 0, v = 0, o = ''; for (const x of buf) { v = (v << 8) | x; bits += 8; while (bits >= 5) { o += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) o += B32[(v << (5 - bits)) & 31]; return o; };
const unb32 = t => { let bits = 0, v = 0; const o = []; for (const ch of String(t).toUpperCase()) { const i = B32.indexOf(ch); if (i < 0) continue; v = (v << 5) | i; bits += 5; if (bits >= 8) { o.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(o); };
const totpKey = () => crypto.createHash('sha256').update('nx-totp:' + (process.env.NX_MFA_KEY || '')).digest();
function totpSeal(secret) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', totpKey(), iv), ct = Buffer.concat([c.update(secret), c.final()]); return 't1$' + iv.toString('hex') + '$' + c.getAuthTag().toString('hex') + '$' + ct.toString('hex'); }
function totpOpen(v) { try { const [k, iv, tag, ct] = String(v).split('$'); if (k !== 't1') return null; const d = crypto.createDecipheriv('aes-256-gcm', totpKey(), Buffer.from(iv, 'hex')); d.setAuthTag(Buffer.from(tag, 'hex')); return Buffer.concat([d.update(Buffer.from(ct, 'hex')), d.final()]); } catch (e) { return null; } }
function totpAt(secret, step) { const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step)); const h = crypto.createHmac('sha1', secret).update(m).digest(), o = h[19] & 15, n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]; return String(n % 1e6).padStart(6, '0'); }
function totpStep(secret, last, code) { const now = Math.floor(Date.now() / 3e4); for (const st of [now, now - 1, now + 1]) if (st > Number(last) && safeEq(totpAt(secret, st), code)) return st; return 0; }
const rcHash = (role, uid, code) => crypto.createHash('sha256').update('nx-rc:' + mfaRole(role) + ':' + mfaUid(role, uid) + ':' + String(code).toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');
async function totpRow(role, uid) { return (await pool.query('select secret, confirmed, last_step from totp where role=$1 and uid=$2', [mfaRole(role), mfaUid(role, uid)])).rows[0] || null; }
async function totpActive(role, uid) { const r = await totpRow(role, uid); return !!(r && r.confirmed); }
async function mfaCodeOk(role, uid, code) {   /* 6-stelliger App-Code oder Wiederherstellungscode (gilt einmal) */
  const c = String(code || '').trim(); if (c.length > 40) return false;
  if (/^\d{3}\s?\d{3}$/.test(c)) { const r = await totpRow(role, uid); if (!r || !r.confirmed) return false; const sec = totpOpen(r.secret); if (!sec) return false; const st = totpStep(sec, r.last_step, c.replace(/\s/g, '')); if (!st) return false; const u = await pool.query('update totp set last_step=$1 where role=$2 and uid=$3 and last_step<$1 returning role', [st, mfaRole(role), mfaUid(role, uid)]); return u.rows.length > 0; }
  if (!/^[A-Za-z0-9]{5}-?[A-Za-z0-9]{5}$/.test(c)) return false;
  if (!(await totpActive(role, uid))) return false;
  const d = await pool.query('delete from mfa_recovery where role=$1 and uid=$2 and h=$3 returning h', [mfaRole(role), mfaUid(role, uid), rcHash(role, uid, c)]); return d.rows.length > 0;
}
async function recoveryNew(role, uid) {
  const RC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', out = [];
  await pool.query('delete from mfa_recovery where role=$1 and uid=$2', [mfaRole(role), mfaUid(role, uid)]);
  for (let i = 0; i < 10; i++) { let c = ''; for (const b of crypto.randomBytes(10)) c += RC[b % RC.length]; out.push(c.slice(0, 5) + '-' + c.slice(5)); await pool.query('insert into mfa_recovery(role, uid, h) values($1,$2,$3)', [mfaRole(role), mfaUid(role, uid), rcHash(role, uid, c)]); }
  return out;
}
/* Nach richtigem Passwort: hat das Konto einen Passkey, kommt statt der Sitzung zuerst die Passkey-Abfrage */
/* ---------- E-Mail (Brevo, kostenloser Tarif): Einstellungen nur über Umgebungsvariablen ---------- */
const mailOn = () => !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM);
const sha = x => crypto.createHash('sha256').update(x).digest('hex');
const okMail = e => typeof e === 'string' && e.length <= 120 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(e);
const maskMail = e => { const [u, d] = String(e).split('@'); return (u.slice(0, 1) + '***@' + d); };
async function sendMail(to, subject, lines) {   /* true = von Brevo angenommen */
  if (!mailOn() || !okMail(to)) return false;
  const html = '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#222">' + lines.map(l => '<p>' + String(l).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/(https?:\/\/[^\s]+)/g, '<a href="$1">$1</a>') + '</p>').join('') + '</div>';
  try {
    const r = await fetch(process.env.BREVO_URL || 'https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ sender: { email: process.env.MAIL_FROM, name: process.env.MAIL_FROM_NAME || 'NEXORA by AL' }, to: [{ email: to }], subject, htmlContent: html, textContent: lines.join('\n\n') }), signal: AbortSignal.timeout(10000) });
    if (!r.ok) console.log('Mailversand abgelehnt:', r.status);
    return r.ok;
  } catch (e) { console.log('Mailversand fehlgeschlagen:', String(e && e.message || e).slice(0, 80)); return false; }
}
async function mailAddr(role, uid, db) {   /* Adresse für den Mail-Code: Kunde = Kunden-E-Mail, Mitarbeiter/Admin = eigene Adresse am Konto */
  if (role === 'customer') { const c = (db && db.customers || []).find(x => x.id === uid); return c && okMail(c.email) ? c.email : ''; }
  const a = (await getAdmins()).find(x => adminName(x) === String(uid).toLowerCase()); return a && okMail(a.email) ? a.email : '';
}
async function mfaMailSend(raw, role, uid, to) {   /* sendet einen 6-stelligen Code (10 Minuten gültig) und merkt sich nur den Hash im Ticket */
  const k = 'mailcode:' + role + ':' + uid; if (limited(k, 5, 36e5)) return 'limit'; hit(k);
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0'), id = mfaId(raw);
  const r = await pool.query('select data from mfa_tickets where id=$1', [id]); if (!r.rows[0]) return 'fail';
  let d; try { d = JSON.parse(r.rows[0].data); } catch (e) { return 'fail'; }
  d.mc = { h: sha('nx-mc:' + raw + ':' + code), exp: Date.now() + 6e5 };
  await pool.query('update mfa_tickets set data=$1 where id=$2', [JSON.stringify(d), id]);
  return (await sendMail(to, 'Dein Anmeldecode: ' + code, ['Dein Code für die Anmeldung bei NEXORA by AL lautet:', code, 'Er gilt 10 Minuten. Wenn du dich nicht anmelden wolltest, ändere bitte dein Passwort und melde dich bei uns.'])) ? 'ok' : 'fail';
}
async function confirmSend(cid, email, first, force) {   /* Bestätigungslink für die Registrierung */
  const r = await pool.query('select last_sent from email_confirm where cid=$1', [cid]); if (!r.rows[0]) return false;
  if (!force && Date.now() - Number(r.rows[0].last_sent) < 6e5) return false;
  const tok = crypto.randomBytes(24).toString('base64url');
  await pool.query('update email_confirm set h=$1, exp=$2, last_sent=$3 where cid=$4', [sha('nx-cf:' + tok), Date.now() + 48 * 36e5, Date.now(), cid]);
  return sendMail(email, 'Bitte bestätige deine E-Mail-Adresse', ['Hallo ' + (first || '') + ',', 'vielen Dank für deine Registrierung bei NEXORA by AL. Bitte bestätige deine E-Mail-Adresse mit diesem Link (48 Stunden gültig):', (PUBLIC_URL || '') + '/api/confirm?t=' + tok, 'Wenn du dich nicht registriert hast, kannst du diese Nachricht ignorieren.']);
}
let REGQ = [];
async function regFlush() { const q = REGQ; REGQ = []; for (const c of q) { await pool.query('insert into email_confirm(cid,h,exp,last_sent) values($1,$2,$3,0) on conflict (cid) do nothing', [c.id, '', 0]); await confirmSend(c.id, c.email, c.first, true); } }
async function mfaGate(req, res, sess, ph, db) {
  const ids = await passkeyList(sess.role, sess.uid), app = await totpActive(sess.role, sess.uid), mail = mailOn() ? await mailAddr(sess.role, sess.uid, db) : '';
  if (!ids.length && !app && !mail) return startSession(req, res, sess, ph, db);
  const t = await mfaNew('login', sess.role, sess.uid, '');
  await pool.query('update mfa_tickets set data=$1 where id=$2', [JSON.stringify({ sess, ph: encPh(t.raw, ph) }), mfaId(t.raw)]);
  const rp = rpOf(req); if (!rp) return send(res, 400, { error: 'Anfrage nicht möglich.' });
  if (mail && !ids.length && !app) { const m = await mfaMailSend(t.raw, sess.role, sess.uid, mail); if (m !== 'ok') { await mfaDrop(t.raw); return send(res, m === 'limit' ? 429 : 503, { ok: false, error: m === 'limit' ? 'Zu viele Codes angefordert. Bitte später erneut versuchen.' : 'Der Code konnte nicht per E-Mail gesendet werden. Bitte später erneut versuchen.' }); } }
  return send(res, 200, { ok: false, mfa: true, mailTo: mail ? maskMail(mail) : '', methods: (ids.length ? ['passkey'] : []).concat(app ? ['totp'] : []).concat(mail ? ['mail'] : []), ticket: t.raw, options: { challenge: t.ch, rpId: rp.id, allowCredentials: ids.map(id => ({ type: 'public-key', id })), userVerification: 'required', timeout: 120000 } });
}
async function storedPw(s) {
  if (s.role === 'customer') { const row = await kvGet(DBKEY), c = row && (row.value.customers || []).find(x => x.id === s.uid); return c ? c.pwHash : ''; }
  const a = (await getAdmins()).find(x => adminName(x) === String(s.uid).toLowerCase()); return a ? a.pw : '';
}


/* ---------- Sicherungen (täglich automatisch, außerdem manuell) ---------- */
const BACKUP_KEYS = ['nx_accounting_v1', 'nexora_cal_reminders'], KEEP = { auto: 30, manual: 20, 'vor-wiederherstellung': 5 };
async function makeBackup(kind) {
  const row = await kvGet(DBKEY); if (!row) return null;
  const data = { db: row.value, kv: {} };
  for (const k of BACKUP_KEYS) { const r = await kvGet(k); if (r) data.kv[k] = r.value; }
  const r = await pool.query('insert into backups(kind, data) values($1,$2) returning id, created_at', [kind, JSON.stringify(data)]);
  await pool.query('delete from backups where kind=$1 and id not in (select id from backups where kind=$1 order by id desc limit $2)', [kind, KEEP[kind] || 20]);
  return { id: Number(r.rows[0].id), created_at: r.rows[0].created_at };
}
async function autoBackupIfDue() {
  const r = await pool.query("select created_at from backups where kind=$1 order by id desc limit 1", ['auto']);
  const last = r.rows[0] ? new Date(r.rows[0].created_at).getTime() : 0;
  if (Date.now() - last > 23 * 36e5) return makeBackup('auto');
  return null;
}
async function restoreBackup(id) {
  const r = await pool.query('select data from backups where id=$1', [id]); if (!r.rows[0]) return false;
  const d = r.rows[0].data; if (!d || !isObj(d.db)) return false;
  await makeBackup('vor-wiederherstellung');
  delete d.db.auth; await kvPut(DBKEY, d.db);
  for (const k of BACKUP_KEYS) if (d.kv && d.kv[k] !== undefined) await kvPut(k, d.kv[k]);
  return true;
}

/* ---------- Automatik (Monatsrechnungen als Entwurf, optional Erinnerungen/Mahnungen) ---------- */
let autoBusy = false, lastHk = 0;
async function runAutomation() {
  if (autoBusy || !pool) return; autoBusy = true;
  try { await withLock(async () => { const row = await kvGet(DBKEY); if (!row) return; const db = clone(row.value); const r = automation.run(db); if (r.changed) { stampNew(row.value, db, Number(row.rev) + 1); await kvPut(DBKEY, db); console.log('Automatik:', r.made.join(', ') || 'Verträge aktualisiert'); } }); }
  catch (e) { console.error('Automatik-Fehler:', e.message); } finally { autoBusy = false; }
}
function lazyHousekeeping() { if (Date.now() - lastHk > 10 * 60 * 1000) { lastHk = Date.now(); housekeeping(); } }
async function acquireLock(name, ms) {
  try { const r = await pool.query("insert into kv(key,value,rev) values($1,$2,1) on conflict(key) do update set value=excluded.value, rev=kv.rev+1, updated_at=now() where (kv.value->>'until')::bigint < $3 returning rev", ['lock_' + name, JSON.stringify({ until: Date.now() + ms }), Date.now()]); return r.rows.length > 0; } catch (e) { return false; }
}
async function housekeeping() { if (!(await acquireLock('housekeeping', 5 * 60 * 1000))) return; try { await autoBackupIfDue(); await runAutomation(); } catch (e) { console.error('Wartung:', e.message); } try { await pool.query("update kv set value=$2 where key=$1", ['lock_housekeeping', JSON.stringify({ until: 0 })]); } catch (e) {} }

/* ---------- Dateien (in der Datenbank, höchstens 10 MB je Datei, 400 MB gesamt) ---------- */
const FILE_MAX = 10 * 1024 * 1024, FILE_TOTAL = 400 * 1024 * 1024;
const FILE_MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', txt: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', zip: 'application/zip', odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet' };
const fileExt = n => (String(n).split('.').pop() || '').toLowerCase();
const FILE_AREA = { inquiry: 'anfragen', project: 'projekte', invoice: 'verrechnung', offer: 'verrechnung', customer: 'kunden' };
const staffFileOk = (s, owner) => { const m = String(owner).match(/^(\w+):/); return !!(m && FILE_AREA[m[1]] && canArea(s, FILE_AREA[m[1]])); };   /* Dateien gehören zu ihrem Bereich: Anfragen, Projekte, ... */
function ownerOk(db, owner, cid) { /* darf der Kunde cid Dateien dieser Zuordnung sehen? */
  const m = String(owner).match(/^(customer|project|invoice|offer):(.+)$/); if (!m) return false;   /* Anfrage-Dateien (inquiry:) sind intern und für Kunden nie sichtbar */
  if (m[1] === 'customer') return m[2] === cid;
  const list = m[1] === 'project' ? [].concat(db.projects || [], db.projectArchive || []) : m[1] === 'invoice' ? (db.invoices || []).filter(i => !i.draft) : (db.offers || []).filter(o => o.status !== 'Entwurf');
  const it = list.find(x => x.id === m[2]); return !!(it && it.customerId === cid);
}

/* ---------- API ---------- */
async function api(req, res, url) {
  const p = url.pathname;
  if (req.method === 'GET' && p === '/api/health') return send(res, 200, { ok: true });
  if (!pool) return send(res, 503, { error: 'Datenbank startet noch' });
  if (MODE === 'public' && /^\/api\/(admins|backups|automation|setup|monitor|service)(\/|$)/.test(p)) return send(res, 404, { error: 'Unbekannt' });
  if (MODE === 'public' && /^\/api\/kv\/nx_accounting_v1|^\/api\/kv\/nexora_cal_reminders/.test(p)) return send(res, 404, { error: 'Unbekannt' });
  /* Schreibende Anfragen von anderen Webseiten (auch Schwesterseiten unter derselben Hauptdomain) werden abgelehnt; Browser melden das in Sec-Fetch-Site */
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') { const sf = String(req.headers['sec-fetch-site'] || ''); if (sf === 'cross-site' || sf === 'same-site') return send(res, 403, { error: 'Anfrage von fremder Seite nicht erlaubt.' }); }
  const ip = ipOf(req), s = await session(req);
  if (p === '/api/service' || p.startsWith('/api/service/')) { try { return await customerinfo.handle(req, res, url, s); } catch (e) { console.error('Kundenübersicht:', e.message); return send(res, e.code === 413 || e.code === 400 ? e.code : 500, { error: 'Fehler' }); } }
  if (p.startsWith('/api/kb/')) { try { return await kb.handle(req, res, url, s); } catch (e) { console.error('Wissen:', e.message); return send(res, e.code === 413 || e.code === 400 ? e.code : 500, { error: 'Fehler' }); } }
  if (p.startsWith('/api/support/')) { try { return await support.handle(req, res, url, s); } catch (e) { console.error('Support:', e.message); return send(res, e.code === 413 || e.code === 400 ? e.code : 500, { error: e.code === 413 ? 'Datei oder Eingabe zu groß' : 'Fehler' }); } }
  if (p.startsWith('/api/monitor/')) { try { return await monitoring.handle(req, res, url, s); } catch (e) { console.error('Monitoring:', e.message); return send(res, e.code === 413 || e.code === 400 ? e.code : 500, { error: 'Fehler' }); } }
  if (req.method === 'GET' && p === '/api/db') {
    const needsSetup = (await getAdmins()).length === 0, row = await kvGet(DBKEY); if (row) lazyHousekeeping(); if (!row) return send(res, 200, { api: 'nexora', role: s.role, empty: true, rev: 0, needsSetup });
    return send(res, 200, { api: 'nexora', role: s.role, rev: Number(row.rev), needsSetup, db: await viewFor(s, row.value), kv: await kvFor(s) });
  }
  if (req.method === 'GET' && p === '/api/rev') { const row = await kvGet(DBKEY); return send(res, 200, { rev: row ? Number(row.rev) : 0, role: s.role }); }
  if (req.method === 'PUT' && p === '/api/db') { const b = await readBody(req, s.role === 'admin' || s.role === 'employee' ? 12e6 : s.role === 'customer' ? 3e6 : 1e6); return await withLock(async () => {
    const C = b.db; if (!isObj(C)) return send(res, 400, { error: 'Daten fehlen' });
    const row = await kvGet(DBKEY);
    if (!row) { if (!isArr(C.customers)) return send(res, 400, { error: 'Ungültige Startdaten' }); return send(res, 200, { ok: true, rev: await kvPut(DBKEY, stripCustomerData(C)) }); }
    if (MODE === 'admin' && !isStaff(s)) return send(res, 403, { error: 'Nur Administratoren.' });
    const S = row.value; let out;
    if (s.role === 'admin') {
      if (!isArr(C.customers) || !isArr(C.invoices)) return send(res, 400, { error: 'Ungültige Daten' });
      out = Number(b.base) === Number(row.rev) ? C : mergeAdmin(S, C, Number(b.base) || 0); delete out.auth;
      (out.customers || []).forEach(c => { if (c.pwHash && !isSecured(c.pwHash)) c.pwHash = secure(c.pwHash); });
    }
    else if (s.role === 'employee') {
      if (!isArr(C.customers) || !isArr(C.invoices)) return send(res, 400, { error: 'Ungültige Daten' });
      const wk = new Set(); (s.perms || []).forEach(p => (AREAS[p] ? AREAS[p].w : []).forEach(k => wk.add(k)));
      const cand = clone(S); wk.forEach(k => { if (C[k] !== undefined) cand[k] = C[k]; });
      if (canArea(s, 'buchhaltung') && !wk.has('invoices')) (cand.invoices || []).forEach(i => { const ci = C.invoices.find(x => x.id === i.id); if (ci && isArr(ci.payments)) i.payments = ci.payments; });
      appendNew(cand, 'activity', C.activity, 60); appendNew(cand, 'mails', C.mails, 100);
      (cand.customers || []).forEach(c => { const sc = (S.customers || []).find(x => x.id === c.id); if (sc) { if (sc.pwHash) c.pwHash = sc.pwHash; if (!wk.has('customers')) Object.assign(c, sc); } else if (c.pwHash && !isSecured(c.pwHash)) c.pwHash = secure(c.pwHash); });
      out = Number(b.base) === Number(row.rev) ? cand : mergeAdmin(S, cand, Number(b.base) || 0); delete out.auth;
    }
    else if (s.role === 'customer') { out = stampNew(S, mergeCustomer(S, C, s.uid, s.ph, await pwApproved(((isArr(C.customers) ? C.customers : []).find(c => c && c.id === s.uid) || {}).pwHash)), Number(row.rev) + 1); const me = (out.customers || []).find(c => c.id === s.uid), cc = (C.customers || []).find(c => c.id === s.uid); const was = (S.customers || []).find(c => c.id === s.uid); if (me && was && me.pwHash !== was.pwHash) { await pool.query('update sessions set ph=$1 where token=$2', [encPh(s.raw, cc.pwHash), s.token]); await pool.query('delete from sessions where role=$1 and uid=$2 and token<>$3', ['customer', s.uid, s.token]); } }
    else { const okPw = new Set(); for (const c of (isArr(C.customers) ? C.customers : []).slice(0, 5)) if (c && typeof c.pwHash === 'string' && await pwApproved(c.pwHash)) okPw.add(c.pwHash); REGQ = []; out = stampNew(S, mergePublic(S, C, ip, okPw), Number(row.rev) + 1); }
    const rev = await kvPut(DBKEY, out); if (REGQ.length) await regFlush().catch(() => { });
    return send(res, 200, { ok: true, rev });
  }); }
  let m = p.match(/^\/api\/kv\/([A-Za-z0-9_]+)$/);
  if (m && req.method === 'PUT') {
    const k = m[1], b = await readBody(req, ADMIN_KV.test(m[1]) ? 12e6 : 2e4);
    if (ADMIN_KV.test(k)) { if (!(s.role === 'admin' || (k === 'nx_accounting_v1' && canArea(s, 'buchhaltung')) || (k === 'nexora_cal_reminders' && canArea(s, 'kalender')))) return send(res, 403, { error: 'Nicht erlaubt' }); return send(res, 200, { ok: true, rev: await kvPut(k, b.value) }); }
    if (STAT_KV.test(k) && MODE === 'admin' && !isStaff(s)) return send(res, 403, { error: 'Nur Administratoren.' });
    if (STAT_KV.test(k)) { const row = await kvGet(k), cur = row ? row.value : {}, nv = isObj(b.value) ? b.value : {}, dmin = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10), dmax = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10); Object.keys(nv).slice(0, 20).forEach(d => { if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d >= dmin && d <= dmax && (cur[d] !== undefined || Object.keys(cur).length < 800) && Number.isFinite(Number(nv[d]))) cur[d] = Math.max(Number(cur[d]) || 0, Math.min(Number(nv[d]), 1e7)); }); return send(res, 200, { ok: true, rev: await kvPut(k, cur) }); }
    return send(res, 404, { error: 'Unbekannt' });
  }
  if (req.method === 'POST' && p === '/api/pwapprove') {
    if (limited('pwa:' + ip, 30, 9e5)) return send(res, 429, { error: 'Zu viele Versuche. Bitte später erneut versuchen.' }); hit('pwa:' + ip);
    const b = await readBody(req, 1e4); if (!pwPolicy(b.pw)) return send(res, 400, { error: PW_MSG });
    const h = crypto.createHash('sha256').update('nx:' + b.pw).digest('hex');
    await pool.query('delete from pw_approved where exp < $1', [Date.now()]);
    await pool.query('insert into pw_approved(h, exp) values($1,$2) on conflict(h) do update set exp=excluded.exp', [pwKey(h), Date.now() + 6e5]);
    return send(res, 200, { ok: true });
  }
  if (req.method === 'POST' && p === '/api/probe') {
    /* Kundenportal: Muss für diese E-Mail ein neues Passwort mit Aktivierungscode vergeben werden? (verrät sonst nichts) */
    if (limited('probe:' + ip, 40, 9e5)) return send(res, 429, { error: 'Zu viele Versuche.' }); hit('probe:' + ip);
    const b = await readBody(req, 1e4), row = await kvGet(DBKEY), em = String(b.email || '').trim().toLowerCase();
    const c = row && em ? (row.value.customers || []).find(x => String(x.email).toLowerCase() === em) : null;
    const ok = !!(c && c.resetPending && c.status === 'aktiv' && c.resetCode && Number(c.resetExp || 0) > Date.now());
    return send(res, 200, ok ? { reset: true } : { reset: false });
  }
  if (req.method === 'GET' && p === '/api/confirm') {   /* Link aus der Bestätigungsmail */
    if (limited('cf:' + ip, 30, 9e5)) return send(res, 429, { error: 'Zu viele Versuche.' }); hit('cf:' + ip);
    const t = String(url.searchParams.get('t') || ''), r = t.length >= 20 && t.length <= 80 ? await pool.query('delete from email_confirm where h=$1 and exp>$2 returning cid', [sha('nx-cf:' + t), Date.now()]) : { rows: [] };
    const okc = r.rows.length > 0, pg = '<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>E-Mail-Bestätigung</title></head><body style="font-family:Arial,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem;line-height:1.5"><h1>' + (okc ? 'E-Mail-Adresse bestätigt' : 'Link ungültig oder abgelaufen') + '</h1><p>' + (okc ? 'Vielen Dank. Du kannst dich jetzt im Kundenportal anmelden.' : 'Bitte melde dich im Kundenportal an. Dort senden wir dir einen neuen Link.') + '</p><p><a href="/kundenportal.html">Zum Kundenportal</a></p></body></html>';
    res.writeHead(okc ? 200 : 400, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }, SEC)); return res.end(pg);
  }
  if (req.method === 'POST' && p === '/api/activate') return await withLock(async () => {
    /* Kundenkonto aktivieren: Passwort festlegen nur mit dem vom Admin mitgeteilten Aktivierungscode */
    if (limited('act:' + ip, 15, 9e5)) return send(res, 429, { error: 'Zu viele Versuche. Bitte später erneut versuchen.' });
    const b = await readBody(req, 1e4), row = await kvGet(DBKEY); if (!row) return send(res, 409, { empty: true });
    const db = row.value, em = String(b.email || '').trim().toLowerCase(), code = String(b.code || '').trim().toUpperCase();
    const c = em ? (db.customers || []).find(x => String(x.email).toLowerCase() === em) : null;
    const fail = () => { hit('act:' + ip); return send(res, 403, { ok: false, error: 'Der Aktivierungscode ist ungültig oder abgelaufen.' }); };
    if (c && Number(c.resetFails || 0) >= 10 && Date.now() - Number(c.resetFailAt || 0) > 9e5) { c.resetFails = 0; delete c.resetFailAt; }   /* Sperre nach zu vielen Fehlversuchen gilt nur 15 Minuten */
    if (!c || !c.resetPending || c.status !== 'aktiv' || !c.resetCode || !code || !b.hash || String(b.hash).length < 32 || Number(c.resetExp || 0) < Date.now() || Number(c.resetFails || 0) >= 10) return fail();
    if (!safeEq(c.resetCode, code)) { c.resetFails = Number(c.resetFails || 0) + 1; c.resetFailAt = Date.now(); await kvPut(DBKEY, db); return fail(); }
    if (!(await pwApproved(b.hash))) return send(res, 400, { ok: false, error: PW_MSG });
    c.pwHash = secure(b.hash); c.resetPending = false; delete c.resetCode; delete c.resetExp; delete c.resetFails; delete c.resetFailAt; await kvPut(DBKEY, db);
    await pool.query('delete from email_confirm where cid=$1', [c.id]);   /* Der Aktivierungscode kam vom Admin: die Adresse gilt damit als bestätigt */
    return mfaGate(req, res, { role: 'customer', uid: c.id }, b.hash, db);
  });
  if (req.method === 'POST' && p === '/api/login') {
    if (limited('login:' + ip, 10, 9e5)) return send(res, 429, { error: 'Zu viele Versuche. Bitte später erneut versuchen.' });
    hit('login:' + ip);   /* zählt sofort (auch bei parallelen Anfragen); ein Erfolg nimmt den Eintrag wieder zurück */
    const b = await readBody(req, 1e5), row = await kvGet(DBKEY); if (!row) return send(res, 409, { empty: true });
    if ((MODE === 'public' && b.role === 'admin') || (MODE === 'admin' && b.role !== 'admin')) return send(res, 403, { error: 'Hier nicht möglich.' });
    const db = row.value; let sess = null;
    const uk = 'loginu:' + String(b.role) + ':' + String(b.user || '').toLowerCase().slice(0, 100), lk = lockLeft(uk);
    if (lk > 0) return send(res, 429, { ok: false, locked: true, error: lockMsg(lk) });
    if (b.role === 'admin') { const a = (await getAdmins()).find(x => adminName(x) === String(b.user || '').toLowerCase()); if (a && a.status !== 'gesperrt' && verifyPw(a.pw, b.hash)) sess = { role: a.role === 'employee' ? 'employee' : 'admin', uid: a.user, name: a.name || '', perms: a.role === 'employee' ? cleanPerms(a.perms) : null }; }
    else if (b.role === 'customer') { const c = (db.customers || []).find(x => String(x.email).toLowerCase() === String(b.user || '').toLowerCase()); if (c && c.pwHash && verifyPw(c.pwHash, b.hash) && c.role !== 'Mitarbeiter') { sess = { role: 'customer', uid: c.id }; if (!isSecured(c.pwHash)) { c.pwHash = secure(b.hash); await kvPut(DBKEY, db); } } }
    if (!sess) { hit(uk); verifyPw(DUMMY_PW, String(b.hash || '')); const left = LOCK_MAX - failsOf(uk); return send(res, 401, { ok: false, left: Math.max(0, left), locked: left <= 0, error: leftMsg(b.role === 'customer' ? 'E-Mail-Adresse oder Passwort ist falsch.' : 'Benutzername oder Passwort ist falsch.', left) }); }
    clearHits(uk);
    if (sess.role === 'customer' && mailOn() && (await pool.query('select 1 from email_confirm where cid=$1', [sess.uid])).rows[0]) {   /* Registrierung noch nicht per E-Mail bestätigt */
      const c = (db.customers || []).find(x => x.id === sess.uid); if (c) await confirmSend(c.id, c.email, c.first, false).catch(() => { });
      return send(res, 403, { ok: false, unconfirmed: true, error: 'Bitte bestätige zuerst deine E-Mail-Adresse mit dem Link, den wir dir geschickt haben (auch im Spam-Ordner nachsehen). Falls nötig, haben wir ihn soeben erneut gesendet.' });
    }
    unhit('login:' + ip);
    return mfaGate(req, res, sess, b.hash, db);
  }
  if (req.method === 'POST' && p === '/api/login2') {   /* zweiter Schritt der Anmeldung: Passkey */
    if (limited('mfa2:' + ip, 20, 9e5)) return send(res, 429, { error: 'Zu viele Versuche. Bitte später erneut versuchen.' });
    hit('mfa2:' + ip);
    const b = await readBody(req, 2e4), rp = rpOf(req), t = rp && await mfaGet('login', b.ticket);
    const bad = () => send(res, 401, { ok: false, error: 'Die zweite Bestätigung hat nicht geklappt.' });
    if (!t) return bad();
    let d; try { d = JSON.parse(t.data); } catch (e) { return bad(); }
    if (b.sendmail) {   /* Code per E-Mail anfordern (bei Passkey/App als Alternative) */
      const row0 = await kvGet(DBKEY), to = mailOn() && row0 ? await mailAddr(t.role, t.uid, row0.value) : ''; if (!to) return bad();
      const m = await mfaMailSend(b.ticket, t.role, t.uid, to); if (m === 'limit') return send(res, 429, { ok: false, error: 'Zu viele Codes angefordert. Bitte später erneut versuchen.' });
      return m === 'ok' ? send(res, 200, { ok: false, sent: true, mailTo: maskMail(to) }) : send(res, 503, { ok: false, error: 'Der Code konnte nicht per E-Mail gesendet werden.' });
    }
    if (b.code !== undefined) {   /* Code aus der Authenticator-App, Wiederherstellungscode oder E-Mail-Code */
      const uk = 'totp:' + t.role + ':' + t.uid, lk = lockLeft(uk); if (lk > 0) return send(res, 429, { ok: false, locked: true, error: lockMsg(lk) });
      const cs = String(b.code || '').replace(/\s/g, ''), mailOk = !!(d.mc && /^\d{6}$/.test(cs) && d.mc.exp > Date.now() && safeEq(d.mc.h, sha('nx-mc:' + b.ticket + ':' + cs)));
      if (!mailOk && !(await mfaCodeOk(t.role === 'customer' ? 'customer' : 'admin', t.uid, b.code))) { hit(uk); const left = LOCK_MAX - failsOf(uk); return send(res, 401, { ok: false, left: Math.max(0, left), locked: left <= 0, error: leftMsg('Der Code ist nicht richtig.', left) }); }
      clearHits(uk); await mfaDrop(b.ticket); const row = await kvGet(DBKEY); if (!row) return send(res, 409, { empty: true });
      unhit('login:' + ip); return startSession(req, res, d.sess, decPh(b.ticket, d.ph), row.value);
    }
    const pk = (await pool.query('select id, pub, alg, counter from passkeys where id=$1 and role=$2 and uid=$3', [String(b.id || ''), t.role, t.uid])).rows[0];
    if (!pk || !webauthnClientOk(b.clientDataJSON, 'webauthn.get', t.challenge, rp)) return bad();
    const ad = Buffer.from(String(b.authenticatorData || ''), 'base64url'), au = webauthnAuth(ad, rp); if (!au) return bad();
    if (Number(pk.counter) > 0 && au.counter <= Number(pk.counter)) return bad();
    let ok = false;
    try { ok = crypto.verify('sha256', Buffer.concat([ad, crypto.createHash('sha256').update(Buffer.from(String(b.clientDataJSON), 'base64url')).digest()]), crypto.createPublicKey({ key: Buffer.from(pk.pub, 'base64url'), format: 'der', type: 'spki' }), Buffer.from(String(b.signature || ''), 'base64url')); } catch (e) { }
    if (!ok) return bad();
    await mfaDrop(b.ticket); await pool.query('update passkeys set counter=$1, last=$2 where id=$3', [Math.max(au.counter, Number(pk.counter)), Date.now(), pk.id]);
    const row = await kvGet(DBKEY); if (!row) return send(res, 409, { empty: true });
    unhit('login:' + ip);
    return startSession(req, res, d.sess, decPh(b.ticket, d.ph), row.value);
  }
  let mm = p.match(/^\/api\/mfa(?:\/(.*))?$/);
  if (mm) {   /* eigene Zwei-Faktor-Einstellungen (alle angemeldeten Rollen); Zurücksetzen nur durch Administratoren */
    if (s.role === 'none') return send(res, 401, { error: 'Nicht angemeldet' });
    const sub = mm[1] || '', mine = [mfaRole(s.role), mfaUid(s.role, s.uid)];
    if (req.method === 'GET' && sub === '') { const r = await pool.query('select id, name, created, last from passkeys where role=$1 and uid=$2 order by created', mine); const tr = await totpRow(s.role, s.uid), rc = tr && tr.confirmed ? await pool.query('select count(*) as n from mfa_recovery where role=$1 and uid=$2', mine) : null; return send(res, 200, { passkeys: r.rows.map(x => ({ id: x.id, name: x.name, created: Number(x.created), last: x.last ? Number(x.last) : null })), totp: !!(tr && tr.confirmed), recovery: rc ? Number(rc.rows[0].n) : 0 }); }
    if (req.method !== 'POST') return send(res, 405, { error: 'Nicht erlaubt' });
    if (limited('mfa:' + ip, 30, 9e5)) return send(res, 429, { error: 'Zu viele Versuche. Bitte später erneut versuchen.' }); hit('mfa:' + ip);
    const b = await readBody(req, 2e4);
    if (sub === 'reset') {   /* Konto entsperren, wenn jemand sein Gerät verloren hat */
      if (s.role !== 'admin') return send(res, 403, { error: 'Nicht erlaubt' });
      const kind = b.kind === 'customer' ? 'customer' : 'staff', uid = kind === 'customer' ? String(b.uid || '') : String(b.uid || '').toLowerCase(); if (!uid) return send(res, 400, { error: 'Konto fehlt.' });
      const r = await pool.query('delete from passkeys where role=$1 and uid=$2', [kind, uid]); await pool.query('delete from mfa_tickets where role=$1 and uid=$2', [kind, uid]); await pool.query('delete from totp where role=$1 and uid=$2', [kind, uid]); await pool.query('delete from mfa_recovery where role=$1 and uid=$2', [kind, uid]);
      return send(res, 200, { ok: true, removed: r.rowCount || 0 });
    }
    if (!b.hash || typeof b.hash !== 'string' || !verifyPw(await storedPw(s), b.hash)) return send(res, 403, { error: 'Das Passwort ist nicht korrekt.' });
    const rp = rpOf(req); if (!rp) return send(res, 400, { error: 'Anfrage nicht möglich.' });
    if (sub === 'totp/start') {
      if (await totpActive(s.role, s.uid)) return send(res, 400, { error: 'Die Authenticator-App ist schon eingerichtet. Entferne sie zuerst, um sie neu einzurichten.' });
      const sec = crypto.randomBytes(20); await pool.query('delete from totp where role=$1 and uid=$2', mine);
      await pool.query('insert into totp(role, uid, secret, confirmed, last_step, created) values($1,$2,$3,false,0,$4)', [mine[0], mine[1], totpSeal(sec), Date.now()]);
      const sb = b32(sec); return send(res, 200, { secret: sb, uri: 'otpauth://totp/NEXORA:' + encodeURIComponent(String(s.uid)) + '?secret=' + sb + '&issuer=NEXORA&algorithm=SHA1&digits=6&period=30' });
    }
    if (sub === 'totp/confirm') {
      const uk = 'totpc:' + mine.join(':'); if (limited(uk, 10, 9e5)) return send(res, 429, { error: 'Zu viele Versuche. Bitte sp\u00e4ter erneut versuchen.' });
      const r = await totpRow(s.role, s.uid); if (!r || r.confirmed) return send(res, 400, { error: 'Bitte starte die Einrichtung noch einmal.' });
      const sec = totpOpen(r.secret), c = String(b.code || '').replace(/\s/g, ''), st = sec && /^\d{6}$/.test(c) ? totpStep(sec, 0, c) : 0;
      if (!st) { hit(uk); return send(res, 400, { error: 'Der Code ist nicht richtig. Bitte pr\u00fcfe die Uhrzeit deines Handys und versuche es noch einmal.' }); }
      await pool.query('update totp set confirmed=true, last_step=$1 where role=$2 and uid=$3', [st, mine[0], mine[1]]);
      return send(res, 200, { ok: true, recovery: await recoveryNew(s.role, s.uid) });
    }
    if (sub === 'totp/remove') { await pool.query('delete from totp where role=$1 and uid=$2', mine); await pool.query('delete from mfa_recovery where role=$1 and uid=$2', mine); return send(res, 200, { ok: true }); }
    if (sub === 'recovery/new') { if (!(await totpActive(s.role, s.uid))) return send(res, 400, { error: 'Zuerst die Authenticator-App einrichten.' }); return send(res, 200, { ok: true, recovery: await recoveryNew(s.role, s.uid) }); }
    if (sub === 'passkey/options') {
      const ids = await passkeyList(s.role, s.uid); if (ids.length >= 10) return send(res, 400, { error: 'Es sind höchstens 10 Passkeys möglich.' });
      const t = await mfaNew('reg', s.role, s.uid, '');
      return send(res, 200, { ticket: t.raw, options: { challenge: t.ch, rp: { name: 'NEXORA', id: rp.id }, user: { id: crypto.createHash('sha256').update('nx-user:' + mine.join(':')).digest('base64url'), name: String(s.uid), displayName: String(s.name || s.uid) }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }, attestation: 'none', excludeCredentials: ids.map(id => ({ type: 'public-key', id })), timeout: 120000 } });
    }
    if (sub === 'passkey/add') {
      const t = await mfaGet('reg', b.ticket); if (!t || t.role !== mine[0] || t.uid !== mine[1]) return send(res, 400, { error: 'Die Anfrage ist abgelaufen. Bitte noch einmal versuchen.' });
      const fail = () => send(res, 400, { error: 'Der Passkey konnte nicht gespeichert werden.' });
      if (!webauthnClientOk(b.clientDataJSON, 'webauthn.create', t.challenge, rp)) return fail();
      const ad = Buffer.from(String(b.authenticatorData || ''), 'base64url'), au = webauthnAuth(ad, rp); if (!au || !(au.flags & 0x40) || ad.length < 55) return fail();
      const clen = ad.readUInt16BE(53), cid = ad.subarray(55, 55 + clen).toString('base64url'), alg = Number(b.alg);
      if (!clen || cid !== b.id || cid.length > 1400 || (alg !== -7 && alg !== -257)) return fail();
      let spki; try { spki = Buffer.from(String(b.publicKey || ''), 'base64url'); const k = crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' }); if (alg === -7 ? (k.asymmetricKeyType !== 'ec' || k.asymmetricKeyDetails.namedCurve !== 'prime256v1') : (k.asymmetricKeyType !== 'rsa' || k.asymmetricKeyDetails.modulusLength < 2048)) return fail(); } catch (e) { return fail(); }
      if ((await passkeyList(s.role, s.uid)).length >= 10) return send(res, 400, { error: 'Es sind höchstens 10 Passkeys möglich.' });
      if ((await pool.query('select 1 as x from passkeys where id=$1', [cid])).rows.length) return fail();
      await pool.query('insert into passkeys(id, role, uid, pub, alg, counter, name, created) values($1,$2,$3,$4,$5,$6,$7,$8)', [cid, mine[0], mine[1], spki.toString('base64url'), alg, au.counter, String(b.name || 'Passkey').trim().slice(0, 40) || 'Passkey', Date.now()]);
      await mfaDrop(b.ticket); return send(res, 200, { ok: true });
    }
    if (sub === 'passkey/remove') { const r = await pool.query('delete from passkeys where id=$1 and role=$2 and uid=$3', [String(b.id || ''), mine[0], mine[1]]); return send(res, 200, { ok: true, removed: r.rowCount || 0 }); }
    return send(res, 404, { error: 'Nicht gefunden' });
  }
  if (req.method === 'POST' && p === '/api/setup') {
    if (limited('setup:' + ip, 10, 9e5)) return send(res, 429, { error: 'Zu viele Versuche.' });
    const b = await readBody(req, 1e5); if ((await getAdmins()).length) return send(res, 409, { error: 'Die Einrichtung ist bereits abgeschlossen.' });
    const code = process.env.NX_SETUP_CODE || ''; if (!code || !safeEq(code, String(b.code || ''))) { hit('setup:' + ip); return send(res, 403, { error: 'Der Einrichtungs-Code ist falsch.' }); }
    const user = String(b.user || '').trim(); if (user.length < 3 || !b.hash) return send(res, 400, { error: 'Benutzername oder Passwort fehlt.' });
    if (!(await pwApproved(b.hash))) return send(res, 400, { error: PW_MSG });
    await kvPut(ADMINS, [{ user, pw: secure(b.hash), created: Date.now() }]);
    let row = await kvGet(DBKEY); if (!row) { await kvPut(DBKEY, stripCustomerData(isObj(b.db) ? b.db : { v: 1, settings: {}, customers: [], invoices: [] })); row = await kvGet(DBKEY); }
    return startSession(req, res, { role: 'admin', uid: user }, b.hash, row.value);
  }
  if (p === '/api/me') {   /* eigenes Konto (Administrator oder Mitarbeiter): Name, Benutzername, Passwort */
    if (!isStaff(s)) return send(res, 403, { error: 'Nicht erlaubt' });
    const list = await getAdmins(), a = list.find(x => adminName(x) === String(s.uid).toLowerCase()); if (!a) return send(res, 404, { error: 'Unbekannt' });
    if (req.method === 'GET') return send(res, 200, { user: a.user, name: a.name || '', email: a.email || '', role: s.role });
    if (req.method === 'PUT') {
      const b = await readBody(req, 1e5), old = a.user;
      if (b.hash) { if (!b.oldHash || !verifyPw(a.pw, b.oldHash)) return send(res, 400, { error: 'Das bisherige Passwort ist falsch.' }); if (!(await pwApproved(b.hash))) return send(res, 400, { error: PW_MSG }); a.pw = secure(b.hash); }
      if (b.name !== undefined) a.name = String(b.name).trim().slice(0, 80);
      if (b.email !== undefined) { const e = String(b.email).trim(); if (e && !okMail(e)) return send(res, 400, { error: 'Bitte eine gültige E-Mail-Adresse eingeben.' }); a.email = e; }
      if (b.user !== undefined && String(b.user).trim() !== a.user) { const u = String(b.user).trim(); if (u.length < 3) return send(res, 400, { error: 'Benutzername: mindestens 3 Zeichen.' }); if (list.some(x => x !== a && adminName(x) === u.toLowerCase())) return send(res, 409, { error: 'Diesen Benutzernamen gibt es schon.' }); a.user = u; }
      await kvPut(ADMINS, list);
      if (a.user.toLowerCase() !== old.toLowerCase()) for (const t of ['passkeys', 'totp', 'mfa_recovery']) await pool.query("update " + t + " set uid=$1 where role='staff' and uid=$2", [a.user.toLowerCase(), old.toLowerCase()]);
      for (const r of ['admin', 'employee']) await pool.query('delete from sessions where role=$1 and lower(uid)=$2 and token<>$3', [r, old.toLowerCase(), s.token || '']);   /* andere Geräte müssen sich neu anmelden */
      await pool.query('update sessions set uid=$1, ph=$2 where token=$3', [a.user, encPh(s.raw, b.hash || s.ph || ''), s.token || '']);
      return send(res, 200, { ok: true, user: a.user, name: a.name || '' });
    }
  }
  let am = p.match(/^\/api\/admins(?:\/([^/]+))?$/);
  if (am) {
    if (s.role !== 'admin') return send(res, 403, { error: 'Nicht erlaubt' });
    const list = await getAdmins();
    const pub = a => ({ user: a.user, name: a.name || '', email: a.email || '', role: a.role === 'employee' ? 'employee' : 'admin', perms: a.role === 'employee' ? cleanPerms(a.perms) : [], status: a.status === 'gesperrt' ? 'gesperrt' : 'aktiv', created: a.created });
    if (req.method === 'GET' && !am[1]) return send(res, 200, { admins: list.map(pub), me: s.uid, areas: Object.keys(AREAS) });
    if (req.method === 'POST' && !am[1]) { const b = await readBody(req, 1e5), user = String(b.user || '').trim(); if (user.length < 3 || !b.hash) return send(res, 400, { error: 'Benutzername oder Passwort fehlt.' }); if (list.some(a => adminName(a) === user.toLowerCase())) return send(res, 409, { error: 'Diesen Benutzernamen gibt es schon.' }); if (!(await pwApproved(b.hash))) return send(res, 400, { error: PW_MSG }); const emp = b.role === 'employee'; const em = String(b.email || '').trim(); if (em && !okMail(em)) return send(res, 400, { error: 'Bitte eine gültige E-Mail-Adresse eingeben.' }); list.push({ user, name: String(b.name || '').trim().slice(0, 80), email: em, role: emp ? 'employee' : 'admin', perms: emp ? cleanPerms(b.perms) : [], status: 'aktiv', pw: secure(b.hash), created: Date.now() }); await kvPut(ADMINS, list); return send(res, 200, { ok: true }); }
    const isLastAdmin = u => { const a = list.find(x => adminName(x) === u); return a && a.role !== 'employee' && a.status !== 'gesperrt' && list.filter(x => x.role !== 'employee' && x.status !== 'gesperrt').length <= 1; };
    if (req.method === 'DELETE' && am[1]) { const u = decodeURIComponent(am[1]).toLowerCase(); if (u === String(s.uid).toLowerCase()) return send(res, 400, { error: 'Das eigene Konto kann nicht gelöscht werden.' }); if (isLastAdmin(u)) return send(res, 400, { error: 'Der letzte Administrator kann nicht gelöscht werden.' }); const n = list.filter(a => adminName(a) !== u); if (n.length === list.length) return send(res, 404, { error: 'Unbekannt' }); await kvPut(ADMINS, n); for (const t of ['passkeys', 'totp', 'mfa_recovery']) await pool.query("delete from " + t + " where role='staff' and uid=$1", [u]); for (const r of ['admin', 'employee']) await pool.query('delete from sessions where role=$1 and lower(uid)=$2', [r, u]); return send(res, 200, { ok: true }); }
    if (req.method === 'PUT' && am[1]) {
      const u = decodeURIComponent(am[1]).toLowerCase(), b = await readBody(req, 1e5), a = list.find(x => adminName(x) === u); if (!a) return send(res, 404, { error: 'Unbekannt' });
      const self = u === String(s.uid).toLowerCase(), wantRole = b.role === 'employee' ? 'employee' : (b.role === 'admin' ? 'admin' : (a.role === 'employee' ? 'employee' : 'admin'));
      if (self && (wantRole !== 'admin' || b.status === 'gesperrt')) return send(res, 400, { error: 'Das eigene Konto kann nicht eingeschränkt oder gesperrt werden.' });
      if (isLastAdmin(u) && (wantRole !== 'admin' || b.status === 'gesperrt')) return send(res, 400, { error: 'Der letzte Administrator kann nicht eingeschränkt oder gesperrt werden.' });
      if (b.name !== undefined) a.name = String(b.name).trim().slice(0, 80);
      if (b.email !== undefined) { const e = String(b.email).trim(); if (e && !okMail(e)) return send(res, 400, { error: 'Bitte eine gültige E-Mail-Adresse eingeben.' }); a.email = e; }
      let renamed = false;
      if (b.newUser !== undefined && String(b.newUser).trim() !== a.user) { const nu = String(b.newUser).trim(); if (nu.length < 3) return send(res, 400, { error: 'Benutzername: mindestens 3 Zeichen.' }); if (list.some(x => x !== a && adminName(x) === nu.toLowerCase())) return send(res, 409, { error: 'Diesen Benutzernamen gibt es schon.' }); a.user = nu; renamed = true; }
      a.role = wantRole; a.perms = wantRole === 'employee' ? cleanPerms(b.perms !== undefined ? b.perms : a.perms) : []; if (b.status) a.status = b.status === 'gesperrt' ? 'gesperrt' : 'aktiv';
      if (b.hash) { if (!(await pwApproved(b.hash))) return send(res, 400, { error: PW_MSG }); a.pw = secure(b.hash); }
      await kvPut(ADMINS, list);
      if (renamed) for (const t of ['passkeys', 'totp', 'mfa_recovery']) await pool.query("update " + t + " set uid=$1 where role='staff' and uid=$2", [a.user.toLowerCase(), u]);
      if (b.hash || a.status === 'gesperrt' || renamed) for (const r of ['admin', 'employee']) await pool.query('delete from sessions where role=$1 and lower(uid)=$2 and token<>$3', [r, u, s.token || '']);
      if (renamed && self) await pool.query('update sessions set uid=$1 where token=$2', [a.user, s.token || '']);   /* Rechte und Rolle stammen bei jeder Anfrage aus dem Konto */
      return send(res, 200, { ok: true });
    }
  }
  if (p === '/api/backups' || /^\/api\/backups\/\d+(\/(download|restore))?$/.test(p)) {
    if (s.role !== 'admin') return send(res, 403, { error: 'Nicht erlaubt' });
    if (req.method === 'GET' && p === '/api/backups') { const r = await pool.query('select id, created_at, kind, octet_length(data::text) as size from backups order by id desc limit 100'); return send(res, 200, { backups: r.rows.map(x => ({ id: Number(x.id), created_at: x.created_at, kind: x.kind, size: Number(x.size) })) }); }
    if (req.method === 'POST' && p === '/api/backups') { const r = await makeBackup('manual'); return r ? send(res, 200, { ok: true, id: r.id }) : send(res, 409, { error: 'Keine Daten vorhanden.' }); }
    const id = Number(p.split('/')[3]);
    if (req.method === 'GET' && p.endsWith('/download')) { const r = await pool.query('select kind, created_at, data from backups where id=$1', [id]); if (!r.rows[0]) return send(res, 404, { error: 'Unbekannt' }); const body = JSON.stringify(r.rows[0].data); res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="nexora-sicherung-' + id + '.json"', 'Cache-Control': 'no-store' }); return res.end(body); }
    if (req.method === 'POST' && p.endsWith('/restore')) { const ok = await restoreBackup(id); return ok ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Sicherung nicht gefunden.' }); }
  }
  if (req.method === 'POST' && p === '/api/automation/run') { if (s.role !== 'admin') return send(res, 403, { error: 'Nicht erlaubt' }); await runAutomation(); return send(res, 200, { ok: true }); }
  if (p === '/api/files' || /^\/api\/files\/[A-Za-z0-9_-]+$/.test(p)) {
    if (s.role !== 'admin' && s.role !== 'customer' && s.role !== 'employee') return send(res, 403, { error: 'Bitte anmelden.' });
    const row = await kvGet(DBKEY), db = row ? row.value : {};
    if (req.method === 'GET' && p === '/api/files') {
      const r = await pool.query('select id, owner, name, mime, size, created_at, uploaded_by from files order by created_at desc');
      const list = r.rows.filter(f => s.role === 'admin' || (s.role === 'employee' ? staffFileOk(s, f.owner) : ownerOk(db, f.owner, s.uid)));
      return send(res, 200, { files: list.map(f => ({ id: f.id, owner: f.owner, name: f.name, size: Number(f.size), created_at: f.created_at, by: f.uploaded_by })) });
    }
    if (req.method === 'POST' && p === '/api/files') {
      const owner = String(url.searchParams.get('owner') || ''), name = String(url.searchParams.get('name') || '').replace(/[\\/\r\n"]/g, '_').slice(0, 160);
      if (!name || !/^(inquiry|customer|project|invoice|offer):.+$/.test(owner)) return send(res, 400, { error: 'Name oder Zuordnung fehlt.' });
      if (s.role === 'employee' && !staffFileOk(s, owner)) return send(res, 403, { error: 'Nicht erlaubt' });
      if (s.role === 'customer' && !ownerOk(db, owner, s.uid)) return send(res, 403, { error: 'Nicht erlaubt' });
      if (!FILE_MIME[fileExt(name)]) return send(res, 400, { error: 'Dieser Dateityp ist nicht erlaubt.' });
      const buf = await readRaw(req, FILE_MAX); if (!buf.length) return send(res, 400, { error: 'Datei ist leer.' });
      const t = await pool.query('select coalesce(sum(size),0) as total from files'); if (Number(t.rows[0].total) + buf.length > FILE_TOTAL) return send(res, 507, { error: 'Speicherplatz für Dateien ist voll.' });
      const id = crypto.randomBytes(12).toString('hex');
      await pool.query('insert into files(id, owner, name, mime, size, data, uploaded_by) values($1,$2,$3,$4,$5,$6,$7)', [id, owner, name, FILE_MIME[fileExt(name)], buf.length, buf, s.role === 'admin' ? s.uid : 'Kunde']);
      return send(res, 200, { ok: true, id });
    }
    const fid = p.split('/')[3];
    if (req.method === 'GET' && fid) {
      const r = await pool.query('select id, owner, name, mime, data from files where id=$1', [fid]), f = r.rows[0];
      if (!f || (s.role === 'employee' ? !staffFileOk(s, f.owner) : s.role !== 'admin' && !ownerOk(db, f.owner, s.uid))) return send(res, 404, { error: 'Nicht gefunden' });
      res.writeHead(200, { 'Content-Type': f.mime, 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(f.name), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Content-Length': f.data.length }); return res.end(f.data);
    }
    if (req.method === 'DELETE' && fid) { if (s.role !== 'admin') { const fr = s.role === 'employee' ? await pool.query('select owner from files where id=$1', [fid]) : null; if (!fr || !fr.rows[0] || !staffFileOk(s, fr.rows[0].owner)) return send(res, 403, { error: 'Nicht erlaubt' }); } await pool.query('delete from files where id=$1', [fid]); return send(res, 200, { ok: true }); }
  }
  if (req.method === 'POST' && p === '/api/logout') { if (s.token) await pool.query('delete from sessions where token=$1', [s.token]); return send(res, 200, { ok: true }, { 'Set-Cookie': cookieStr(req, '', 0) }); }
  return send(res, 404, { error: 'Unbekannt' });
}

/* ---------- Statische Dateien ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };
const ASSET_CACHE = new Map(), COMPRESSIBLE = /^\.(html|css|js|mjs|json|svg|xml|webmanifest|txt)$/;
const ADMIN_ONLY_JS = /^\/assets\/js\/(monitoring|support-admin|customers-admin|kb-admin|admin|admin-extras|billing|finance|time|bookkeeping|bank-import|admin-layout|live-sync|export)\.js$/;
function serve(req, res, url) {
  let rel; try { rel = decodeURIComponent(url.pathname); } catch (e) { res.writeHead(400); return res.end(); }
  rel = path.posix.normalize('/' + rel.replace(/\\/g, '/').replace(/\/{2,}/g, '/'));
  if (url.pathname.endsWith('/') && !rel.endsWith('/')) rel += '/';
  if (rel === '/robots.txt' || rel === '/sitemap.xml') {
    const base = PUBLIC_URL || ('http://' + (req.headers.host || 'localhost'));
    const pub = MODE !== 'admin', ct = rel === '/robots.txt' ? 'text/plain; charset=utf-8' : 'application/xml; charset=utf-8';
    const body = rel === '/robots.txt' ? (pub ? 'User-agent: *\nDisallow: /admin/\nDisallow: /api/\nSitemap: ' + base + '/sitemap.xml\n' : 'User-agent: *\nDisallow: /\n')
      : '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + (pub ? ['index', 'leistungen', 'projekte', 'ueber-uns', 'kontakt', 'anfrage', 'impressum', 'datenschutz', 'agb'].map(x => { let lm = ''; try { lm = '<lastmod>' + fs.statSync(path.join(ROOT, x + '.html')).mtime.toISOString().slice(0, 10) + '</lastmod>'; } catch (e) { } return '<url><loc>' + base + (x === 'index' ? '/' : '/' + x + '.html') + '</loc>' + lm + '</url>'; }).join('\n') + '\n' : '') + '</urlset>\n';
    res.writeHead(200, Object.assign({ 'Content-Type': ct, 'Cache-Control': 'no-cache' }, SEC)); return res.end(body);
  }
  if (MODE === 'public' && (rel === '/admin' || rel.startsWith('/admin/') || ADMIN_ONLY_JS.test(rel))) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Nicht gefunden'); }
  if (MODE === 'admin') {
    if (rel === '/' || rel === '/admin') { res.writeHead(302, { Location: '/admin/index.html' }); return res.end(); }
    if (!(rel.startsWith('/admin/') || rel.startsWith('/assets/'))) { if (PUBLIC_URL && /\.html$|\/$/.test(rel)) { res.writeHead(302, { Location: PUBLIC_URL + rel }); return res.end(); } res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Nicht gefunden'); }
  }
  if (rel.endsWith('/')) rel += 'index.html';
  let f = path.normalize(path.join(ROOT, rel)); if (f !== ROOT && !f.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(f, (e, st) => {
    if (!e && st.isDirectory()) { f = path.join(f, 'index.html'); }
    fs.readFile(f, (e2, buf) => {
      if (e2) { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<!doctype html><meta charset="utf-8"><title>Nicht gefunden</title><p>Seite nicht gefunden. <a href="/">Zur Startseite</a>'); }
      const ext = path.extname(f).toLowerCase();
      let hostKey = '';
      if (ext === '.html' && MODE !== 'admin' && !/[\\/]admin[\\/]/.test(f)) {   /* Canonical-Adresse, og:url und Unternehmensdaten (JSON-LD) mit der echten Domain einfügen */
        const base = PUBLIC_URL || ('http://' + (req.headers.host || 'localhost')), name = path.basename(f), page = name === 'index.html' ? '/' : '/' + name;
        let h = buf.toString('utf8'), add = '  <link rel="canonical" href="' + base + page + '"/>\n  <meta property="og:url" content="' + base + page + '"/>\n';
        if (name === 'index.html') add += '  <script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', '@type': 'Organization', name: 'NEXORA by AL', alternateName: 'NEXORA', url: base + '/', logo: base + '/assets/images/nexora-logo-web.png', description: 'Webdesign, Webanwendungen, Kundenportale, mobile Apps und individuelle Software.' }).replace(/</g, '\\u003c') + '</script>\n';
        if (/<\/head>/i.test(h) && !/rel="canonical"|name="robots" content="noindex/.test(h)) { buf = Buffer.from(h.replace(/<\/head>/i, add + '</head>'), 'utf8'); hostKey = base; }
      }
      const key = f + ':' + buf.length + ':' + st.mtimeMs + ':' + hostKey;
      let ent = ASSET_CACHE.get(key);
      if (!ent) { ent = { etag: 'W/"' + crypto.createHash('sha1').update(buf).digest('hex').slice(0, 20) + '"', gz: null }; if (COMPRESSIBLE.test(ext) && buf.length > 1024) ent.gz = zlib.gzipSync(buf, { level: 9 }); if (ASSET_CACHE.size > 300) ASSET_CACHE.clear(); ASSET_CACHE.set(key, ent); }
      const inm = req.headers['if-none-match'], useGz = ent.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      const hdrs0 = { 'ETag': ent.etag, 'Vary': 'Accept-Encoding' };
      if (inm && inm.split(',').some(x => x.trim() === ent.etag)) { res.writeHead(304, Object.assign(hdrs0, { 'Cache-Control': 'no-cache' }, SEC)); return res.end(); }
      if (useGz) { hdrs0['Content-Encoding'] = 'gzip'; buf = ent.gz; }
      res.writeHead(200, Object.assign(hdrs0, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': /\.(png|jpe?g|svg|webp|ico|woff2)$/.test(ext) ? 'public, max-age=86400' : 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' }, SEC, (MODE === 'admin' || rel.startsWith('/admin/') || rel === '/kundenportal.html') ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}));
      res.end(req.method === 'HEAD' ? undefined : buf);
    });
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    serve(req, res, url);
  } catch (e) { if (!res.headersSent) send(res, e.code === 413 || e.code === 400 ? e.code : 500, { error: (e.code === 413 || e.code === 400) ? e.message : 'Serverfehler' }); console.error(e.message); }
});
server.headersTimeout = 15000; server.requestTimeout = 120000; server.keepAliveTimeout = 5000;   /* Slow-Body/Slowloris begrenzen */
process.on('unhandledRejection', e => console.error('Unbehandelter Fehler:', e && e.message));
server.listen(PORT, '0.0.0.0', () => console.log('NEXORA-Server läuft auf Port ' + PORT));
/* Einmaliges Leeren: mit der Umgebungsvariable NX_RESET_ID=<Kennung> werden beim Start alle Daten gelöscht (nur einmal je Kennung). */
async function resetOnce() {
  const id = process.env.NX_RESET_ID; if (!id) return;
  const m = await kvGet('reset_marker'); if (m && m.value && m.value.id === id) return;
  await pool.query('delete from kv'); await pool.query('delete from sessions'); await kvPut('reset_marker', { id });
  console.log('Datenbank geleert (' + id + ')');
}
initDb().then(resetOnce).then(() => { console.log('Datenbank bereit'); { const sc = { pool, send, readBody, readRaw, kvGet, acquireLock, safeEq, DBKEY, limited, hit }; support.init(sc); customerinfo.init(sc); kb.init(sc); require('./retention').init(sc); require('./mailer').init(sc); if (MODE !== 'public') { monitoring.start(sc); support.start(sc); } } syncHits().catch(() => { }); setInterval(() => syncHits().catch(() => { }), 15000).unref(); housekeeping(); setInterval(housekeeping, 30 * 60 * 1000).unref(); }).catch(e => { console.error('Datenbankfehler:', e.message); });
