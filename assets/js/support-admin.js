(function () {
    'use strict';
    /* Adminseite „Support“: Anfragen der Kunden filtern, beantworten, Status ändern, interne Notizen (für Kunden unsichtbar). */
    const NX = window.NX, esc = NX.esc;
    const api = (url, method, body) => fetch(url, { method: method || 'GET', credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
        .then(r => r.json().catch(() => ({})).then(j => { if (!r.ok) throw new Error(j.error || 'Fehler ' + r.status); return j; }));
    const ST = { neu: ['Neu', 'm'], in_arbeit: ['In Arbeit', 'v'], wartet_auf_kunde: ['Wartet auf Kunde', 'k'], erledigt: ['Erledigt', 'v'] }, URG = { niedrig: 'Niedrig', normal: 'Normal', hoch: 'Hoch', dringend: 'Dringend' };
    const badge = s => '<span class="b ' + (ST[s] ? ST[s][1] : '') + '">' + esc(ST[s] ? ST[s][0] : s) + '</span>';
    const urg = u => '<span class="b ' + (u === 'dringend' ? 'k' : u === 'hoch' ? 'm' : '') + '">' + esc(URG[u] || u) + '</span>';
    const no = id => 'T-' + String(id).padStart(4, '0');
    const fmt = v => v ? new Date(v).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–';
    const fsize = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
    const OKEXT = /\.(png|jpe?g|webp|gif|pdf)$/i, MAXF = 5 * 1048576, NF = 3;
    const opt = (o, cur) => Object.keys(o).map(k => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(Array.isArray(o[k]) ? o[k][0] : o[k])}</option>`).join('');
    async function upload(path, files) {
        for (const f of files) {
            const r = await fetch(path + '?name=' + encodeURIComponent(f.name), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: await f.arrayBuffer() });
            if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'Datei „' + f.name + '“ konnte nicht hochgeladen werden.'); }
        }
    }
    function checkFiles(inp) { const f = [...inp.files]; if (f.length > NF) return 'Höchstens ' + NF + ' Dateien.'; const b = f.find(x => !OKEXT.test(x.name)); if (b) return '„' + b.name + '“: Dateityp nicht erlaubt.'; const g = f.find(x => x.size > MAXF); return g ? '„' + g.name + '“ ist größer als 5 MB.' : ''; }

    function ticketModal(id, done) {
        const m = NX.modal('Anfrage ' + no(id), '<p class="mut">Wird geladen …</p>', { wide: true, onClose: done });
        const load = () => api('/api/support/admin/tickets/' + id).then(r => {
            const t = r.ticket;
            m.body.innerHTML = `<h3 style="margin-top:0">${esc(t.subject)}</h3>
              <p class="mut">${esc(t.customer_name)} · ${esc(t.type)} · eröffnet ${fmt(t.created_at)}${t.site ? ' · Webseite: ' + esc(t.site.name) : ''}</p>
              <div class="nx-sp-thread" role="log" aria-label="Verlauf">${r.messages.map(x => `<article class="card" style="margin:8px 0;padding:12px;${x.internal ? 'border-style:dashed;border-color:#d4a017' : x.author_role === 'staff' ? 'border-color:var(--accent,#8b5cf6)' : ''}"><p class="mut" style="margin:0 0 6px"><strong>${x.internal ? 'Interne Notiz (für Kunden unsichtbar)' : x.author_role === 'customer' ? esc(t.customer_name) : esc(x.author_name || 'Support')}</strong> · ${fmt(x.created_at)}</p><p style="white-space:pre-wrap;margin:0">${esc(x.body)}</p>${x.files.length ? '<p>' + x.files.map(f => '<a href="/api/support/files/' + esc(f.id) + '" download>' + esc(f.name) + '</a> <small class="mut">(' + fsize(f.size) + ')</small>').join(' · ') + '</p>' : ''}</article>`).join('')}</div>
              <form novalidate aria-label="Antworten"><div class="row"><div class="field"><label for="ts">Status</label><select id="ts">${opt(ST, t.status)}</select></div><div class="field"><label for="tu">Dringlichkeit</label><select id="tu">${opt(URG, t.urgency)}</select></div></div>
              <div class="field" id="tpl-box" style="display:none"><label for="tpl">Vorlage einfügen</label><select id="tpl"><option value="">– Vorlage wählen –</option></select></div>
              <div class="field"><label for="tb">Nachricht</label><textarea id="tb" rows="4" maxlength="5000"></textarea></div>
              <div class="field"><label><input type="checkbox" id="ti"> Interne Notiz (der Kunde sieht sie nie)</label></div>
              <div class="field"><label for="tf">Dateien (optional, bis ${NF} je 5 MB)</label><input id="tf" type="file" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.pdf"></div>
              <p class="err" id="te" role="alert"></p><div class="acts"><button type="button" class="btn ghost" data-c>Schließen</button><button type="submit" class="btn">Speichern / Senden</button></div></form>`;
            const f = m.body.querySelector('form'), err = f.querySelector('#te'); f.querySelector('[data-c]').onclick = m.close;
            api('/api/kb/admin/templates?customer=' + encodeURIComponent(t.customer_id)).then(r => { if (!r.templates.length) return; const sel = f.querySelector('#tpl'); r.templates.forEach(x => { const o = document.createElement('option'); o.value = x.id; o.textContent = x.title; sel.appendChild(o); }); f.querySelector('#tpl-box').style.display = ''; sel.onchange = () => { const x = r.templates.find(y => String(y.id) === sel.value), ta = f.querySelector('#tb'); if (x) { ta.value = (ta.value ? ta.value + '\n\n' : '') + x.body; ta.focus(); } sel.value = ''; }; }).catch(() => { });
            f.onsubmit = async e => {
                e.preventDefault(); err.textContent = ''; const body = f.querySelector('#tb').value.trim(), fi = f.querySelector('#tf'), internal = f.querySelector('#ti').checked, st = f.querySelector('#ts').value, ug = f.querySelector('#tu').value, fe = checkFiles(fi);
                if (fe) { err.textContent = fe; return; } if (fi.files.length && !body) { err.textContent = 'Dateien brauchen eine Nachricht.'; return; }
                const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
                try {
                    if (body) { const r = await api('/api/support/admin/tickets/' + id + '/messages', 'POST', { body, internal }); if (fi.files.length) await upload('/api/support/admin/tickets/' + id + '/messages/' + r.message_id + '/files', [...fi.files]); }
                    if (st !== t.status || ug !== t.urgency) await api('/api/support/admin/tickets/' + id, 'PUT', { status: st, urgency: ug });
                    NX.toast('Gespeichert.'); load();
                } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
            };
        }).catch(e => { m.body.innerHTML = '<p role="alert">' + esc(e.message) + '</p>'; });
        load();
    }

    function view(el) {
        el.innerHTML = '<h1>Support</h1><div id="sa"></div>'; const box = el.querySelector('#sa'); const F = { status: 'offen', type: '', customer: '', q: '' }; let timer = 0, typing = 0;
        const load = () => {
            const qs = Object.entries(F).filter(e => e[1]).map(e => e[0] + '=' + encodeURIComponent(e[1])).join('&');
            return api('/api/support/admin/tickets' + (qs ? '?' + qs : '')).then(r => draw(r)).catch(e => { box.innerHTML = '<p role="alert">' + esc(e.message) + '</p>'; });
        };
        const custs = () => NX.db.customers.filter(c => c.role !== 'Mitarbeiter');
        const draw = r => {
            const keep = document.activeElement && document.activeElement.id === 'sf-q' ? document.activeElement.selectionStart : null, cn = r.counts || {};
            box.innerHTML = `<div class="acts" style="flex-wrap:wrap;gap:8px" role="search"><div class="field" style="min-width:140px"><label for="sf-s">Status</label><select id="sf-s"><option value="">Alle</option><option value="offen"${F.status === 'offen' ? ' selected' : ''}>Alle offenen</option>${opt(ST, F.status)}</select></div>
              <div class="field" style="min-width:140px"><label for="sf-t">Art</label><select id="sf-t"><option value="">Alle</option>${['Problem', 'Änderung', 'Erweiterung'].map(x => `<option${F.type === x ? ' selected' : ''}>${x}</option>`).join('')}</select></div>
              <div class="field" style="min-width:180px"><label for="sf-c">Kunde</label><select id="sf-c"><option value="">Alle</option>${custs().map(c => `<option value="${esc(c.id)}"${F.customer === c.id ? ' selected' : ''}>${esc((c.company ? c.company + ' – ' : '') + c.first + ' ' + c.last)}</option>`).join('')}</select></div>
              <div class="field" style="min-width:200px;flex:1"><label for="sf-q">Suche (Betreff, Nachrichten)</label><input id="sf-q" value="${esc(F.q)}" maxlength="80"></div></div>
              <p class="mut">${['neu', 'in_arbeit', 'wartet_auf_kunde', 'erledigt'].map(k => ST[k][0] + ': <strong>' + (cn[k] || 0) + '</strong>').join(' · ')}</p>
              ${r.tickets.length ? NX.table(['Nr.', 'Kunde', 'Betreff', 'Art', 'Dringlichkeit', 'Status', 'Letzte Änderung'], r.tickets.map(t => ({ id: t.id, cells: [no(t.id), esc(t.customer_name), (t.unread_staff ? '<span class="b k">Neu</span> <strong>' + esc(t.subject) + '</strong>' : esc(t.subject)), esc(t.type), urg(t.urgency), badge(t.status), fmt(t.updated_at)] })), true) : '<p class="mut">Keine Anfragen für diese Auswahl.</p>'}`;
            const set = (id, k) => box.querySelector(id).onchange = e => { F[k] = e.target.value; load(); };
            set('#sf-s', 'status'); set('#sf-t', 'type'); set('#sf-c', 'customer');
            const q = box.querySelector('#sf-q'); q.oninput = () => { clearTimeout(typing); typing = setTimeout(() => { F.q = q.value.trim(); load(); }, 350); };
            if (keep !== null) { q.focus(); try { q.setSelectionRange(keep, keep); } catch (e) { } }
            box.onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) ticketModal(Number(tr.dataset.id), load); };
            box.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('tr[data-id]')) e.target.click(); };
        };
        box.innerHTML = '<p class="mut">Wird geladen …</p>'; load(); timer = setInterval(() => { if (!el.isConnected) clearInterval(timer); else if (!document.querySelector('.ov') && document.activeElement.id !== 'sf-q') load(); }, 60000);
    }
    NX.supportAdmin = { view };
})();
