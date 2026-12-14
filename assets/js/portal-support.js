(function () {
    'use strict';
    /* Kundenportal: Support-Anfragen stellen, Verlauf und Nachrichten, Status der eigenen Webseiten. Alle Daten kommen vom Server und nur für den angemeldeten Kunden. */
    const NX = window.NX, esc = NX.esc;
    const api = (url, method, body) => fetch(url, { method: method || 'GET', credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
        .then(r => r.json().catch(() => ({})).then(j => { if (!r.ok) throw new Error(j.error || 'Fehler ' + r.status); return j; }));
    const ST = { neu: ['Neu', 'm'], in_arbeit: ['In Arbeit', 'v'], wartet_auf_kunde: ['Wartet auf Ihre Antwort', 'k'], erledigt: ['Erledigt', 'v'] };
    const badge = s => '<span class="b ' + (ST[s] ? ST[s][1] : '') + '">' + esc(ST[s] ? ST[s][0] : s) + '</span>';
    const no = id => 'T-' + String(id).padStart(4, '0');
    const fmt = v => v ? new Date(v).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–';
    const fsize = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
    const OKEXT = /\.(png|jpe?g|webp|gif|pdf)$/i, MAXF = 5 * 1048576, NF = 3;
    const filesBox = (id) => `<div class="field"><label for="${id}">Screenshots / Dateien (optional)</label><input id="${id}" type="file" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.pdf"><small class="mut">Bis zu ${NF} Dateien, je höchstens 5 MB (Bilder oder PDF).</small></div>`;
    function checkFiles(inp) {
        const f = [...inp.files]; if (f.length > NF) return 'Bitte höchstens ' + NF + ' Dateien auswählen.';
        const bad = f.find(x => !OKEXT.test(x.name)); if (bad) return '„' + bad.name + '“ ist kein erlaubter Dateityp.';
        const big = f.find(x => x.size > MAXF); if (big) return '„' + big.name + '“ ist größer als 5 MB.'; return '';
    }
    async function upload(path, files) {
        for (const f of files) {
            const r = await fetch(path + '?name=' + encodeURIComponent(f.name), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: await f.arrayBuffer() });
            if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'Datei „' + f.name + '“ konnte nicht hochgeladen werden.'); }
        }
    }
    const fileLinks = m => m.files.length ? '<p class="nx-sp-files">' + m.files.map(f => '<a href="/api/support/files/' + esc(f.id) + '" download>' + esc(f.name) + '</a> <small class="mut">(' + fsize(f.size) + ')</small>').join(' · ') + '</p>' : '';

    function view(el, c) {
        el.innerHTML = '<h1>Support & Wartung</h1><div id="sp-root"><p class="mut">Wird geladen …</p></div>';
        const root = el.querySelector('#sp-root'); let sites = [];
        const siteCard = () => sites.length ? '<section class="card formcard" aria-labelledby="sp-sites"><h2 id="sp-sites">Meine Webseiten</h2>' + NX.table(['Webseite', 'Status', 'Zuletzt geprüft', 'SSL-Zertifikat bis', 'Domain bis'], sites.map(s => ({ id: '', cells: ['<strong>' + esc(s.name) + '</strong><br><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.url.replace(/^https?:\/\//, '')) + '</a>', s.last_ok === null || s.last_ok === undefined ? '<span class="b m">Noch nicht geprüft</span>' : s.last_ok ? '<span class="b v">Online</span>' : '<span class="b k">Störung</span>', s.last_checked_at ? fmt(s.last_checked_at) : '–', s.ssl_expires ? NX.date(s.ssl_expires) : '–', s.domain_expires ? NX.date(s.domain_expires) : '–'] }))) + '</section>' : '';
        async function list() {
            let tickets; try { [tickets, sites] = await Promise.all([api('/api/support/tickets').then(r => r.tickets), api('/api/support/sites').then(r => r.sites).catch(() => [])]); } catch (e) { root.innerHTML = '<p role="alert">' + esc(e.message) + '</p>'; return; }
            root.innerHTML = siteCard() + `<section class="card formcard" aria-labelledby="sp-list"><div class="acts" style="justify-content:space-between;flex-wrap:wrap"><h2 id="sp-list">Meine Anfragen</h2><button type="button" class="btn" id="sp-new">＋ Neue Anfrage</button></div>
              ${tickets.length ? NX.table(['Nr.', 'Betreff', 'Art', 'Status', 'Letzte Änderung'], tickets.map(t => ({ id: t.id, cells: [no(t.id), '<strong>' + esc(t.subject) + '</strong>', esc(t.type), badge(t.status) + (t.unread_customer ? ' <span class="b k">Neue Antwort</span>' : ''), fmt(t.updated_at)] })), true) : '<p class="mut">Noch keine Anfragen. Mit „Neue Anfrage“ melden Sie ein Problem oder einen Änderungswunsch.</p>'}</section>`;
            root.querySelector('#sp-new').onclick = () => form();
            root.onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr && tr.dataset.id) detail(Number(tr.dataset.id)); };
            root.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('tr[data-id]')) e.target.click(); };
        }
        function form() {
            root.innerHTML = `<form class="card formcard" novalidate aria-labelledby="sp-nt"><h2 id="sp-nt">Neue Anfrage</h2>
              <div class="row"><div class="field"><label for="sp-type">Art der Anfrage</label><select id="sp-type" name="type"><option value="Problem">Problem melden</option><option value="Änderung">Änderung wünschen</option><option value="Erweiterung">Erweiterung wünschen</option></select></div>
              <div class="field"><label for="sp-urg">Dringlichkeit</label><select id="sp-urg" name="urgency"><option value="niedrig">Niedrig</option><option value="normal" selected>Normal</option><option value="hoch">Hoch</option><option value="dringend">Dringend (Seite ist ausgefallen)</option></select></div></div>
              ${sites.length ? `<div class="field"><label for="sp-site">Betroffene Webseite</label><select id="sp-site" name="site_id"><option value="">Allgemein / keine bestimmte</option>${sites.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>` : ''}
              <div class="field"><label for="sp-sub">Betreff <span class="req">*</span></label><input id="sp-sub" name="subject" maxlength="150" required></div>
              <div class="field"><label for="sp-desc">Beschreibung <span class="req">*</span></label><textarea id="sp-desc" name="description" rows="6" maxlength="5000" required></textarea><small class="mut">Was ist passiert, wo (Seite/Adresse) und seit wann?</small></div>
              ${filesBox('sp-files')}<p class="err" id="sp-err" role="alert"></p><div class="acts"><button type="button" class="btn ghost" id="sp-cancel">Abbrechen</button><button type="submit" class="btn">Anfrage senden</button></div></form>`;
            const f = root.querySelector('form'), err = root.querySelector('#sp-err');
            root.querySelector('#sp-cancel').onclick = list;
            f.onsubmit = async e => {
                e.preventDefault(); err.textContent = ''; const d = Object.fromEntries(new FormData(f)), fi = f.querySelector('#sp-files'), fe = checkFiles(fi);
                if (!String(d.subject).trim() || !String(d.description).trim()) { err.textContent = 'Bitte Betreff und Beschreibung ausfüllen.'; return; } if (fe) { err.textContent = fe; return; }
                const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
                try { const r = await api('/api/support/tickets', 'POST', { type: d.type, urgency: d.urgency, site_id: d.site_id || null, subject: d.subject, description: d.description }); let warn = ''; try { await upload('/api/support/tickets/' + r.id + '/messages/' + r.message_id + '/files', [...fi.files]); } catch (ue) { warn = ' Hinweis: ' + ue.message; } NX.toast('Anfrage ' + no(r.id) + ' gesendet.' + warn); detail(r.id); }
                catch (ex) { err.textContent = ex.message; btn.disabled = false; }
            };
            f.querySelector('#sp-sub').focus();
        }
        async function detail(id) {
            let r; try { r = await api('/api/support/tickets/' + id); } catch (e) { root.innerHTML = '<p role="alert">' + esc(e.message) + '</p>'; return; }
            const t = r.ticket;
            root.innerHTML = `<section class="card formcard"><div class="acts" style="justify-content:space-between;flex-wrap:wrap"><button type="button" class="btn ghost sm" id="sp-back">← Alle Anfragen</button>${badge(t.status)}</div>
              <h2>${no(t.id)} · ${esc(t.subject)}</h2><p class="mut">${esc(t.type)} · Dringlichkeit: ${esc(t.urgency)} · Eröffnet am ${fmt(t.created_at)}</p>
              <div class="nx-sp-thread" role="log" aria-label="Verlauf">${r.messages.map(m => `<article class="card" style="margin:10px 0;padding:12px;${m.author_role === 'customer' ? '' : 'border-color:var(--accent,#8b5cf6)'}"><p class="mut" style="margin:0 0 6px"><strong>${m.author_role === 'customer' ? 'Sie' : esc(m.author_name || 'NEXORA Support')}</strong> · ${fmt(m.created_at)}</p><p style="white-space:pre-wrap;margin:0">${esc(m.body)}</p>${fileLinks(m)}</article>`).join('')}</div>
              <form novalidate aria-label="Antworten"><div class="field"><label for="sp-reply">${t.status === 'erledigt' ? 'Nachricht schreiben (öffnet die Anfrage erneut)' : 'Antwort schreiben'}</label><textarea id="sp-reply" rows="4" maxlength="5000"></textarea></div>${filesBox('sp-rf')}<p class="err" id="sp-err" role="alert"></p><div class="acts"><button type="submit" class="btn">Senden</button></div></form></section>`;
            root.querySelector('#sp-back').onclick = list;
            const f = root.querySelector('form'), err = root.querySelector('#sp-err');
            f.onsubmit = async e => {
                e.preventDefault(); err.textContent = ''; const body = f.querySelector('#sp-reply').value.trim(), fi = f.querySelector('#sp-rf'), fe = checkFiles(fi);
                if (!body) { err.textContent = 'Bitte eine Nachricht schreiben.'; return; } if (fe) { err.textContent = fe; return; }
                const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
                try { const m = await api('/api/support/tickets/' + id + '/messages', 'POST', { body }); let warn = ''; try { await upload('/api/support/tickets/' + id + '/messages/' + m.message_id + '/files', [...fi.files]); } catch (ue) { warn = ' Hinweis: ' + ue.message; } NX.toast('Nachricht gesendet.' + warn); detail(id); }
                catch (ex) { err.textContent = ex.message; btn.disabled = false; }
            };
        }
        list();
    }
    NX.supportPortal = { view };
})();
