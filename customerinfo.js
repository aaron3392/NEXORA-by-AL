'use strict';
/* Kundenübersicht (nur Admin-App, nur Administratoren): je Kunde Webseiten (Monitoring), Leistungen mit Ablaufdatum, offene Support-Anfragen.
   Zugangsdaten werden NICHT gespeichert – nur Hinweise, wo sie liegen. Erinnerungen vor Ablauf bei 30 und 7 Tagen (Mail, falls eingerichtet). */
const mailer = require('./mailer');
const KINDS = ['Webseite', 'Domain', 'Hosting', 'Zertifikat', 'Wartung', 'Sonstiges'];
let ctx;
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const num = v => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2e9 ? n : null; };
const dayDiff = iso => iso ? Math.floor((new Date(iso + 'T00:00:00Z').getTime() - Date.now()) / 864e5) : null;
const COLS = 'id::int as id, customer_id, site_id::int as site_id, kind, name, provider, url, expires_on::text as expires_on, auto_renew, login_url, login_user, secret_location, note, reminded_level, created_at, updated_at';
async function names() { const m = {}; try { const row = await ctx.kvGet(ctx.DBKEY); ((row && row.value.customers) || []).forEach(c => { m[c.id] = [c.company, [c.first, c.last].filter(Boolean).join(' ')].filter(Boolean)[0] || c.id; }); } catch (e) { } return m; }
async function customerExists(id) { const row = await ctx.kvGet(ctx.DBKEY); return !!(row && (row.value.customers || []).some(c => c.id === id)); }
const urlOk = v => !v || /^https?:\/\/[^\s]+$/i.test(v);
async function readService(b) {
  const o = { customer_id: clean(b.customer_id, 60), kind: String(b.kind), name: clean(b.name, 120), provider: clean(b.provider, 120), url: clean(b.url, 300), login_url: clean(b.login_url, 300), login_user: clean(b.login_user, 120), secret_location: clean(b.secret_location, 200), note: clean(b.note, 1000), auto_renew: !!b.auto_renew };
  if (!KINDS.includes(o.kind)) throw new Error('Art ungültig'); if (!o.name) throw new Error('Name fehlt');
  if (!(await customerExists(o.customer_id))) throw new Error('Kunde unbekannt');
  if (!urlOk(o.url) || !urlOk(o.login_url)) throw new Error('Adresse muss mit http:// oder https:// beginnen');
  const e = clean(b.expires_on, 10); if (e && !/^\d{4}-\d{2}-\d{2}$/.test(e)) throw new Error('Datum ungültig (JJJJ-MM-TT)'); o.expires_on = e || null;
  o.site_id = null; if (b.site_id) { o.site_id = num(b.site_id); const ok = o.site_id && (await ctx.pool.query('select 1 as x from monitor_sites where id=$1 and customer_id=$2', [o.site_id, o.customer_id])).rows[0]; if (!ok) throw new Error('Webseite gehört nicht zu diesem Kunden'); }
  return o;
}
async function handle(req, res, url, s) {
  const p = url.pathname, { send, readBody } = ctx, m = req.method;
  if (s.role !== 'admin') return send(res, s.role === 'none' ? 401 : 403, { error: 'Nur Administratoren.' });
  if (p === '/api/service/overview' && m === 'GET') {
    const n = await names(), out = {};
    const get = id => out[id] || (out[id] = { customer_id: id, customer_name: n[id] || id, sites: 0, down: 0, services: 0, tickets_open: 0, next_expiry: null, next_label: '' });
    (await ctx.pool.query('select customer_id, count(*)::int as n, count(*) filter (where last_ok = false)::int as down from monitor_sites where active group by customer_id')).rows.forEach(r => { const o = get(r.customer_id); o.sites = r.n; o.down = r.down; });
    (await ctx.pool.query('select customer_id, count(*)::int as n from customer_services group by customer_id')).rows.forEach(r => { get(r.customer_id).services = r.n; });
    (await ctx.pool.query("select customer_id, count(*)::int as n from support_tickets where status <> 'erledigt' group by customer_id")).rows.forEach(r => { get(r.customer_id).tickets_open = r.n; });
    const exp = [];
    (await ctx.pool.query('select customer_id, name, kind, expires_on::text as d from customer_services where expires_on is not null')).rows.forEach(r => exp.push({ c: r.customer_id, d: r.d, l: r.kind + ': ' + r.name }));
    (await ctx.pool.query('select customer_id, name, ssl_expires::text as ssl, domain_expires::text as dom from monitor_sites where active')).rows.forEach(r => { if (r.ssl) exp.push({ c: r.customer_id, d: r.ssl, l: 'SSL-Zertifikat: ' + r.name }); if (r.dom) exp.push({ c: r.customer_id, d: r.dom, l: 'Domain: ' + r.name }); });
    exp.sort((a, b) => a.d < b.d ? -1 : 1).forEach(e => { const o = get(e.c); if (!o.next_expiry) { o.next_expiry = e.d; o.next_label = e.l; } });
    const upcoming = exp.filter(e => dayDiff(e.d) <= 60).slice(0, 30).map(e => ({ customer_id: e.c, customer_name: n[e.c] || e.c, date: e.d, label: e.l, days: dayDiff(e.d) }));
    return send(res, 200, { customers: Object.values(out), upcoming });
  }
  let x = p.match(/^\/api\/service\/customer\/([^/]{1,60})$/);
  if (x && m === 'GET') {
    const cid = decodeURIComponent(x[1]);
    const services = (await ctx.pool.query('select ' + COLS + ' from customer_services where customer_id=$1 order by (expires_on is null), expires_on, id', [cid])).rows;
    const sites = (await ctx.pool.query('select id::int as id, name, url, active, last_ok, last_checked_at, ssl_expires::text as ssl_expires, domain_expires::text as domain_expires from monitor_sites where customer_id=$1 order by lower(name)', [cid])).rows;
    const tickets = (await ctx.pool.query("select id::int as id, subject, status, type, updated_at from support_tickets where customer_id=$1 and status <> 'erledigt' order by updated_at desc limit 10", [cid])).rows;
    return send(res, 200, { services, sites, tickets });
  }
  if (p === '/api/service' && m === 'POST') {
    let o; try { o = await readService(await readBody(req, 2e4)); } catch (e) { return send(res, 400, { error: e.message }); }
    if (Number((await ctx.pool.query('select count(*) as n from customer_services where customer_id=$1', [o.customer_id])).rows[0].n) >= 100) return send(res, 400, { error: 'Zu viele Einträge für diesen Kunden' });
    const r = await ctx.pool.query('insert into customer_services(customer_id, site_id, kind, name, provider, url, expires_on, auto_renew, login_url, login_user, secret_location, note) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id::int as id', [o.customer_id, o.site_id, o.kind, o.name, o.provider, o.url, o.expires_on, o.auto_renew, o.login_url, o.login_user, o.secret_location, o.note]);
    return send(res, 200, { ok: true, id: r.rows[0].id });
  }
  x = p.match(/^\/api\/service\/(\d{1,10})$/);
  if (x && m === 'PUT') {
    let o; try { o = await readService(await readBody(req, 2e4)); } catch (e) { return send(res, 400, { error: e.message }); }
    const r = await ctx.pool.query("update customer_services set customer_id=$2, site_id=$3, kind=$4, name=$5, provider=$6, url=$7, auto_renew=$9, login_url=$10, login_user=$11, secret_location=$12, note=$13, updated_at=now(), reminded_level = case when expires_on is distinct from $8::date then null else reminded_level end, expires_on=$8::date where id=$1 returning id::int as id", [Number(x[1]), o.customer_id, o.site_id, o.kind, o.name, o.provider, o.url, o.expires_on, o.auto_renew, o.login_url, o.login_user, o.secret_location, o.note]);
    return r.rows[0] ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Nicht gefunden' });
  }
  if (x && m === 'DELETE') { const r = await ctx.pool.query('delete from customer_services where id=$1 returning id', [Number(x[1])]); return r.rows[0] ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Nicht gefunden' }); }
  return send(res, 404, { error: 'Unbekannt' });
}
/* Erinnerungen: bei ≤30 und ≤7 Tagen je einmal; wird das Datum verlängert, beginnt es von vorn (reminded_level zurücksetzen). */
async function remindDue() {
  const rows = (await ctx.pool.query('select ' + COLS + ' from customer_services where expires_on is not null')).rows, n = await names(), due = [];
  for (const r of rows) {
    const d = dayDiff(r.expires_on), lvl = d === null ? null : d <= 7 ? 7 : d <= 30 ? 30 : null;
    if (lvl === null) { if (r.reminded_level !== null) await ctx.pool.query('update customer_services set reminded_level=null where id=$1', [r.id]); continue; }
    if (r.reminded_level === null || lvl < r.reminded_level) due.push({ r, lvl, d });
  }
  if (!due.length) return { reminded: 0 };
  if (mailer.enabled()) {
    const lines = due.map(({ r, d }) => '• ' + r.kind + ' „' + r.name + '“ (' + (n[r.customer_id] || r.customer_id) + '): ' + (d < 0 ? 'seit ' + (-d) + ' Tag(en) abgelaufen' : 'läuft in ' + d + ' Tag(en) ab') + ' – ' + r.expires_on + (r.auto_renew ? ' (verlängert sich automatisch)' : '') + (r.provider ? ' · Anbieter: ' + r.provider : ''));
    try { await mailer.send('Erinnerung: ' + due.length + ' Ablauf/Abläufe', 'Anstehende Abläufe:\n\n' + lines.join('\n') + '\n\nDetails im Adminbereich unter „Kundenübersicht“.'); }
    catch (e) { console.error('Erinnerung-Mail:', clean(e.message, 120)); return { reminded: 0, error: true }; }
  }
  for (const { r, lvl } of due) await ctx.pool.query('update customer_services set reminded_level=$2 where id=$1', [r.id, lvl]);
  return { reminded: due.length };
}
function init(c) { ctx = c; }
module.exports = { init, handle, remindDue };
