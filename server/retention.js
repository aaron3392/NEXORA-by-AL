'use strict';
/* Datenschutz: Wird ein Kundenkonto endgültig gelöscht (nach der 30-Tage-Frist), verschwinden auch
   seine Support-Anfragen (samt Nachrichten und Anhängen), Leistungen/Zugangshinweise, überwachten Webseiten
   (samt Prüfverlauf und Meldungen) und kundenbezogenen Wissensartikel. Allgemeine Artikel bleiben.
   Läuft täglich in der Admin-App. Sicherheitsbremse: ohne lesbaren Kundenbestand wird nichts gelöscht. */
let ctx;
function init(c) { ctx = c; }

async function cleanup() {
  const row = await ctx.kvGet(ctx.DBKEY);
  if (!row || !row.value || !Array.isArray(row.value.customers)) return { skipped: true };
  const ids = row.value.customers.map(c => String(c.id));
  const q = (sql) => ctx.pool.query(sql, [JSON.stringify(ids)]).then(r => r.rowCount || 0);
  const out = {
    tickets: await q('delete from support_tickets where customer_id not in (select jsonb_array_elements_text($1::jsonb))'),
    services: await q('delete from customer_services where customer_id not in (select jsonb_array_elements_text($1::jsonb))'),
    sites: await q("delete from monitor_sites where customer_id <> 'intern' and customer_id not in (select jsonb_array_elements_text($1::jsonb))"),
    articles: await q('delete from kb_articles where customer_id is not null and customer_id not in (select jsonb_array_elements_text($1::jsonb))')
  };
  const n = out.tickets + out.services + out.sites + out.articles;
  if (n) console.log('Aufräumen gelöschter Kunden: ' + JSON.stringify(out));
  return out;
}
module.exports = { init, cleanup };
