(function () {
    'use strict';
    /* Adminseite „Kundenübersicht“: je Kunde Webseiten (Monitoring), Leistungen mit Ablaufdatum, offene Support-Anfragen. Keine Passwörter – nur Hinweise, wo Zugangsdaten liegen. */
    const NX = window.NX, esc = NX.esc;
    const api = (url, method, body) => fetch(url, { method: method || 'GET', credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
        .then(r => r.json().catch(() => ({})).then(j => { if (!r.ok) throw new Error(j.error || 'Fehler ' + r.status); return j; }));
    const KINDS = ['Webseite', 'Domain', 'Hosting', 'Zertifikat', 'Wartung', 'Sonstiges'];
    const left = iso => iso ? Math.floor((new Date(iso + 'T00:00:00Z').getTime() - Date.now()) / 864e5) : null;
    const when = iso => { if (!iso) return '<span class="mut">–</span>'; const d = left(iso); return NX.date(iso) + ' <span class="b ' + (d <= 7 ? 'k' : d <= 30 ? 'm' : 'v') + '">' + (d < 0 ? 'abgelaufen' : d + ' Tg.') + '</span>'; };
    const cname = c => (c.company ? c.company + ' – ' : '') + c.first + ' ' + c.last;
    const fmtT = v => v ? new Date(v).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '–';
    const siteBadge = s => !s.active ? '<span class="b m">Pausiert</span>' : s.last_ok === null || s.last_ok === undefined ? '<span class="b m">Noch nicht geprüft</span>' : s.last_ok ? '<span class="b v">Online</span>' : '<span class="b k">Störung</span>';

    function serviceModal(cid, s, sites, done) {
        const isNew = !s, x = s || { kind: 'Domain', name: '', provider: '', url: '', expires_on: '', auto_renew: false, login_url: '', login_user: '', secret_location: '', note: '', site_id: null };
        const m = NX.modal(isNew ? 'Leistung hinzufügen' : 'Leistung bearbeiten', `<form novalidate>
          <div class="row"><div class="field"><label for="sk">Art</label><select id="sk" name="kind">${KINDS.map(k => `<option${k === x.kind ? ' selected' : ''}>${k}</option>`).join('')}</select></div>
          <div class="field"><label for="sn">Bezeichnung</label><input id="sn" name="name" value="${esc(x.name)}" maxlength="120" placeholder="z. B. beispiel.at oder Hosting-Paket" required></div></div>
          <div class="row"><div class="field"><label for="sp">Anbieter</label><input id="sp" name="provider" value="${esc(x.provider)}" maxlength="120" placeholder="z. B. Registrar, Hoster"></div>
          <div class="field"><label for="se">Läuft ab / Verlängerung am</label><input id="se" name="expires_on" type="date" value="${esc(x.expires_on || '')}"></div></div>
          <div class="field"><label><input type="checkbox" name="auto_renew"${x.auto_renew ? ' checked' : ''}> Verlängert sich automatisch</label></div>
          ${sites.length ? `<div class="field"><label for="ss">Gehört zur Webseite</label><select id="ss" name="site_id"><option value="">–</option>${sites.map(w => `<option value="${w.id}"${w.id === x.site_id ? ' selected' : ''}>${esc(w.name)}</option>`).join('')}</select></div>` : ''}
          <div class="field"><label for="su">Adresse (optional)</label><input id="su" name="url" value="${esc(x.url)}" maxlength="300" placeholder="https://"></div>
          <fieldset class="field"><legend>Zugang – nur Hinweise, keine Passwörter</legend>
          <div class="row"><div class="field"><label for="sl">Anmelde-Adresse</label><input id="sl" name="login_url" value="${esc(x.login_url)}" maxlength="300" placeholder="https://"></div><div class="field"><label for="sb">Benutzername</label><input id="sb" name="login_user" value="${esc(x.login_user)}" maxlength="120" autocomplete="off"></div></div>
          <div class="field"><label for="sx">Wo liegen die Zugangsdaten?</label><input id="sx" name="secret_location" value="${esc(x.secret_location)}" maxlength="200" placeholder="z. B. Passwort-Manager, Eintrag „Hoster Mustermann“" autocomplete="off"></div></fieldset>
          <div class="field"><label for="st">Notiz</label><textarea id="st" name="note" maxlength="1000">${esc(x.note)}</textarea></div>
          <p class="err" id="serr" role="alert"></p><div class="acts">${isNew ? '' : '<button type="button" class="btn ghost" data-del>Löschen</button>'}<button type="button" class="btn ghost" data-n>Abbrechen</button><button type="submit" class="btn">Speichern</button></div></form>`);
        const f = m.querySelector('form'), err = m.querySelector('#serr'); m.querySelector('[data-n]').onclick = m.close;
        const del = m.querySelector('[data-del]'); if (del) del.onclick = async () => { if (await NX.confirm('„' + x.name + '“ löschen?', 'Löschen')) { try { await api('/api/service/' + x.id, 'DELETE'); m.close(); done(); } catch (e) { err.textContent = e.message; } } };
        f.onsubmit = async e => { e.preventDefault(); err.textContent = ''; const d = Object.fromEntries(new FormData(f)); d.auto_renew = f.elements.auto_renew.checked; d.customer_id = cid; try { await api(isNew ? '/api/service' : '/api/service/' + x.id, isNew ? 'POST' : 'PUT', d); m.close(); NX.toast('Gespeichert.'); done(); } catch (er) { err.textContent = er.message; } };
    }
    function customerModal(c) {
        const m = NX.modal(cname(c), '<p class="mut">Wird geladen …</p>', { wide: true });
        const load = () => api('/api/service/customer/' + encodeURIComponent(c.id)).then(r => {
            m.body.innerHTML = `<p class="mut">${esc(c.email || '')}${c.phone ? ' · ' + esc(c.phone) : ''} · Kundennummer ${esc(c.id)}</p>
              <h4>Webseiten (Monitoring)</h4>${r.sites.length ? NX.table(['Webseite', 'Status', 'Zuletzt geprüft', 'SSL bis', 'Domain bis'], r.sites.map(s => ({ id: '', cells: ['<strong>' + esc(s.name) + '</strong><br><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.url.replace(/^https?:\/\//, '')) + '</a>', siteBadge(s), fmtT(s.last_checked_at), when(s.ssl_expires), when(s.domain_expires)] }))) : '<p class="mut">Keine Webseite im Monitoring. Eintragen unter „Monitoring“.</p>'}
              <div class="acts" style="justify-content:space-between;flex-wrap:wrap;margin-top:16px"><h4 style="margin:0">Leistungen & Verträge</h4><button type="button" class="btn sm" id="sadd">＋ Leistung hinzufügen</button></div>
              ${r.services.length ? NX.table(['Art', 'Bezeichnung', 'Anbieter', 'Läuft ab', 'Zugang', ''], r.services.map(s => ({ id: '', cells: [esc(s.kind), '<strong>' + esc(s.name) + '</strong>' + (s.auto_renew ? '<br><small class="mut">verlängert automatisch</small>' : ''), esc(s.provider), when(s.expires_on), esc([s.login_user, s.secret_location].filter(Boolean).join(' · ')) || '<span class="mut">–</span>', '<button type="button" class="btn ghost sm" data-e="' + s.id + '">Bearbeiten</button>'] }))) : '<p class="mut">Noch keine Leistungen erfasst.</p>'}
              <h4 style="margin-top:16px">Offene Support-Anfragen</h4>${r.tickets.length ? '<ul>' + r.tickets.map(t => '<li>T-' + String(t.id).padStart(4, '0') + ' · ' + esc(t.subject) + ' <span class="mut">(' + esc(t.type) + ', ' + esc(t.status.replace(/_/g, ' ')) + ')</span></li>').join('') + '</ul><p class="mut">Bearbeiten unter „Support“.</p>' : '<p class="mut">Keine offenen Anfragen.</p>'}`;
            m.body.querySelector('#sadd').onclick = () => serviceModal(c.id, null, r.sites, load);
            m.body.querySelectorAll('[data-e]').forEach(b => b.onclick = () => serviceModal(c.id, r.services.find(s => String(s.id) === b.dataset.e), r.sites, load));
        }).catch(e => { m.body.innerHTML = '<p role="alert">' + esc(e.message) + '</p>'; });
        load();
    }
    function view(el) {
        el.innerHTML = '<h1>Kundenübersicht</h1><div id="ku"></div>'; const box = el.querySelector('#ku');
        const load = () => api('/api/service/overview').then(r => {
            const by = Object.fromEntries(r.customers.map(c => [c.customer_id, c])), cust = NX.db.customers.filter(c => c.role !== 'Mitarbeiter' && c.status !== 'geloescht').sort((a, b) => cname(a).localeCompare(cname(b), 'de'));
            box.innerHTML = `${r.upcoming.length ? '<section class="card formcard" aria-label="Anstehende Abläufe"><h3>Anstehende Abläufe (60 Tage)</h3><ul>' + r.upcoming.map(u => '<li><strong>' + esc(u.customer_name) + '</strong> – ' + esc(u.label) + ': ' + when(u.date) + '</li>').join('') + '</ul></section>' : ''}
              ${cust.length ? NX.table(['Kunde', 'Webseiten', 'Leistungen', 'Offene Anfragen', 'Nächster Ablauf'], cust.map(c => { const o = by[c.id] || {}; return { id: c.id, cells: ['<strong>' + esc(cname(c)) + '</strong><br><small class="mut">' + esc(c.email || '') + '</small>', (o.sites || 0) + (o.down ? ' <span class="b k">' + o.down + ' gestört</span>' : ''), o.services || 0, o.tickets_open || 0, o.next_expiry ? when(o.next_expiry) + '<br><small class="mut">' + esc(o.next_label) + '</small>' : '<span class="mut">–</span>'] }; }), true) : '<p class="mut">Noch keine Kunden.</p>'}`;
            box.onclick = e => { const tr = e.target.closest('tr[data-id]'), c = tr && cust.find(x => x.id === tr.dataset.id); if (c) customerModal(c); };
            box.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('tr[data-id]')) e.target.click(); };
        }).catch(e => { box.innerHTML = '<p role="alert">' + esc(e.message) + '</p>'; });
        box.innerHTML = '<p class="mut">Wird geladen …</p>'; load();
        const t = setInterval(() => { if (!el.isConnected) clearInterval(t); else if (!document.querySelector('.ov')) load(); }, 120000);
    }
    NX.customersAdmin = { view };
})();
