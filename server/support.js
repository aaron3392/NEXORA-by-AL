'use strict';
/* Support: Kunden legen Anfragen im Portal an und schreiben mit uns; der Admin beantwortet sie.
   Zugriffsregeln gelten hier auf dem Server: Kunden sehen nur Anfragen mit ihrer eigenen Kunden-ID (aus der Sitzung),
   interne Notizen und deren Dateien sind für Kunden nie sichtbar. */
const crypto = require('crypto');
const mailer = require('./mailer');
const TYPES = ['Problem', 'Änderung', 'Erweiterung'], URG = ['niedrig', 'normal', 'hoch', 'dringend'], STATUS = ['neu', 'in_arbeit', 'wartet_auf_kunde', 'erledigt'];
const FILE_MAX = 5 * 1024 * 1024, FILES_PER_MSG = 3, FILES_TOTAL = 100 * 1024 * 1024, OPEN_MAX = 20;
const EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf' };
let ctx;
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
const oneLine = (v, n) => clean(v, n).replace(/\s+/g, ' ');
const magicOk = (ext, b) => ext === 'png' ? b.slice(0, 4).toString('hex') === '89504e47' : (ext === 'jpg' || ext === 'jpeg') ? b.slice(0, 3).toString('hex') === 'ffd8ff' : ext === 'gif' ? /^GIF8/.test(b.slice(0, 4).toString('latin1')) : ext === 'webp' ? b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP' : ext === 'pdf' ? b.slice(0, 4).toString('latin1') === '%PDF' : false;
const num = v => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2e9 ? n : null; };
const T_COLS = 't.id::int as id, t.customer_id, t.type, t.subject, t.urgency, t.status, t.site_id::int as site_id, t.created_at, t.updated_at, t.closed_at, t.unread_staff, t.unread_customer';
const staffOk = s => s && (s.role === 'admin' || (s.role === 'employee' && (s.perms || []).includes('projekte')));
async function custNames() { const m = {}; try { const row = await ctx.kvGet(ctx.DBKEY); ((row && row.value.customers) || []).forEach(c => { m[c.id] = [c.company, [c.first, c.last].filter(Boolean).join(' ')].filter(Boolean)[0] || c.id; }); } catch (e) { } return m; }
const staffName = s => String(s.name || 'NEXORA Support').slice(0, 80);

async function messagesOf(id, forCustomer) {
  const ms = (await ctx.pool.query('select id::int as id, author_role, author_name, body, internal, created_at from support_messages where ticket_id=$1' + (forCustomer ? ' and not internal' : '') + ' order by created_at, id', [id])).rows;
  const fs = (await ctx.pool.query('select f.id, f.message_id::int as message_id, f.name, f.size from support_files f join support_messages m on m.id = f.message_id where f.ticket_id=$1' + (forCustomer ? ' and not m.internal' : '') + ' order by f.created_at', [id])).rows;
  ms.forEach(m => { m.files = fs.filter(f => f.message_id === m.id).map(f => ({ id: f.id, name: f.name, size: Number(f.size) })); });
  return ms;
}
async function addMessage(t, role, name, body, internal) {
  const r = await ctx.pool.query('insert into support_messages(ticket_id, author_role, author_name, body, internal) values($1,$2,$3,$4,$5) returning id::int as id', [t, role, name, body, !!internal]);
  return r.rows[0].id;
}
async function saveFile(req, res, ticketId, mid, url) {
  const { send, readRaw } = ctx, name = oneLine(url.searchParams.get('name') || '', 120).replace(/[\\/"]/g, '_'), ext = (name.split('.').pop() || '').toLowerCase();
  if (!name || !EXT[ext]) return send(res, 400, { error: 'Erlaubt sind Bilder (PNG, JPG, WEBP, GIF) und PDF.' });
  const n = Number((await ctx.pool.query('select count(*) as n from support_files where message_id=$1', [mid])).rows[0].n); if (n >= FILES_PER_MSG) return send(res, 400, { error: 'Höchstens ' + FILES_PER_MSG + ' Dateien pro Nachricht.' });
  if (Number(req.headers['content-length']) > FILE_MAX) return send(res, 413, { error: 'Die Datei ist zu groß (höchstens 5 MB).' }, { Connection: 'close' });
  const buf = await readRaw(req, FILE_MAX); if (!buf.length) return send(res, 400, { error: 'Datei ist leer.' });
  if (!magicOk(ext, buf)) return send(res, 400, { error: 'Der Dateiinhalt passt nicht zur Endung.' });
  const tot = Number((await ctx.pool.query('select coalesce(sum(size),0) as t from support_files')).rows[0].t); if (tot + buf.length > FILES_TOTAL) return send(res, 507, { error: 'Speicherplatz für Support-Dateien ist voll.' });
  const id = crypto.randomBytes(12).toString('hex');
  await ctx.pool.query('insert into support_files(id, ticket_id, message_id, name, mime, size, data) values($1,$2,$3,$4,$5,$6,$7)', [id, ticketId, mid, name, EXT[ext], buf.length, buf]);
  return send(res, 200, { ok: true, id });
}

async function handle(req, res, url, s) {
  const p = url.pathname, { send, readBody } = ctx, m = req.method;
  const isCust = s.role === 'customer', isStaff = staffOk(s);
  if (!isCust && !isStaff) return send(res, s.role === 'none' ? 401 : 403, { error: 'Bitte anmelden.' });

  /* ---- Dateien (Kunde: nur eigene, nie aus internen Nachrichten) ---- */
  let x = p.match(/^\/api\/support\/files\/([a-f0-9]{24})$/);
  if (x && m === 'GET') {
    const r = (await ctx.pool.query('select f.name, f.mime, f.data, t.customer_id, mm.internal from support_files f join support_tickets t on t.id=f.ticket_id join support_messages mm on mm.id=f.message_id where f.id=$1', [x[1]])).rows[0];
    if (!r || (isCust && (r.customer_id !== s.uid || r.internal))) return send(res, 404, { error: 'Nicht gefunden' });
    res.writeHead(200, { 'Content-Type': r.mime, 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(r.name), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Content-Length': r.data.length }); return res.end(r.data);
  }

  /* ---------------- Kundenseite ---------------- */
  if (isCust && !/^\/api\/support\/admin\//.test(p)) {
    if (p === '/api/support/sites' && m === 'GET') {   /* nur die eigenen Webseiten, ohne interne Notizen */
      const r = await ctx.pool.query('select id::int as id, name, url, last_ok, last_checked_at, ssl_expires::text as ssl_expires, domain_expires::text as domain_expires from monitor_sites where customer_id=$1 and active order by lower(name)', [s.uid]);
      return send(res, 200, { sites: r.rows });
    }
    if (p === '/api/support/tickets' && m === 'GET') {
      const r = await ctx.pool.query('select ' + T_COLS + ' from support_tickets t where t.customer_id=$1 order by t.updated_at desc limit 200', [s.uid]);
      return send(res, 200, { tickets: r.rows.map(t => (delete t.unread_staff, t)) });
    }
    if (p === '/api/support/tickets' && m === 'POST') {
      if (ctx.limited('tk:' + s.uid, 5, 36e5)) return send(res, 429, { error: 'Zu viele Anfragen in kurzer Zeit. Bitte später erneut versuchen.' });
      const b = await readBody(req, 2e4), type = String(b.type), urg = URG.includes(b.urgency) ? b.urgency : 'normal', subject = oneLine(b.subject, 150), body = clean(b.description, 5000);
      if (!TYPES.includes(type) || !subject || !body) return send(res, 400, { error: 'Bitte Art, Betreff und Beschreibung angeben.' });
      const open = Number((await ctx.pool.query("select count(*) as n from support_tickets where customer_id=$1 and status <> 'erledigt'", [s.uid])).rows[0].n); if (open >= OPEN_MAX) return send(res, 400, { error: 'Es sind schon sehr viele Anfragen offen.' });
      let site = null; if (b.site_id) { site = num(b.site_id); const ok = site && (await ctx.pool.query('select 1 as x from monitor_sites where id=$1 and customer_id=$2', [site, s.uid])).rows[0]; if (!ok) return send(res, 400, { error: 'Webseite unbekannt.' }); }
      ctx.hit('tk:' + s.uid);
      const t = (await ctx.pool.query('insert into support_tickets(customer_id, type, subject, urgency, site_id) values($1,$2,$3,$4,$5) returning id::int as id', [s.uid, type, subject, urg, site])).rows[0].id;
      const mid = await addMessage(t, 'customer', '', body, false);
      return send(res, 200, { ok: true, id: t, message_id: mid });
    }
    x = p.match(/^\/api\/support\/tickets\/(\d{1,10})(\/messages(?:\/(\d{1,10})\/files)?)?$/);
    if (x) {
      const id = num(x[1]); const t = id && (await ctx.pool.query('select ' + T_COLS + ' from support_tickets t where t.id=$1 and t.customer_id=$2', [id, s.uid])).rows[0];
      if (!t) return send(res, 404, { error: 'Nicht gefunden' });
      if (!x[2] && m === 'GET') { if (t.unread_customer) await ctx.pool.query('update support_tickets set unread_customer=false where id=$1', [id]); delete t.unread_staff; return send(res, 200, { ticket: t, messages: await messagesOf(id, true) }); }
      if (x[2] === '/messages' && m === 'POST') {
        if (ctx.limited('tm:' + s.uid, 30, 36e5)) return send(res, 429, { error: 'Zu viele Nachrichten in kurzer Zeit.' });
        const b = await readBody(req, 2e4), body = clean(b.body, 5000); if (!body) return send(res, 400, { error: 'Nachricht fehlt.' });
        ctx.hit('tm:' + s.uid); const mid = await addMessage(id, 'customer', '', body, false);
        await ctx.pool.query("update support_tickets set updated_at=now(), unread_staff=true, notify_pending=true, status = case status when 'wartet_auf_kunde' then 'in_arbeit' when 'erledigt' then 'neu' else status end, closed_at = case when status='erledigt' then null else closed_at end where id=$1", [id]);
        return send(res, 200, { ok: true, message_id: mid });
      }
      if (x[3] && m === 'POST') {   /* Anhang zu einer eigenen Nachricht */
        const mid = num(x[3]), mm = mid && (await ctx.pool.query("select 1 as x from support_messages where id=$1 and ticket_id=$2 and author_role='customer'", [mid, id])).rows[0];
        if (!mm) return send(res, 404, { error: 'Nicht gefunden' }); return saveFile(req, res, id, mid, url);
      }
    }
    return send(res, 404, { error: 'Unbekannt' });
  }

  /* ---------------- Adminseite ---------------- */
  if (!isStaff || !/^\/api\/support\/admin\//.test(p)) return send(res, 404, { error: 'Unbekannt' });
  if (p === '/api/support/admin/tickets' && m === 'GET') {
    const q = url.searchParams, w = [], a = [];
    if (STATUS.includes(q.get('status'))) { a.push(q.get('status')); w.push('t.status=$' + a.length); } else if (q.get('status') === 'offen') w.push("t.status <> 'erledigt'");
    if (TYPES.includes(q.get('type'))) { a.push(q.get('type')); w.push('t.type=$' + a.length); }
    if (q.get('customer')) { a.push(clean(q.get('customer'), 60)); w.push('t.customer_id=$' + a.length); }
    if (q.get('q')) { a.push('%' + clean(q.get('q'), 80).replace(/[%_\\]/g, '\\$&') + '%'); w.push('(t.subject ilike $' + a.length + ' or exists (select 1 from support_messages mm where mm.ticket_id=t.id and mm.body ilike $' + a.length + '))'); }
    const rows = (await ctx.pool.query('select ' + T_COLS + ', (select count(*) from support_messages mm where mm.ticket_id=t.id)::int as msgs from support_tickets t' + (w.length ? ' where ' + w.join(' and ') : '') + " order by (t.status='erledigt'), t.unread_staff desc, t.updated_at desc limit 300", a)).rows, names = await custNames();
    const cnt = (await ctx.pool.query('select status, count(*)::int as n from support_tickets group by status')).rows;
    rows.forEach(t => { t.customer_name = names[t.customer_id] || t.customer_id; });
    return send(res, 200, { tickets: rows, counts: Object.fromEntries(cnt.map(c => [c.status, c.n])) });
  }
  x = p.match(/^\/api\/support\/admin\/tickets\/(\d{1,10})(\/messages(?:\/(\d{1,10})\/files)?)?$/);
  if (!x) return send(res, 404, { error: 'Unbekannt' });
  const id = num(x[1]), t = id && (await ctx.pool.query('select ' + T_COLS + ' from support_tickets t where t.id=$1', [id])).rows[0];
  if (!t) return send(res, 404, { error: 'Nicht gefunden' });
  if (!x[2] && m === 'GET') {
    if (t.unread_staff) await ctx.pool.query('update support_tickets set unread_staff=false where id=$1', [id]);
    t.customer_name = (await custNames())[t.customer_id] || t.customer_id;
    const site = t.site_id && (await ctx.pool.query('select name, url from monitor_sites where id=$1', [t.site_id])).rows[0]; t.site = site || null;
    return send(res, 200, { ticket: t, messages: await messagesOf(id, false) });
  }
  if (!x[2] && m === 'PUT') {
    const b = await readBody(req, 1e4), st = STATUS.includes(b.status) ? b.status : t.status, urg = URG.includes(b.urgency) ? b.urgency : t.urgency;
    await ctx.pool.query("update support_tickets set status=$2, urgency=$3, updated_at=now(), closed_at = case when $2='erledigt' then coalesce(closed_at, now()) else null end, unread_customer = unread_customer or ($2 <> status) where id=$1", [id, st, urg]);
    return send(res, 200, { ok: true });
  }
  if (x[2] === '/messages' && m === 'POST') {
    const b = await readBody(req, 2e4), body = clean(b.body, 5000), internal = !!b.internal; if (!body) return send(res, 400, { error: 'Nachricht fehlt.' });
    const mid = await addMessage(id, 'staff', staffName(s), body, internal);
    if (internal) await ctx.pool.query('update support_tickets set updated_at=now() where id=$1', [id]);
    else await ctx.pool.query("update support_tickets set updated_at=now(), unread_customer=true, status = case when status='neu' then 'in_arbeit' else status end where id=$1", [id]);
    return send(res, 200, { ok: true, message_id: mid });
  }
  if (x[3] && m === 'POST') {
    const mid = num(x[3]), mm = mid && (await ctx.pool.query("select 1 as x from support_messages where id=$1 and ticket_id=$2 and author_role='staff'", [mid, id])).rows[0];
    if (!mm) return send(res, 404, { error: 'Nicht gefunden' }); return saveFile(req, res, id, mid, url);
  }
  return send(res, 404, { error: 'Unbekannt' });
}

/* Eine Sammel-Mail an den Admin bei neuen Anfragen/Nachrichten (nur Betreff und Kunde, keine Inhalte). Läuft in der Admin-App. */
async function notifyPending() {
  const rows = (await ctx.pool.query('select t.id::int as id, t.customer_id, t.subject, t.type, t.urgency, t.created_at, t.updated_at from support_tickets t where t.notify_pending order by t.id limit 50')).rows;
  if (!rows.length) return { notified: 0 };
  if (mailer.enabled()) {
    const names = await custNames();
    const lines = rows.map(t => '• T-' + String(t.id).padStart(4, '0') + ' – ' + t.subject + ' (' + (names[t.customer_id] || t.customer_id) + ', ' + t.type + ', Dringlichkeit ' + t.urgency + ')');
    try { await mailer.send('Support: ' + rows.length + ' neue(r) Eintrag/Einträge', 'Neue Anfragen bzw. Nachrichten im Support:\n\n' + lines.join('\n') + '\n\nBitte im Adminbereich unter „Support“ ansehen.'); }
    catch (e) { console.error('Support-Mail:', clean(e.message, 120)); return { notified: 0, error: true }; }
  }
  await ctx.pool.query('update support_tickets set notify_pending=false where id = any($1::int[])', ['{' + rows.map(r => r.id).join(',') + '}']);
  return { notified: rows.length };
}
function start(c) { ctx = c; setInterval(() => notifyPending().catch(e => console.error('Support:', clean(e.message, 150))), 2 * 60 * 1000).unref(); }
function init(c) { ctx = c; }
module.exports = { start, init, handle, notifyPending, magicOk };
