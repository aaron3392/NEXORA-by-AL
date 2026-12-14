(function () {
    'use strict';
    /* Adminseite „Wissensdatenbank“: Anleitungen, Problem/Lösung, Antwort-Vorlagen. Einzelne Artikel können für Kunden freigegeben werden. */
    const NX = window.NX, esc = NX.esc;
    const api = (url, method, body) => fetch(url, { method: method || 'GET', credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
        .then(r => r.json().catch(() => ({})).then(j => { if (!r.ok) throw new Error(j.error || 'Fehler ' + r.status); return j; }));
    const KINDS = ['Anleitung', 'Lösung', 'Vorlage'];
    const fmt = v => v ? new Date(v).toLocaleDateString('de-DE') : '–';
    /* Einfache, sichere Darstellung: erst alles maskieren, dann Absätze, Listen (- ), Zwischenüberschriften (## ), **fett**, https-Links */
    function render(t) {
        const inl = s => esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
        return String(t).split(/\n{2,}/).map(b => { const L = b.split('\n'); if (L.every(l => /^\s*[-•] /.test(l))) return '<ul>' + L.map(l => '<li>' + inl(l.replace(/^\s*[-•] /, '')) + '</li>').join('') + '</ul>'; if (/^## /.test(b)) return '<h4>' + inl(b.replace(/^## /, '')) + '</h4>'; return '<p>' + L.map(inl).join('<br>') + '</p>'; }).join('');
    }
    function editor(a, cats, done) {
        const isNew = !a || !a.id, x = a || { title: '', kind: 'Anleitung', category: '', tags: '', body: '', customer_id: '', visible_to_customers: false };
        const cust = NX.db.customers.filter(c => c.role !== 'Mitarbeiter' && c.status !== 'geloescht');
        const m = NX.modal(isNew ? 'Neuer Artikel' : 'Artikel bearbeiten', `<form novalidate>
          <div class="row"><div class="field"><label for="kt">Art</label><select id="kt" name="kind">${KINDS.map(k => `<option${k === x.kind ? ' selected' : ''}>${k}</option>`).join('')}</select></div>
          <div class="field"><label for="kc">Kategorie</label><input id="kc" name="category" list="kcl" value="${esc(x.category)}" maxlength="60" placeholder="z. B. Hosting, E-Mail, Formulare"><datalist id="kcl">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></div></div>
          <div class="field"><label for="kn">Titel <span class="req">*</span></label><input id="kn" name="title" value="${esc(x.title)}" maxlength="150" required></div>
          <div class="field"><label for="kb">Text <span class="req">*</span></label><textarea id="kb" name="body" rows="10" maxlength="20000" required>${esc(x.body)}</textarea><small class="mut">Leerzeile = neuer Absatz · „- “ am Zeilenanfang = Liste · „## “ = Zwischenüberschrift · **fett** · https-Adressen werden zu Links.</small></div>
          <div class="row"><div class="field"><label for="kg">Schlagwörter</label><input id="kg" name="tags" value="${esc(x.tags)}" maxlength="200" placeholder="mit Komma getrennt"></div>
          <div class="field"><label for="ku">Gehört zu Kunde</label><select id="ku" name="customer_id"><option value="">Allgemein</option>${cust.map(c => `<option value="${esc(c.id)}"${c.id === x.customer_id ? ' selected' : ''}>${esc((c.company ? c.company + ' – ' : '') + c.first + ' ' + c.last)}</option>`).join('')}</select></div></div>
          <div class="field"><label><input type="checkbox" name="visible_to_customers"${x.visible_to_customers ? ' checked' : ''}> Im Kundenportal unter „Hilfe“ anzeigen (Vorlagen nie)</label></div>
          <p class="err" id="kerr" role="alert"></p><div class="acts">${isNew ? '' : '<button type="button" class="btn ghost" data-del>Löschen</button>'}<button type="button" class="btn ghost" data-n>Abbrechen</button><button type="submit" class="btn">Speichern</button></div></form>`, { wide: true });
        const f = m.querySelector('form'), err = m.querySelector('#kerr'); m.querySelector('[data-n]').onclick = m.close;
        const del = m.querySelector('[data-del]'); if (del) del.onclick = async () => { if (await NX.confirm('Artikel „' + x.title + '“ löschen?', 'Löschen')) { try { await api('/api/kb/admin/articles/' + x.id, 'DELETE'); m.close(); done(); } catch (e) { err.textContent = e.message; } } };
        f.onsubmit = async e => { e.preventDefault(); err.textContent = ''; const d = Object.fromEntries(new FormData(f)); d.visible_to_customers = f.elements.visible_to_customers.checked; try { await api(isNew ? '/api/kb/admin/articles' : '/api/kb/admin/articles/' + x.id, isNew ? 'POST' : 'PUT', d); m.close(); NX.toast('Gespeichert.'); done(); } catch (er) { err.textContent = er.message; } };
    }
    function viewer(id, cats, done) {
        const m = NX.modal('Artikel', '<p class="mut">Wird geladen …</p>', { wide: true });
        api('/api/kb/admin/articles/' + id).then(r => {
            const a = r.article; m.querySelector('h3').textContent = a.title;
            m.body.innerHTML = `<p class="mut">${esc(a.kind)}${a.category ? ' · ' + esc(a.category) : ''}${a.customer_id ? ' · Kunde ' + esc(a.customer_id) : ''}${a.visible_to_customers ? ' · für Kunden sichtbar' : ' · intern'} · geändert ${fmt(a.updated_at)}</p><div class="nx-kb-body">${render(a.body)}</div>${a.tags ? '<p class="mut">Schlagwörter: ' + esc(a.tags) + '</p>' : ''}<div class="acts"><button type="button" class="btn ghost" data-c>Schließen</button><button type="button" class="btn ghost" data-copy>Text kopieren</button><button type="button" class="btn" data-e>Bearbeiten</button></div>`;
            m.body.querySelector('[data-c]').onclick = m.close;
            m.body.querySelector('[data-copy]').onclick = async e => { try { await navigator.clipboard.writeText(a.body); NX.toast('Text kopiert.'); } catch (er) { NX.toast('Kopieren nicht möglich – bitte Text markieren.'); } };
            m.body.querySelector('[data-e]').onclick = () => { m.close(); editor(a, cats, done); };
        }).catch(e => { m.body.innerHTML = '<p role="alert">' + esc(e.message) + '</p>'; });
    }
    function view(el) {
        el.innerHTML = '<h1>Wissensdatenbank</h1><div id="kb"></div>'; const box = el.querySelector('#kb'), F = { kind: '', category: '', customer: '', q: '' }; let cats = [], typing = 0;
        const load = () => { const qs = Object.entries(F).filter(e => e[1]).map(e => e[0] + '=' + encodeURIComponent(e[1])).join('&'); return api('/api/kb/admin/articles' + (qs ? '?' + qs : '')).then(r => { cats = r.categories; draw(r); }).catch(e => { box.innerHTML = '<p role="alert">' + esc(e.message) + '</p>'; }); };
        const draw = r => {
            const keep = document.activeElement && document.activeElement.id === 'kf-q' ? document.activeElement.selectionStart : null;
            box.innerHTML = `<div class="acts" style="justify-content:space-between;flex-wrap:wrap;align-items:flex-end"><div class="acts" style="flex-wrap:wrap;gap:8px" role="search">
              <div class="field" style="min-width:140px"><label for="kf-k">Art</label><select id="kf-k"><option value="">Alle</option>${KINDS.map(k => `<option${F.kind === k ? ' selected' : ''}>${k}</option>`).join('')}</select></div>
              <div class="field" style="min-width:160px"><label for="kf-c">Kategorie</label><select id="kf-c"><option value="">Alle</option>${r.categories.map(c => `<option${F.category === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
              <div class="field" style="min-width:160px"><label for="kf-u">Kunde</label><select id="kf-u"><option value="">Alle</option><option value="-"${F.customer === '-' ? ' selected' : ''}>Nur allgemeine</option>${NX.db.customers.filter(c => c.role !== 'Mitarbeiter').map(c => `<option value="${esc(c.id)}"${F.customer === c.id ? ' selected' : ''}>${esc((c.company ? c.company + ' – ' : '') + c.first + ' ' + c.last)}</option>`).join('')}</select></div>
              <div class="field" style="min-width:200px"><label for="kf-q">Suche</label><input id="kf-q" value="${esc(F.q)}" maxlength="80"></div></div><button type="button" class="btn sm" id="kadd" style="align-self:flex-end">＋ Neuer Artikel</button></div>
              ${r.articles.length ? NX.table(['Titel', 'Art', 'Kategorie', 'Kunde', 'Portal', 'Geändert'], r.articles.map(a => ({ id: a.id, cells: ['<strong>' + esc(a.title) + '</strong>' + (a.tags ? '<br><small class="mut">' + esc(a.tags) + '</small>' : ''), esc(a.kind), esc(a.category) || '<span class="mut">–</span>', esc(a.customer_name) || 'Allgemein', a.visible_to_customers ? '<span class="b v">sichtbar</span>' : '<span class="b m">intern</span>', fmt(a.updated_at)] })), true) : '<p class="mut">Keine Artikel für diese Auswahl.</p>'}`;
            [['#kf-k', 'kind'], ['#kf-c', 'category'], ['#kf-u', 'customer']].forEach(([id, k]) => box.querySelector(id).onchange = e => { F[k] = e.target.value; load(); });
            const q = box.querySelector('#kf-q'); q.oninput = () => { clearTimeout(typing); typing = setTimeout(() => { F.q = q.value.trim(); load(); }, 350); };
            if (keep !== null) { q.focus(); try { q.setSelectionRange(keep, keep); } catch (e) { } }
            box.querySelector('#kadd').onclick = () => editor(null, cats, load);
            box.onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) viewer(Number(tr.dataset.id), cats, load); };
            box.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('tr[data-id]')) e.target.click(); };
        };
        box.innerHTML = '<p class="mut">Wird geladen …</p>'; load();
    }
    NX.kbAdmin = { view, render };
})();
