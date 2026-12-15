'use strict';
/* Monitoring der Kunden-Webseiten (nur Admin-App): Erreichbarkeit alle paar Minuten, täglich Zertifikat und Domain-Ablauf.
   Geprüft werden nur Adressen, die im Adminbereich eingetragen wurden; Ziele in privaten Netzen sind gesperrt. */
const https = require('https'), http = require('http'), tls = require('tls'), dns = require('dns').promises, net = require('net');
const mailer = require('./mailer');
const TIMEOUT = 10000, KEEP_DAYS = 90, WARN_DAYS = [30, 7];
let ctx;
const ALLOW_PRIVATE = process.env.NODE_ENV === 'test' && process.env.MONITOR_ALLOW_PRIVATE === '1';   /* nur für automatische Tests mit lokalem Ziel */
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n || 200);
const dayDiff = iso => iso ? Math.floor((new Date(iso + 'T00:00:00Z').getTime() - Date.now()) / 864e5) : null;

/* ---------- Schutz: keine Ziele im eigenen oder privaten Netz ---------- */
function privateIp(ip) {
  if (net.isIPv4(ip)) { const [a, b] = ip.split('.').map(Number); return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224; }
  if (net.isIPv6(ip)) { const x = ip.toLowerCase(); if (x === '::1' || x === '::') return true; if (x.startsWith('::ffff:')) return privateIp(x.slice(7)); return /^f[cd]/.test(x) || /^fe[89ab]/.test(x); }
  return true;
}
async function safeTarget(raw) {
  let u; try { u = new URL(raw); } catch (e) { throw new Error('Adresse ungültig'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Nur http/https erlaubt');
  if (u.username || u.password) throw new Error('Adresse darf keine Zugangsdaten enthalten');
  if (u.port && !['80', '443', '8080', '8443'].includes(u.port)) throw new Error('Port nicht erlaubt');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host.includes('.') && !net.isIP(host)) throw new Error('Adresse ungültig');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (!addrs.length || (!ALLOW_PRIVATE && addrs.some(a => privateIp(a.address)))) throw new Error('Ziel nicht erlaubt (privates Netz)');
  return { u, host, ip: addrs[0].address };
}

/* ---------- Einzelprüfungen ---------- */
async function checkUrl(raw) {
  const t0 = Date.now();
  try {
    const { u, ip } = await safeTarget(raw), lib = u.protocol === 'https:' ? https : http;
    return await new Promise(ok => {
      /* Verbindung geht auf die geprüfte IP (kein erneutes DNS), der Hostname bleibt für TLS/Host-Header erhalten */
      const req = lib.request({ host: ip, port: u.port || (u.protocol === 'https:' ? 443 : 80), path: u.pathname + u.search, method: 'GET', servername: net.isIP(u.hostname) ? undefined : u.hostname, headers: { Host: u.host, 'User-Agent': 'NEXORA-Monitor/1.0', Accept: '*/*' }, timeout: TIMEOUT }, res => {
        res.resume(); const code = res.statusCode;
        res.once('end', () => ok({ ok: code < 400, status: code, ms: Date.now() - t0, error: code < 400 ? '' : 'HTTP ' + code }));
        res.once('error', e => ok({ ok: false, status: code, ms: Date.now() - t0, error: clean(e.code || e.message, 120) }));
      });
      req.on('timeout', () => req.destroy(Object.assign(new Error('Zeitüberschreitung'), { code: 'TIMEOUT' })));
      req.on('error', e => ok({ ok: false, status: null, ms: Date.now() - t0, error: clean(e.code || e.message, 120) }));
      req.end();
    });
  } catch (e) { return { ok: false, status: null, ms: Date.now() - t0, error: clean(e.message, 120) }; }
}
async function sslExpiry(raw) {
  const { u, ip } = await safeTarget(raw); if (u.protocol !== 'https:') return null;
  return await new Promise((ok, no) => {
    const s = tls.connect({ host: ip, port: Number(u.port) || 443, servername: u.hostname, rejectUnauthorized: false, timeout: TIMEOUT }, () => {
      const c = s.getPeerCertificate(); s.end();
      if (!c || !c.valid_to) return no(new Error('Kein Zertifikat'));
      const d = new Date(c.valid_to); ok(isNaN(d) ? null : d.toISOString().slice(0, 10));
    });
    s.on('timeout', () => { s.destroy(); no(new Error('Zeitüberschreitung')); }); s.on('error', no);
  });
}
/* Ablauf der Domain über RDAP (öffentliches, offizielles Verfahren; nicht jede Endung liefert ein Datum → dann Handeintrag) */
function rdapGet(url, hops) {
  return new Promise((ok, no) => {
    const u = new URL(url); if (u.protocol !== 'https:') return no(new Error('RDAP unsicher'));
    const req = https.get({ host: u.hostname, path: u.pathname + u.search, timeout: TIMEOUT, headers: { Accept: 'application/rdap+json' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 3) { res.resume(); return rdapGet(new URL(res.headers.location, url).toString(), hops + 1).then(ok, no); }
      if (res.statusCode !== 200) { res.resume(); return no(new Error('RDAP ' + res.statusCode)); }
      let n = 0; const ch = []; res.on('data', c => { n += c.length; if (n > 2e6) req.destroy(); else ch.push(c); }); res.on('end', () => { try { ok(JSON.parse(Buffer.concat(ch).toString('utf8'))); } catch (e) { no(e); } });
    });
    req.on('timeout', () => req.destroy(new Error('Zeitüberschreitung'))); req.on('error', no);
  });
}
async function domainExpiry(domain) {
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) return null;
  const j = await rdapGet('https://rdap.org/domain/' + encodeURIComponent(domain.toLowerCase()), 0), ev = (j.events || []).find(e => e.eventAction === 'expiration');
  const d = ev && new Date(ev.eventDate); return d && !isNaN(d) ? d.toISOString().slice(0, 10) : null;
}

/* ---------- Meldungen ---------- */
const SITE_COLS = 'id, customer_id, name, url, domain, note, active, domain_expires::text as domain_expires, domain_expires_manual, ssl_expires::text as ssl_expires, ssl_checked_at, fail_streak, last_ok, last_status, last_ms, last_error, last_checked_at, created_at';
const INTERN = 'intern', INTERN_NAME = 'NEXORA (eigene Seiten)';
async function customerName(id) { if (id === INTERN) return INTERN_NAME; try { const row = await ctx.kvGet(ctx.DBKEY), c = row && (row.value.customers || []).find(x => x.id === id); return c ? ([c.company, [c.first, c.last].filter(Boolean).join(' ')].filter(Boolean)[0] || id) : id; } catch (e) { return id; } }
async function notify(alertId, subject, text) {
  if (!mailer.enabled()) return;
  try { await mailer.send(subject, text); await ctx.pool.query('update monitor_alerts set notified_at=now(), notify_error=$2 where id=$1', [alertId, '']); }
  catch (e) { console.error('Monitoring-Mail:', clean(e.message, 120)); await ctx.pool.query('update monitor_alerts set notify_error=$2 where id=$1', [alertId, clean(e.message, 120)]).catch(() => { }); }
}
async function openAlert(site, kind, level, detail, subject) {
  const r = await ctx.pool.query('insert into monitor_alerts(site_id, kind, level, detail) values($1,$2,$3,$4) on conflict (site_id, kind) where closed_at is null do nothing returning id', [site.id, kind, level, detail]);
  if (r.rows[0]) await notify(r.rows[0].id, subject, detail + '\n\nWebseite: ' + site.name + ' (' + site.url + ')\nKunde: ' + await customerName(site.customer_id));
  return !!r.rows[0];
}
async function closeAlert(site, kind, subject, text) {
  const r = await ctx.pool.query('update monitor_alerts set closed_at=now() where site_id=$1 and kind=$2 and closed_at is null returning id', [site.id, kind]);
  if (r.rows[0] && subject && mailer.enabled()) await mailer.send(subject, text + '\n\nWebseite: ' + site.name + ' (' + site.url + ')').catch(e => console.error('Monitoring-Mail:', clean(e.message, 120)));
}

/* ---------- Läufe ---------- */
async function activeSites() { return (await ctx.pool.query('select ' + SITE_COLS + ' from monitor_sites where active order by id')).rows; }
async function checkOne(site) {
  const r = await checkUrl(site.url), streak = r.ok ? 0 : (site.fail_streak || 0) + 1;
  await ctx.pool.query('insert into monitor_checks(site_id, ok, status, ms, error) values($1,$2,$3,$4,$5)', [site.id, r.ok, r.status, r.ms, r.error]);
  await ctx.pool.query('update monitor_sites set fail_streak=$2, last_ok=$3, last_status=$4, last_ms=$5, last_error=$6, last_checked_at=now() where id=$1', [site.id, streak, r.ok, r.status, r.ms, r.error]);
  if (!r.ok && streak >= 2) await openAlert(site, 'down', 0, 'Die Webseite ist nicht erreichbar (' + (r.error || 'unbekannter Fehler') + ').', 'Störung: ' + site.name + ' nicht erreichbar');
  if (r.ok && streak === 0) await closeAlert(site, 'down', 'Entwarnung: ' + site.name + ' ist wieder erreichbar', 'Die Webseite antwortet wieder (' + r.ms + ' ms).');
  return r;
}
async function pool_(items, n, fn) { const q = items.slice(); await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) { const x = q.shift(); try { await fn(x); } catch (e) { console.error('Monitoring:', clean(e.message, 150)); } } })); }
async function runChecks() { const sites = await activeSites(); await pool_(sites, 5, checkOne); return { checked: sites.length }; }
async function expiryAlert(site, kind, iso, label) {
  const d = dayDiff(iso), lvl = d === null ? null : d <= 7 ? 7 : d <= 30 ? 30 : null;
  if (lvl === null) return closeAlert(site, kind);
  const open = (await ctx.pool.query('select id, level from monitor_alerts where site_id=$1 and kind=$2 and closed_at is null', [site.id, kind])).rows[0], text = label + ' läuft in ' + d + ' Tag(en) ab (' + iso + ').';
  if (!open) return openAlert(site, kind, lvl, text, 'Ablauf in ' + d + ' Tagen: ' + label + ' – ' + site.name);
  if (lvl < open.level) { await ctx.pool.query('update monitor_alerts set level=$2, detail=$3 where id=$1', [open.id, lvl, text]); await notify(open.id, 'Dringend, Ablauf in ' + d + ' Tagen: ' + label + ' – ' + site.name, text + '\n\nWebseite: ' + site.name + ' (' + site.url + ')'); }
  else await ctx.pool.query('update monitor_alerts set detail=$2 where id=$1', [open.id, text]);
}
async function runDaily() {
  const sites = await activeSites();
  await pool_(sites, 3, async site => {
    let ssl = site.ssl_expires; try { const v = await sslExpiry(site.url); ssl = v; await ctx.pool.query('update monitor_sites set ssl_expires=$2, ssl_checked_at=now() where id=$1', [site.id, v]); } catch (e) { await ctx.pool.query('update monitor_sites set ssl_checked_at=now() where id=$1', [site.id]); }
    let dom = site.domain_expires;
    if (site.domain && !site.domain_expires_manual) { try { const v = await domainExpiry(site.domain); if (v) { dom = v; await ctx.pool.query('update monitor_sites set domain_expires=$2 where id=$1', [site.id, v]); } } catch (e) { /* Endung ohne RDAP: Datum von Hand eintragen */ } }
    await expiryAlert(site, 'ssl', ssl, 'Das SSL-Zertifikat'); await expiryAlert(site, 'domain', dom, 'Die Domain ' + (site.domain || ''));
  });
  await require('./retention').cleanup().catch(e => console.error('Aufräumen:', clean(e.message, 120)));
  await require('./customerinfo').remindDue().catch(e => console.error('Erinnerung:', clean(e.message, 120)));
  const r = await ctx.pool.query('delete from monitor_checks where checked_at < now() - ($1 || \' days\')::interval returning id', [String(KEEP_DAYS)]);
  return { sites: sites.length, deleted: r.rows.length };
}
async function locked(name, ms, fn) { if (!(await ctx.acquireLock(name, ms))) return { skipped: true }; try { return await fn(); } finally { await ctx.pool.query("update kv set value=$2 where key=$1", ['lock_' + name, JSON.stringify({ until: 0 })]).catch(() => { }); } }

/* ---------- Übersicht für die Adminseite ---------- */
async function overview() {
  const sites = (await ctx.pool.query(`select ${SITE_COLS},
      (select count(*) filter (where ok) * 100.0 / nullif(count(*), 0) from monitor_checks c where c.site_id = s.id and c.checked_at > now() - interval '30 days') as uptime30,
      (select count(*) filter (where ok) * 100.0 / nullif(count(*), 0) from monitor_checks c where c.site_id = s.id and c.checked_at > now() - interval '7 days') as uptime7,
      (select count(*) filter (where ok) * 100.0 / nullif(count(*), 0) from monitor_checks c where c.site_id = s.id and c.checked_at > now() - interval '24 hours') as uptime1,
      (select round(avg(ms)) from monitor_checks c where c.site_id = s.id and c.ok and c.checked_at > now() - interval '24 hours') as avg_ms1,
      (select min(ms) from monitor_checks c where c.site_id = s.id and c.ok and c.checked_at > now() - interval '24 hours') as min_ms1,
      (select max(ms) from monitor_checks c where c.site_id = s.id and c.ok and c.checked_at > now() - interval '24 hours') as max_ms1,
      (select count(*) from monitor_checks c where c.site_id = s.id and c.checked_at > now() - interval '30 days') as checks30
    from monitor_sites s order by (customer_id = '${INTERN}') desc, lower(name), id`)).rows;
  const alerts = (await ctx.pool.query('select id, site_id, kind, level, detail, opened_at, closed_at, notified_at, notify_error from monitor_alerts order by opened_at desc limit 200')).rows;
  const recent = (await ctx.pool.query('select site_id, ok, ms, checked_at from (select site_id, ok, ms, checked_at, row_number() over (partition by site_id order by checked_at desc) as rn from monitor_checks) t where rn <= 60 order by checked_at')).rows;
  const names = {}; names[INTERN] = INTERN_NAME; try { const row = await ctx.kvGet(ctx.DBKEY); ((row && row.value.customers) || []).forEach(c => { names[c.id] = [c.company, [c.first, c.last].filter(Boolean).join(' ')].filter(Boolean)[0] || c.id; }); } catch (e) { }
  const r2 = v => v == null ? null : Math.round(Number(v) * 100) / 100, n0 = v => v == null ? null : Number(v);
  sites.forEach(s => {
    s.customer_name = names[s.customer_id] || s.customer_id; s.intern = s.customer_id === INTERN;
    s.open_alerts = alerts.filter(a => a.site_id === s.id && !a.closed_at); s.outages = alerts.filter(a => a.site_id === s.id && a.kind === 'down').slice(0, 3);
    s.uptime30 = r2(s.uptime30); s.uptime7 = r2(s.uptime7); s.uptime1 = r2(s.uptime1); s.avg_ms1 = n0(s.avg_ms1); s.min_ms1 = n0(s.min_ms1); s.max_ms1 = n0(s.max_ms1); s.checks30 = Number(s.checks30);
    s.recent = recent.filter(c => c.site_id === s.id).map(c => ({ ok: c.ok, ms: c.ms, at: c.checked_at }));
  });
  return { sites, alerts: alerts.filter(a => !a.closed_at), mail: mailer.enabled(), public_url: /^https:\/\/[^\s"'<>]+$/.test(process.env.NX_PUBLIC_URL || '') ? process.env.NX_PUBLIC_URL : '', now: Date.now() };
}

/* ---------- Eingaben ---------- */
async function readSite(b, cur) {
  const o = {}; const name = clean(b.name, 120), url = clean(b.url, 300), domain = clean(b.domain, 120).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''), customer = clean(b.customer_id, 60);
  if (!name) throw new Error('Name fehlt'); if (!customer) throw new Error('Kunde fehlt');
  if (customer !== INTERN) { const row = await ctx.kvGet(ctx.DBKEY); if (!row || !(row.value.customers || []).some(c => c.id === customer)) throw new Error('Kunde unbekannt'); }
  await safeTarget(url);
  o.name = name; o.url = url; o.customer_id = customer; o.domain = domain; o.note = clean(b.note, 500); o.active = b.active !== false;
  const man = clean(b.domain_expires, 10); if (man && !/^\d{4}-\d{2}-\d{2}$/.test(man)) throw new Error('Datum ungültig (JJJJ-MM-TT)');
  o.domain_expires = man || null; o.manual = !!man;
  return o;
}
const idOf = p => { const m = p.match(/^\/api\/monitor\/sites\/(\d{1,12})$/); return m ? Number(m[1]) : null; };

async function handle(req, res, url, s) {
  const p = url.pathname, { send, readBody } = ctx;
  if (/^\/api\/monitor\/run(\/daily)?$/.test(p) && req.method === 'POST') {   /* Auslöser für den geplanten Job (Token) oder „Jetzt prüfen“ (Admin) */
    const tok = process.env.MONITOR_TOKEN || process.env.AMPLE_JOB_TOKEN || '', sent = String(req.headers['ample-job-token'] || req.headers['x-monitor-token'] || '');
    const okTok = tok.length >= 16 && ctx.safeEq(sent, tok);
    if (!okTok && s.role !== 'admin') return send(res, 403, { error: 'Nicht erlaubt' });
    const b = await readBody(req, 1e4), task = p.endsWith('/daily') || b.task === 'daily' ? 'daily' : 'checks';
    const out = await locked('monitor_' + task, 4 * 60 * 1000, task === 'daily' ? runDaily : runChecks);
    if (task === 'checks') await require('./support').notifyPending().catch(e => console.error('Support:', clean(e.message, 120)));
    return send(res, 200, Object.assign({ ok: true, task }, out));
  }
  if (s.role !== 'admin') return send(res, 403, { error: 'Nur Administratoren.' });
  if (p === '/api/monitor/testmail' && req.method === 'POST') {
    if (ctx.limited('monitor_testmail', 5, 36e5)) return send(res, 429, { error: 'Zu viele Test-Mails, bitte später erneut.' });
    ctx.hit('monitor_testmail');
    try { await mailer.send('NEXORA Monitoring: Test', 'Dies ist eine Test-Nachricht des Monitorings. Wenn sie ankommt, funktionieren die E-Mail-Warnungen.'); return send(res, 200, { ok: true }); }
    catch (e) { return send(res, 400, { error: clean(e.message, 120) }); }
  }
  if (p === '/api/monitor/overview' && req.method === 'GET') return send(res, 200, await overview());
  if (p === '/api/monitor/sites' && req.method === 'POST') {
    let o; try { o = await readSite(await readBody(req, 2e4)); } catch (e) { return send(res, 400, { error: e.message }); }
    const n = Number((await ctx.pool.query('select count(*) as n from monitor_sites')).rows[0].n); if (n >= 500) return send(res, 400, { error: 'Zu viele Webseiten' });
    const r = await ctx.pool.query('insert into monitor_sites(customer_id, name, url, domain, note, active, domain_expires, domain_expires_manual) values($1,$2,$3,$4,$5,$6,$7,$8) returning id', [o.customer_id, o.name, o.url, o.domain, o.note, o.active, o.domain_expires, o.manual]);
    const site = (await ctx.pool.query('select ' + SITE_COLS + ' from monitor_sites where id=$1', [r.rows[0].id])).rows[0]; checkOne(site).catch(() => { });
    return send(res, 200, { ok: true, id: r.rows[0].id });
  }
  const id = idOf(p);
  if (id && req.method === 'PUT') {
    let o; try { o = await readSite(await readBody(req, 2e4)); } catch (e) { return send(res, 400, { error: e.message }); }
    const r = await ctx.pool.query('update monitor_sites set customer_id=$2, name=$3, url=$4, domain=$5, note=$6, active=$7, domain_expires=case when $9 then $8::date else domain_expires end, domain_expires_manual=$9 where id=$1 returning id', [id, o.customer_id, o.name, o.url, o.domain, o.note, o.active, o.domain_expires, o.manual]);
    return r.rows[0] ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Nicht gefunden' });
  }
  if (id && req.method === 'DELETE') { const r = await ctx.pool.query('delete from monitor_sites where id=$1 returning id', [id]); return r.rows[0] ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Nicht gefunden' }); }
  if (id && req.method === 'GET') { const r = await ctx.pool.query('select checked_at, ok, status, ms, error from monitor_checks where site_id=$1 order by checked_at desc limit 100', [id]); return send(res, 200, { checks: r.rows }); }
  return send(res, 404, { error: 'Unbekannt' });
}
/* Eingebauter Zeitgeber als Rückfall, solange die App wach ist; der Ample-Job ruft denselben Lauf von außen auf. Sperre verhindert Doppelläufe. */
function start(c) {
  ctx = c;
  if (process.env.MONITOR_INTERNAL === 'off') return;
  const tick = () => locked('monitor_checks', 4 * 60 * 1000, runChecks).catch(e => console.error('Monitoring:', clean(e.message, 150)));
  const daily = () => locked('monitor_daily', 60 * 60 * 1000, runDailyIfDue).catch(e => console.error('Monitoring:', clean(e.message, 150)));
  setInterval(tick, 5 * 60 * 1000).unref(); setInterval(daily, 60 * 60 * 1000).unref(); setTimeout(tick, 20000).unref(); setTimeout(daily, 40000).unref();
}
async function runDailyIfDue() {
  const r = await ctx.pool.query("select coalesce(max(ssl_checked_at), 'epoch') as t from monitor_sites"), t = new Date(r.rows[0].t).getTime();
  if (Date.now() - t < 20 * 36e5) return { skipped: true }; return runDaily();
}
function init(c) { ctx = c; }
module.exports = { start, init, handle, safeTarget, privateIp, runChecks, runDaily, overview };
