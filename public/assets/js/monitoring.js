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
    function siteModal(s, done, pre) {
        const isNew = !s, x = s || Object.assign({ name: '', url: 'https://', domain: '', customer_id: '', note: '', active: true, domain_expires: '' }, pre || {});
        const cust = NX.db.customers.filter(c => c.role !== 'Mitarbeiter');
        const m = NX.modal(isNew ? 'Webseite hinzufügen' : 'Webseite bearbeiten', `<form novalidate>
          <div class="field"><label for="mn">Name</label><input id="mn" name="name" value="${esc(x.name)}" maxlength="120" placeholder="z. B. Webseite Mustermann GmbH" required></div>
          <div class="field"><label for="mu">Adresse</label><input id="mu" name="url" type="url" value="${esc(x.url)}" maxlength="300" placeholder="https://www.beispiel.at" required><small class="mut">Es wird genau diese Adresse abgefragt (Antwort unter 400 = online).</small></div>
          <div class="field"><label for="mc">Kunde</label><select id="mc" name="customer_id" required><option value="">– bitte wählen –</option><option value="intern"${x.customer_id === 'intern' ? ' selected' : ''}>NEXORA – eigene Seite (kein Kunde)</option>${cust.map(c => `<option value="${esc(c.id)}"${c.id === x.customer_id ? ' selected' : ''}>${esc((c.company ? c.company + ' – ' : '') + c.first + ' ' + c.last)}</option>`).join('')}</select></div>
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
    const pct = v => v == null ? '–' : (v >= 99.995 ? '100' : String(v).replace('.', ',')) + ' %';
    function spark(r) {
        const pts = r.filter(c => c.ok && c.ms != null); if (pts.length < 2) return '<div class="mut" style="height:56px;display:flex;align-items:center;font-size:.82rem">Antwortzeit-Verlauf erscheint nach ein paar Prüfungen.</div>';
        const W = 300, H = 56, max = Math.max(...pts.map(c => c.ms), 50), min = 0, x = i => (i / (pts.length - 1)) * W, y = v => H - 4 - ((v - min) / (max - min)) * (H - 10);
        const line = pts.map((c, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(c.ms).toFixed(1)).join(' ');
        return '<svg class="mon-spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Antwortzeit der letzten Prüfungen, höchster Wert ' + max + ' Millisekunden"><defs><linearGradient id="mg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a66bff" stop-opacity=".45"/><stop offset="1" stop-color="#a66bff" stop-opacity="0"/></linearGradient></defs><path d="' + line + ' L' + W + ' ' + H + ' L0 ' + H + ' Z" fill="url(#mg)"/><path d="' + line + '" fill="none" stroke="#b98aff" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>';
    }
    function bars(r) { const n = 60, pad = Math.max(0, n - r.length); return '<div class="mon-bars" role="img" aria-label="Ergebnis der letzten ' + r.length + ' Prüfungen">' + '<i class="e"></i>'.repeat(pad) + r.map(c => '<i class="' + (c.ok ? '' : 'f') + '" title="' + esc(fmtT(c.at) + (c.ok ? ' – online, ' + c.ms + ' ms' : ' – Fehler')) + '"></i>').join('') + '</div>'; }
    function card(s) {
        const down = s.active && s.last_ok === false, st = status(s);
        const dot = !s.active || s.last_ok == null ? '' : s.last_ok ? 'ok' : 'bad';
        return `<article class="mon-card${down ? ' bad' : ''}" aria-label="${esc(s.name)}">
          <div class="mon-head"><div><h3><span class="mon-dot ${dot}"></span>${esc(s.name)}</h3><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.url.replace(/^https?:\/\//, ''))}</a><div class="mon-sub">${s.intern ? 'Eigene Seite' : 'Kunde: ' + esc(s.customer_name)}</div></div>${st}</div>
          <div class="mon-big"><div><b>${pct(s.uptime30)}</b><span>Verfügbar, 30 Tage</span></div><div><b>${s.last_ms == null ? '–' : s.last_ms + ' ms'}</b><span>Antwortzeit zuletzt</span></div></div>
          ${bars(s.recent)}<div class="mon-cap"><span>ältere Prüfungen</span><span>neueste</span></div>
          ${spark(s.recent)}
          ${s.open_alerts.length ? '<ul class="mon-alerts">' + s.open_alerts.map(a => '<li><span class="b k">' + KIND[a.kind] + '</span> ' + esc(a.detail) + '</li>').join('') + '</ul>' : ''}
          <div class="mon-stats">
            <div><span>Verfügbar 24 Std.</span><b>${pct(s.uptime1)}</b></div><div><span>Verfügbar 7 Tage</span><b>${pct(s.uptime7)}</b></div>
            <div><span>Antwort Ø 24 Std.</span><b>${s.avg_ms1 == null ? '–' : s.avg_ms1 + ' ms'}</b></div><div><span>Schnellste / langsamste</span><b>${s.min_ms1 == null ? '–' : s.min_ms1 + ' / ' + s.max_ms1 + ' ms'}</b></div>
            <div><span>SSL-Zertifikat bis</span><b>${when(s.ssl_expires)}</b></div><div><span>Domain bis</span><b>${when(s.domain_expires)}</b></div>
            <div><span>Letzte Prüfung</span><b>${ago(s.last_checked_at)}</b></div><div><span>Letzter Ausfall</span><b>${s.outages.length ? fmtT(s.outages[0].opened_at) : 'keiner'}</b></div>
          </div>
          <div class="acts"><button type="button" class="btn ghost sm" data-h="${s.id}">Verlauf</button><button type="button" class="btn ghost sm" data-e="${s.id}">Bearbeiten</button></div>
        </article>`;
    }
    function view(el) {
        el.innerHTML = '<h1>Monitoring</h1><div id="mon"></div>'; const box = el.querySelector('#mon'); let data = null, timer = 0;
        const draw = () => {
            if (!data) { box.innerHTML = '<p class="mut">Wird geladen …</p>'; return; }
            const S = data.sites, act = S.filter(s => s.active), down = act.filter(s => s.last_ok === false), last = Math.max(0, ...S.map(s => s.last_checked_at ? new Date(s.last_checked_at).getTime() : 0)), stale = act.length && Date.now() - last > 15 * 6e4;
            const bad = down.length > 0, none = !act.length;
            const quick = [[data.public_url, 'NEXORA Hauptseite'], [location.origin, 'NEXORA Adminbereich']].filter(q => q[0] && !S.some(x => x.url.replace(/\/$/, '') === q[0].replace(/\/$/, '')));
            box.innerHTML = `<div class="mon-banner ${none ? '' : bad ? 'bad' : 'ok'}" role="status"><div><strong><span class="mon-dot ${none ? '' : bad ? 'bad' : 'ok'}"></span>${none ? 'Noch nichts überwacht' : bad ? down.length + ' von ' + act.length + ' Webseite(n) gestört' : act.length === 1 ? 'Die Webseite ist erreichbar' : 'Alle ' + act.length + ' Webseiten sind erreichbar'}</strong><small>${S.length} Webseite(n) · letzte Prüfung ${ago(last || null)} · automatische Prüfung alle 5 Minuten</small></div><div class="acts">${data.mail ? '<button type="button" class="btn ghost sm" id="mtest">Test-Mail senden</button>' : ''}<button type="button" class="btn ghost sm" id="mrun">Jetzt prüfen</button><button type="button" class="btn sm" id="madd">＋ Webseite hinzufügen</button></div></div>
              ${stale ? '<p class="card formcard" role="status"><strong>Achtung:</strong> Die letzte Prüfung liegt über 15 Minuten zurück. Die automatische Prüfung läuft vermutlich nicht – bitte Einrichtung prüfen.</p>' : ''}
              ${data.mail ? '' : '<p class="mut" style="margin-bottom:12px">E-Mail-Warnungen sind aus: Trage unter Einstellungen → Unternehmensdaten deine E-Mail-Adresse ein. Bis dahin erscheinen Störungen nur hier.</p>'}
              ${quick.length ? '<p class="mut" style="margin-bottom:14px">Eigene Seite überwachen: ' + quick.map((q, i) => '<button type="button" class="btn ghost sm" data-q="' + i + '">＋ ' + esc(q[1]) + '</button>').join(' ') + '</p>' : ''}
              ${data.alerts.length ? '<section class="card formcard" aria-label="Offene Warnungen" style="margin-bottom:18px"><h3>Offene Warnungen</h3><ul>' + data.alerts.map(a => { const s = S.find(x => x.id === a.site_id); return '<li><span class="b k">' + KIND[a.kind] + '</span> <strong>' + esc(s ? s.name : '') + '</strong> – ' + esc(a.detail) + ' <span class="mut">(seit ' + fmtT(a.opened_at) + (a.notify_error ? '; Mail fehlgeschlagen' : '') + ')</span></li>'; }).join('') + '</ul></section>' : ''}
              ${S.length ? '<div class="mon-grid">' + S.map(card).join('') + '</div>' : '<p class="mut">Noch keine Webseite eingetragen.</p>'}`;
            box.querySelectorAll('[data-q]').forEach(b => b.onclick = () => siteModal(null, load, { name: quick[b.dataset.q][1], url: quick[b.dataset.q][0], customer_id: 'intern', domain: (() => { try { const h = new URL(quick[b.dataset.q][0]).hostname; return /\.ample\.run$/.test(h) ? '' : h; } catch (e) { return ''; } })() }));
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
