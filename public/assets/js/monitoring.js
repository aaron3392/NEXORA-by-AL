(function () {
    'use strict';
    /* Adminseite „Monitoring“: Status aller Kunden-Webseiten, Warnungen, nächste Ablaufdaten. Die Prüfung läuft auf dem Server. */
    const NX = window.NX, esc = NX.esc;
    const api = (url, method, body) => fetch(url, { method: method || 'GET', credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
        .then(r => r.json().catch(() => ({})).then(j => { if (!r.ok) throw new Error(j.error || 'Fehler ' + r.status); return j; }));
    const fmtT = v => v ? new Date(v).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '–';
    const ago = v => { if (!v) return 'noch nie'; const m = Math.round((Date.now() - new Date(v).getTime()) / 6e4); return m < 1 ? 'gerade eben' : m < 60 ? 'vor ' + m + ' Min.' : m < 1440 ? 'vor ' + Math.round(m / 60) + ' Std.' : 'vor ' + Math.round(m / 1440) + ' Tg.'; };
    const left = iso => iso ? Math.floor((new Date(iso + 'T00:00:00Z').getTime() - Date.now()) / 864e5) : null;
    const when = iso => { const d = left(iso); if (!iso) return '<span class="mut">–</span>'; const cls = d <= 7 ? 'k' : d <= 30 ? 'm' : 'v'; return NX.date(iso) + ' <span class="b ' + cls + '">' + (d < 0 ? 'abgelaufen' : d + ' Tg.') + '</span>'; };
    const KIND = { down: 'Ausfall', ssl: 'SSL-Zertifikat', domain: 'Domain' };
    function status(s) {
        if (!s.active) return '<span class="b m">Pausiert</span>';
        if (s.last_ok === null || s.last_ok === undefined) return '<span class="b m">Noch nicht geprüft</span>';
        if (s.last_ok) return '<span class="b v">Online</span>';
        return '<span class="b k">' + (s.open_alerts.some(a => a.kind === 'down') ? 'Störung' : 'Prüfung fehlgeschlagen') + '</span>';
    }
    function siteModal(s, done) {
        const isNew = !s, x = s || { name: '', url: 'https://', domain: '', customer_id: '', note: '', active: true, domain_expires: '' };
        const cust = NX.db.customers.filter(c => c.role !== 'Mitarbeiter');
        const m = NX.modal(isNew ? 'Webseite hinzufügen' : 'Webseite bearbeiten', `<form novalidate>
          <div class="field"><label for="mn">Name</label><input id="mn" name="name" value="${esc(x.name)}" maxlength="120" placeholder="z. B. Webseite Mustermann GmbH" required></div>
          <div class="field"><label for="mu">Adresse</label><input id="mu" name="url" type="url" value="${esc(x.url)}" maxlength="300" placeholder="https://www.beispiel.at" required><small class="mut">Es wird genau diese Adresse abgefragt (Antwort unter 400 = online).</small></div>
          <div class="field"><label for="mc">Kunde</label><select id="mc" name="customer_id" required><option value="">– bitte wählen –</option>${cust.map(c => `<option value="${esc(c.id)}"${c.id === x.customer_id ? ' selected' : ''}>${esc((c.company ? c.company + ' – ' : '') + c.first + ' ' + c.last)}</option>`).join('')}</select></div>
          <div class="field"><label for="md">Domain (für die Ablauf-Prüfung)</label><input id="md" name="domain" value="${esc(x.domain)}" maxlength="120" placeholder="beispiel.at"></div>
          <div class="field"><label for="me">Domain läuft ab am (nur falls nicht automatisch lesbar)</label><input id="me" name="domain_expires" type="date" value="${x.domain_expires_manual ? esc(x.domain_expires) : ''}"><small class="mut">Leer lassen = automatisch per RDAP; nicht jede Endung liefert ein Datum.</small></div>
          <div class="field"><label for="mt">Notiz</label><textarea id="mt" name="note" maxlength="500">${esc(x.note)}</textarea></div>
          <div class="field"><label><input type="checkbox" name="active"${x.active ? ' checked' : ''}> Überwachung aktiv</label></div>
          <p class="mut" role="alert" id="merr" hidden></p>
          <div class="acts">${isNew ? '' : '<button type="button" class="btn ghost" data-del>Löschen</button>'}<button type="button" class="btn ghost" data-n>Abbrechen</button><button type="submit" class="btn">Speichern</button></div></form>`);
        const f = m.querySelector('form'), err = m.querySelector('#merr');
        m.querySelector('[data-n]').onclick = m.close;
        const del = m.querySelector('[data-del]');
        if (del) del.onclick = async () => { if (await NX.confirm('Webseite „' + x.name + '“ samt Prüfverlauf löschen?', 'Löschen')) { try { await api('/api/monitor/sites/' + x.id, 'DELETE'); m.close(); NX.toast('Gelöscht.'); done(); } catch (e) { err.textContent = e.message; err.hidden = false; } } };
        f.onsubmit = async e => {
            e.preventDefault(); err.hidden = true; const d = Object.fromEntries(new FormData(f)); d.active = f.elements.active.checked;
            try { await api(isNew ? '/api/monitor/sites' : '/api/monitor/sites/' + x.id, isNew ? 'POST' : 'PUT', d); m.close(); NX.toast('Gespeichert.'); done(); } catch (er) { err.textContent = er.message; err.hidden = false; }
        };
    }
    function historyModal(s) {
        const m = NX.modal('Prüfverlauf – ' + s.name, '<p class="mut">Wird geladen …</p>', { wide: true });
        api('/api/monitor/sites/' + s.id).then(r => { m.body.innerHTML = r.checks.length ? NX.table(['Zeit', 'Ergebnis', 'Antwortzeit', 'Hinweis'], r.checks.map(c => ({ id: '', cells: [fmtT(c.checked_at), c.ok ? '<span class="b v">Online</span>' : '<span class="b k">Fehler</span>', c.ms == null ? '–' : c.ms + ' ms', esc(c.error || (c.status ? 'HTTP ' + c.status : ''))] }))) : '<p class="mut">Noch keine Prüfungen.</p>'; }).catch(e => { m.body.innerHTML = '<p>' + esc(e.message) + '</p>'; });
    }
    function view(el) {
        el.innerHTML = '<h1>Monitoring</h1><div id="mon"></div>'; const box = el.querySelector('#mon'); let data = null, timer = 0;
        const draw = () => {
            if (!data) { box.innerHTML = '<p class="mut">Wird geladen …</p>'; return; }
            const S = data.sites, act = S.filter(s => s.active), down = act.filter(s => s.last_ok === false), last = Math.max(0, ...S.map(s => s.last_checked_at ? new Date(s.last_checked_at).getTime() : 0)), stale = act.length && Date.now() - last > 15 * 6e4;
            box.innerHTML = `<div class="acts" style="justify-content:space-between;flex-wrap:wrap"><p class="mut">${S.length} Webseite(n) · ${down.length ? '<strong>' + down.length + ' gestört</strong>' : 'alle erreichbar'} · letzte Prüfung ${ago(last || null)}</p><div class="acts">${data.mail ? '<button type="button" class="btn ghost sm" id="mtest">Test-Mail senden</button>' : ''}<button type="button" class="btn ghost sm" id="mrun">Jetzt prüfen</button><button type="button" class="btn sm" id="madd">＋ Webseite hinzufügen</button></div></div>
              ${stale ? '<p class="card formcard" role="status"><strong>Achtung:</strong> Die letzte Prüfung liegt über 15 Minuten zurück. Der geplante Job läuft vermutlich nicht – bitte Einrichtung prüfen.</p>' : ''}
              ${data.mail ? '' : '<p class="mut" style="margin-bottom:12px">E-Mail-Warnungen sind aus: Trage unter Einstellungen → Unternehmensdaten deine E-Mail-Adresse ein. Bis dahin erscheinen Störungen nur hier.</p>'}
              ${data.alerts.length ? '<section class="card formcard" aria-label="Offene Warnungen"><h3>Offene Warnungen</h3><ul>' + data.alerts.map(a => { const s = S.find(x => x.id === a.site_id); return '<li><span class="b k">' + KIND[a.kind] + '</span> <strong>' + esc(s ? s.name : '') + '</strong> – ' + esc(a.detail) + ' <span class="mut">(seit ' + fmtT(a.opened_at) + (a.notify_error ? '; Mail fehlgeschlagen' : '') + ')</span></li>'; }).join('') + '</ul></section>' : ''}
              ${S.length ? NX.table(['Status', 'Webseite', 'Kunde', 'Antwort', 'Verfügbar 30 Tage', 'SSL bis', 'Domain bis', 'Letzte Prüfung', ''], S.map(s => ({ id: '', cells: [status(s), '<strong>' + esc(s.name) + '</strong><br><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.url.replace(/^https?:\/\//, '')) + '</a>' + (s.outages.length ? '<br><small class="mut">Letzter Ausfall: ' + fmtT(s.outages[0].opened_at) + '</small>' : ''), esc(s.customer_name), s.last_ms == null ? '–' : s.last_ms + ' ms', s.uptime30 == null ? '–' : s.uptime30 + ' %', when(s.ssl_expires), when(s.domain_expires), ago(s.last_checked_at), '<button type="button" class="btn ghost sm" data-h="' + s.id + '">Verlauf</button> <button type="button" class="btn ghost sm" data-e="' + s.id + '">Bearbeiten</button>'] }))) : '<p class="mut">Noch keine Webseite eingetragen.</p>'}`;
            const tm = box.querySelector('#mtest'); if (tm) tm.onclick = async () => { tm.disabled = true; try { await api('/api/monitor/testmail', 'POST', {}); NX.toast('Test-Mail abgeschickt – bitte Postfach prüfen (beim ersten Mal zuerst die Bestätigungs-Mail von FormSubmit bestätigen).'); } catch (er) { NX.toast('Fehlgeschlagen: ' + er.message); } tm.disabled = false; };
            box.querySelector('#madd').onclick = () => siteModal(null, load);
            box.querySelector('#mrun').onclick = async e => { e.target.disabled = true; try { await api('/api/monitor/run', 'POST', { task: 'checks' }); NX.toast('Prüfung abgeschlossen.'); } catch (er) { NX.toast(er.message); } load(); };
            box.querySelectorAll('[data-e]').forEach(b => b.onclick = () => siteModal(S.find(s => String(s.id) === b.dataset.e), load));
            box.querySelectorAll('[data-h]').forEach(b => b.onclick = () => historyModal(S.find(s => String(s.id) === b.dataset.h)));
        };
        const load = () => api('/api/monitor/overview').then(r => { data = r; draw(); }).catch(e => { box.innerHTML = '<p role="alert">' + esc(e.message) + '</p>'; });
        draw(); load(); timer = setInterval(() => { if (!el.isConnected) clearInterval(timer); else if (!document.querySelector('.ov')) load(); }, 60000);
    }
    NX.monitoring = { view };
})();
