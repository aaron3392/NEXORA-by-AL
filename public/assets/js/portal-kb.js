(function () {
    'use strict';
    /* Kundenportal „Hilfe & Anleitungen“: nur Artikel, die freigegeben wurden (allgemein oder für diesen Kunden). */
    const NX = window.NX, esc = NX.esc;
    const api = url => fetch(url, { credentials: 'same-origin' }).then(r => r.json().catch(() => ({})).then(j => { if (!r.ok) throw new Error(j.error || 'Fehler ' + r.status); return j; }));
    function render(t) {
        const inl = s => esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
        return String(t).split(/\n{2,}/).map(b => { const L = b.split('\n'); if (L.every(l => /^\s*[-•] /.test(l))) return '<ul>' + L.map(l => '<li>' + inl(l.replace(/^\s*[-•] /, '')) + '</li>').join('') + '</ul>'; if (/^## /.test(b)) return '<h3>' + inl(b.replace(/^## /, '')) + '</h3>'; return '<p>' + L.map(inl).join('<br>') + '</p>'; }).join('');
    }
    function view(el) {
        el.innerHTML = '<h1>Hilfe & Anleitungen</h1><div id="kb-root"></div>'; const root = el.querySelector('#kb-root'); let q = '', typing = 0;
        async function list() {
            let r; try { r = await api('/api/kb/articles' + (q ? '?q=' + encodeURIComponent(q) : '')); } catch (e) { root.innerHTML = '<p role="alert">' + esc(e.message) + '</p>'; return; }
            const by = {}; r.articles.forEach(a => (by[a.category || 'Allgemein'] = by[a.category || 'Allgemein'] || []).push(a));
            root.innerHTML = `<div class="field" role="search"><label for="kb-q">Suchen</label><input id="kb-q" type="search" value="${esc(q)}" maxlength="80" placeholder="z. B. E-Mail, Passwort, Formular"></div>` +
                (r.articles.length ? Object.keys(by).sort((a, b) => a.localeCompare(b, 'de')).map(c => `<section class="card formcard"><h2>${esc(c)}</h2><ul style="list-style:none;padding:0;margin:0">${by[c].map(a => `<li style="padding:6px 0"><button type="button" class="btn ghost sm" data-a="${a.id}" style="text-align:left">${esc(a.title)}</button></li>`).join('')}</ul></section>`).join('') : `<p class="mut">${q ? 'Nichts gefunden.' : 'Noch keine Artikel vorhanden. Bei Fragen hilft Ihnen der Support gerne weiter.'}</p>`);
            const inp = root.querySelector('#kb-q'); inp.oninput = () => { clearTimeout(typing); typing = setTimeout(() => { q = inp.value.trim(); list().then(() => { const i = root.querySelector('#kb-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 350); };
            root.querySelectorAll('[data-a]').forEach(b => b.onclick = () => detail(b.dataset.a));
        }
        async function detail(id) {
            let r; try { r = await api('/api/kb/articles/' + id); } catch (e) { root.innerHTML = '<p role="alert">' + esc(e.message) + '</p>'; return; }
            const a = r.article; root.innerHTML = `<section class="card formcard"><button type="button" class="btn ghost sm" id="kb-back">← Alle Artikel</button><h2>${esc(a.title)}</h2><div class="nx-kb-body">${render(a.body)}</div><p class="mut">Weitere Fragen? Schreiben Sie uns unter „Support & Wartung“.</p></section>`;
            root.querySelector('#kb-back').onclick = list;
        }
        list();
    }
    NX.kbPortal = { view };
})();
