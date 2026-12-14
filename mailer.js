'use strict';
/* Mailversand über einen austauschbaren Anbieter per HTTPS-Schnittstelle.
   Standard ist FormSubmit: Empfänger ist die E-Mail-Adresse, die im Adminbereich unter Einstellungen → Unternehmensdaten
   (bzw. FormSubmit-Adresse) eingetragen ist; es braucht keine Umgebungsvariablen. Optional überschreiben:
   MAIL_PROVIDER (formsubmit | brevo | none; Standard formsubmit), ALERT_TO (feste Empfänger, kommagetrennt),
   nur für brevo zusätzlich MAIL_API_KEY, MAIL_FROM, MAIL_FROM_NAME.
   Ohne Empfänger wird nichts versendet; die Warnungen erscheinen dann nur im Adminbereich. */
const https = require('https');
let ctx = null, adminTo = '';
const MAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
async function reload() {
  if (!ctx) return;
  try { const row = await ctx.kvGet(ctx.DBKEY), st = (row && row.value && row.value.settings) || {}; const a = String(st.email || st.formsubmit || '').trim(); adminTo = MAIL_RE.test(a) && a.length <= 200 ? a : ''; } catch (e) { }
}
function init(c) { ctx = c; reload(); setInterval(reload, 60 * 1000).unref(); }
const cfg = () => ({ provider: String(process.env.MAIL_PROVIDER || 'formsubmit').toLowerCase(), key: process.env.MAIL_API_KEY || '', from: process.env.MAIL_FROM || '', fromName: process.env.MAIL_FROM_NAME || 'NEXORA by AL', to: (process.env.ALERT_TO ? String(process.env.ALERT_TO).split(',').map(s => s.trim()).filter(Boolean) : (adminTo ? [adminTo] : [])) });
const needs = { formsubmit: c => c.to.length > 0, brevo: c => !!(c.key && c.from && c.to.length) };
const enabled = () => { const c = cfg(), f = needs[c.provider]; return !!(f && f(c)); };
/* FormSubmit: leitet eine Formular-Nachricht an die Empfänger-Adresse weiter (nur an dich selbst, nicht an Kunden). Beim allerersten Versand schickt FormSubmit eine Bestätigungs-Mail an die Adresse, die einmal bestätigt werden muss. */
const providers = {
  formsubmit: (c, to, subject, text) => post('formsubmit.co', '/ajax/' + encodeURIComponent(to[0]), { Origin: String(process.env.NX_PUBLIC_URL || 'https://formsubmit.co').replace(/\/$/, ''), Referer: String(process.env.NX_PUBLIC_URL || 'https://formsubmit.co').replace(/\/$/, '') + '/' }, { _subject: subject, _captcha: 'false', _template: 'box', name: c.fromName, message: text }),
  brevo: (c, to, subject, text) => post('api.brevo.com', '/v3/smtp/email', { 'api-key': c.key }, { sender: { email: c.from, name: c.fromName }, to: to.map(email => ({ email })), subject, textContent: text })
};
function post(host, path, headers, body) {
  return new Promise((ok, no) => {
    const data = JSON.stringify(body);
    const req = https.request({ host, path, method: 'POST', timeout: 15000, headers: Object.assign({ 'Content-Type': 'application/json', 'Accept': 'application/json', 'Content-Length': Buffer.byteLength(data) }, headers) }, res => {
      res.resume(); res.on('end', () => res.statusCode >= 200 && res.statusCode < 300 ? ok() : no(new Error('Mailanbieter antwortet mit ' + res.statusCode)));
    });
    req.on('timeout', () => req.destroy(new Error('Zeitüberschreitung beim Mailversand'))); req.on('error', no); req.end(data);
  });
}
/* Wirft bei Fehlern; Schlüssel und Empfänger stehen nie in der Fehlermeldung. */
async function send(subject, text, to) {
  await reload(); const c = cfg(); if (!enabled()) throw new Error('Mailversand nicht eingerichtet');
  const f = providers[c.provider]; if (!f) throw new Error('Unbekannter Mailanbieter');
  await f(c, to && to.length ? to : c.to, subject, text);
}
module.exports = { init, send, enabled };
