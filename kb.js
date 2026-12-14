'use strict';
/* Wissensdatenbank: intern für Administratoren/Mitarbeiter; einzelne Artikel können für Kunden freigegeben werden (Portal „Hilfe“).
   Kunden sehen nur freigegebene Artikel, die allgemein sind oder zu ihnen gehören – nie Vorlagen oder fremde Kundenartikel. */
const KINDS = ['Anleitung', 'Lösung', 'Vorlage'], MAX_ARTICLES = 2000;
let ctx;
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
const one = (v, n) => clean(v, n).replace(/\s+/g, ' ');
const num = v => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2e9 ? n : null; };
const staffOk = s => s && (s.role === 'admin' || (s.role === 'employee' && (s.perms || []).includes('projekte')));
const LIST = 'id::int as id, title, kind, category, tags, customer_id, visible_to_customers, author, updated_at';
const like = v => '%' + one(v, 80).replace(/[%_\\]/g, '\\$&') + '%';
async function names() { const m = {}; try { const row = await ctx.kvGet(ctx.DBKEY); ((row && row.value.customers) || []).forEach(c => { m[c.id] = [c.company, [c.first, c.last].filter(Boolean).join(' ')].filter(Boolean)[0] || c.id; }); } catch (e) { } return m; }
async function readArticle(b) {
  const o = { title: one(b.title, 150), kind: String(b.kind), category: one(b.category, 60), tags: one(b.tags, 200), body: clean(b.body, 20000), customer_id: clean(b.customer_id, 60) || null, visible: !!b.visible_to_customers };
  if (!o.title || !o.body) throw new Error('Titel und Text fehlen');
  if (!KINDS.includes(o.kind)) throw new Error('Art ungültig');
  if (o.customer_id) { const row = await ctx.kvGet(ctx.DBKEY); if (!row || !(row.value.customers || []).some(c => c.id === o.customer_id)) throw new Error('Kunde unbekannt'); }
  if (o.kind === 'Vorlage') o.visible = false;
  return o;
}
async function handle(req, res, url, s) {
  const p = url.pathname, { send, readBody } = ctx, m = req.method, isStaff = staffOk(s), isCust = s.role === 'customer';
  if (!isStaff && !isCust) return send(res, s.role === 'none' ? 401 : 403, { error: 'Bitte anmelden.' });
  const q = url.searchParams;

  /* ---- Kunden: nur freigegebene Artikel (allgemein oder eigene) ---- */
  if (isCust && !/^\/api\/kb\/admin\//.test(p)) {
    if (p === '/api/kb/articles' && m === 'GET') {
      const a = [s.uid]; let w = "visible_to_customers and kind <> 'Vorlage' and (customer_id is null or customer_id = $1)";
      if (q.get('q')) { a.push(like(q.get('q'))); w += ' and (title ilike $2 or body ilike $2 or tags ilike $2 or category ilike $2)'; }
      const r = await ctx.pool.query('select id::int as id, title, kind, category, tags, updated_at from kb_articles where ' + w + ' order by category, lower(title) limit 300', a);
      return send(res, 200, { articles: r.rows });
    }
    const x = p.match(/^\/api\/kb\/articles\/(\d{1,10})$/);
    if (x && m === 'GET') {
      const r = (await ctx.pool.query("select id::int as id, title, kind, category, tags, body, updated_at from kb_articles where id=$1 and visible_to_customers and kind <> 'Vorlage' and (customer_id is null or customer_id=$2)", [num(x[1]), s.uid])).rows[0];
      return r ? send(res, 200, { article: r }) : send(res, 404, { error: 'Nicht gefunden' });
    }
    return send(res, 404, { error: 'Unbekannt' });
  }

  /* ---- Mitarbeiter/Admin ---- */
  if (!isStaff || !/^\/api\/kb\/admin\//.test(p)) return send(res, 404, { error: 'Unbekannt' });
  if (p === '/api/kb/admin/articles' && m === 'GET') {
    const w = [], a = [];
    if (KINDS.includes(q.get('kind'))) { a.push(q.get('kind')); w.push('kind=$' + a.length); }
    if (q.get('category')) { a.push(one(q.get('category'), 60)); w.push('category=$' + a.length); }
    if (q.get('customer') === '-') w.push('customer_id is null'); else if (q.get('customer')) { a.push(clean(q.get('customer'), 60)); w.push('customer_id=$' + a.length); }
    if (q.get('q')) { a.push(like(q.get('q'))); w.push('(title ilike $' + a.length + ' or body ilike $' + a.length + ' or tags ilike $' + a.length + ')'); }
    const rows = (await ctx.pool.query('select ' + LIST + ' from kb_articles' + (w.length ? ' where ' + w.join(' and ') : '') + ' order by lower(category), lower(title) limit 500', a)).rows, n = await names();
    rows.forEach(r => { r.customer_name = r.customer_id ? (n[r.customer_id] || r.customer_id) : ''; });
    const cats = (await ctx.pool.query("select distinct category from kb_articles where category <> '' order by category")).rows.map(r => r.category);
    return send(res, 200, { articles: rows, categories: cats });
  }
  if (p === '/api/kb/admin/templates' && m === 'GET') {   /* Vorlagen zum Einfügen in Support-Antworten */
    const r = await ctx.pool.query("select id::int as id, title, body from kb_articles where kind='Vorlage' and (customer_id is null or customer_id = $1) order by lower(title) limit 200", [clean(q.get('customer'), 60) || '']);
    return send(res, 200, { templates: r.rows });
  }
  if (p === '/api/kb/admin/articles' && m === 'POST') {
    let o; try { o = await readArticle(await readBody(req, 5e4)); } catch (e) { return send(res, 400, { error: e.message }); }
    if (Number((await ctx.pool.query('select count(*) as n from kb_articles')).rows[0].n) >= MAX_ARTICLES) return send(res, 400, { error: 'Zu viele Artikel' });
    const r = await ctx.pool.query('insert into kb_articles(title, kind, category, tags, body, customer_id, visible_to_customers, author) values($1,$2,$3,$4,$5,$6,$7,$8) returning id::int as id', [o.title, o.kind, o.category, o.tags, o.body, o.customer_id, o.visible, String(s.name || s.uid || '').slice(0, 80)]);
    return send(res, 200, { ok: true, id: r.rows[0].id });
  }
  const x = p.match(/^\/api\/kb\/admin\/articles\/(\d{1,10})$/), id = x && num(x[1]);
  if (x && m === 'GET') { const r = (await ctx.pool.query('select ' + LIST + ', body from kb_articles where id=$1', [id])).rows[0]; return r ? send(res, 200, { article: r }) : send(res, 404, { error: 'Nicht gefunden' }); }
  if (x && m === 'PUT') {
    let o; try { o = await readArticle(await readBody(req, 5e4)); } catch (e) { return send(res, 400, { error: e.message }); }
    const r = await ctx.pool.query('update kb_articles set title=$2, kind=$3, category=$4, tags=$5, body=$6, customer_id=$7, visible_to_customers=$8, updated_at=now() where id=$1 returning id::int as id', [id, o.title, o.kind, o.category, o.tags, o.body, o.customer_id, o.visible]);
    return r.rows[0] ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Nicht gefunden' });
  }
  if (x && m === 'DELETE') {
    if (s.role !== 'admin') return send(res, 403, { error: 'Nur Administratoren dürfen löschen.' });
    const r = await ctx.pool.query('delete from kb_articles where id=$1 returning id', [id]); return r.rows[0] ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Nicht gefunden' });
  }
  return send(res, 404, { error: 'Unbekannt' });
}
function init(c) { ctx = c; }
module.exports = { init, handle };
