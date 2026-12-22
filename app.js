// Öffentliche Kalenderseite
(function () {
  const C = window.KAL_CONFIG, K = window.KAL;
  const $ = s => document.querySelector(s);
  const STORE = 'fbgKalender';
  const YEAR = C.YEAR;

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { saved = {}; }
  const params = new URLSearchParams(location.search);

  const state = {
    key: params.get('k') || saved.k || '',
    sel: params.has('g') ? parseSel(params.get('g')) : (saved.g ? parseSel(saved.g) : K.PRESETS.alles.groups.slice()),
    design: String(C.DESIGN || 1), // festes Design (config.js)
    ferien: params.has('f') ? params.get('f') === '1' : (saved.f === undefined ? true : !!saved.f), // Ferien standardmäßig an
    panel: 'ansicht',
    events: [],
  };
  function parseSel(s) {
    if (s === 'alle') return K.PRESETS.alles.groups.slice();
    return String(s || '').split(',').filter(x => K.SELECTABLE.includes(x));
  }
  // Die Gruppe „Pastor & Überregional“ heißt jetzt „Konferenzen“: bei früher gespeicherter Auswahl einmalig einblenden
  if (saved.g && !saved.konf && !state.sel.includes('pastor')) state.sel.push('pastor');
  const selParam = () => (state.sel.length === K.SELECTABLE.length ? 'alle' : state.sel.join(',') || 'keine');

  function persist() {
    try { localStorage.setItem(STORE, JSON.stringify({ k: state.key, g: selParam(), f: state.ferien ? 1 : 0, d: state.design, konf: 1 })); } catch { /* privat */ }
    const p = new URLSearchParams();
    p.set('k', state.key); p.set('g', selParam());
    p.set('f', state.ferien ? '1' : '0');
    history.replaceState(null, '', location.pathname + '?' + p.toString());
  }

  let toastTimer;
  function toast(msg, ms = 3500) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  document.documentElement.dataset.design = state.design;

  // ---------------- Start ----------------
  $('#title').textContent = C.TITLE;
  $('#subtitle').textContent = C.SUBTITLE;
  if (!state.key) { $('#nokey').hidden = false; return; }
  $('#app').hidden = false;
  const now = K.today();

  buildFilter();
  bindUi();
  persist();
  load();

  async function load() {
    $('#view').innerHTML = '<p class="empty">Termine werden geladen …</p>';
    try {
      const r = await fetch(`${C.API}/api/public/events?k=${encodeURIComponent(state.key)}`, { cache: 'no-store' });
      if (r.status === 403) { $('#app').hidden = true; $('#nokey').hidden = false; return; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      state.events = d.events;
      try { localStorage.setItem(STORE + ':cache', JSON.stringify({ t: Date.now(), events: d.events })); } catch { }
      $('#stand').textContent = 'Stand: ' + new Date().toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) + ' Uhr';
    } catch (err) {
      const c = JSON.parse(localStorage.getItem(STORE + ':cache') || 'null');
      if (c) {
        state.events = c.events;
        $('#stand').textContent = 'Keine Verbindung – gespeicherter Stand vom ' + new Date(c.t).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
      } else {
        $('#view').innerHTML = '<p class="empty">Die Termine konnten nicht geladen werden. Bitte später erneut versuchen.</p>';
        return;
      }
    }
    render();
  }

  // ---------------- Filter ----------------
  function buildFilter() {
    const chips = document.querySelector('.chips');
    chips.innerHTML = K.GROUPS.filter(g => !g.derived).map(g => g.always
      ? `<span class="chip locked" aria-pressed="true"><span class="dot" style="background:${g.color}">✓</span>${g.label} <span class="lock">(immer)</span></span>`
      : `<button class="chip" data-g="${g.slug}" aria-pressed="false"><span class="dot" style="background:${g.color}">✓</span>${g.label}</button>`).join('');
    syncFilter();
  }
  function syncFilter() {
    document.querySelectorAll('.chip[data-g]').forEach(b => {
      const on = state.sel.includes(b.dataset.g);
      b.setAttribute('aria-pressed', String(on));
      b.querySelector('.dot').textContent = on ? '✓' : '';
    });
    const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
    $('#ferien').checked = state.ferien;
    updateAbo();
  }

  function bindUi() {
    document.addEventListener('click', e => {
      const chip = e.target.closest('.chip[data-g]');
      if (chip) {
        const g = chip.dataset.g;
        state.sel = state.sel.includes(g) ? state.sel.filter(x => x !== g) : [...state.sel, g];
        changed();
      }
      const go = e.target.closest('[data-go]');
      if (go) showPanel(go.dataset.go);
    });
    $('#ferien').addEventListener('change', e => { state.ferien = e.target.checked; changed(); });
    $('#btn-pdf').addEventListener('click', makePdf);
    $('#abo-copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(feedUrl()); toast('Abo-Link kopiert ✓'); }
      catch { prompt('Abo-Link zum Kopieren:', feedUrl()); }
    });
  }
  function changed() { syncFilter(); persist(); render(); }

  function showPanel(id) {
    state.panel = id;
    $('#ansicht').hidden = id !== 'ansicht';
    $('#abo').hidden = id !== 'abo';
    document.querySelectorAll('[data-go]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.go === id)));
    if (id === 'abo') $('#abo').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------------- Abo ----------------
  function feedUrl() {
    return `${C.API}/kal/${encodeURIComponent(state.key)}.ics?g=${encodeURIComponent(selParam())}`;
  }
  function updateAbo() {
    const vis = K.visible(state.sel);
    $('#abo-groups').textContent = K.GROUPS.filter(g => vis.has(g.slug)).map(g => g.label).join(', ');
    const https = feedUrl();
    const webcal = https.replace(/^https?:/, 'webcal:');
    $('#abo-webcal').href = webcal;
    $('#abo-google').href = 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(webcal);
    $('#abo-ics').href = https + '&download=1';
  }

  // ---------------- Daten ----------------
  function filtered() {
    const vis = K.visible(state.sel);
    return state.events.filter(e => vis.has(e.grp)).sort(K.sortEvents);
  }
  const color = g => (K.byslug[g] || {}).color || '#888';

  const withPlace = e => e.title + (e.location ? ` (${e.location})` : '');

  function render() {
    $('#legend').innerHTML = state.ferien ? '<span class="li"><i class="sw fer"></i> Schulferien Bayern</span><span class="li"><i class="sw fei"></i> Feiertag</span>' : '';
    renderYear();
  }

  function renderYear() {
    const hol = state.ferien ? K.holidayInfo(YEAR) : {};
    const byDay = {};
    filtered().forEach(e => K.eventDays(e).forEach(d => (byDay[d] = byDay[d] || []).push(e)));
    let html = '';
    for (let half = 0; half < 2; half++) {
      let cols = '';
      for (let c = 0; c < 6; c++) {
        const m = half * 6 + c;
        const days = new Date(YEAR, m + 1, 0).getDate();
        let rows = '';
        const labeled = new Set();
        for (let d = 1; d <= 31; d++) {
          if (d > days) { rows += '<div class="yd none"></div>'; continue; }
          const ds = `${YEAR}-${K.pad(m + 1)}-${K.pad(d)}`;
          const w = K.wd(ds);
          const h = hol[ds] || {};
          const evs = byDay[ds] || [];
          const cls = ['yd', w === 0 ? 'so' : w === 6 ? 'sa' : '', h.ferien ? 'ferien' : '', h.feiertag ? 'feiertag' : '', ds === now ? 'today' : ''].join(' ');
          let inner = evs.slice(0, 2).map(e => `<span class="ye" style="--c:${color(e.grp)}" title="${K.esc(withPlace(e))}"><span class="yt">${e.start_time && e.start_date === ds ? e.start_time + ' ' : ''}${K.esc(e.title)}</span>${K.placeText(e) ? `<span class="yo">(${K.esc(K.placeText(e))})</span>` : ''}</span>`).join('');
          if (evs.length > 2) inner += `<span class="ymore">+${evs.length - 2}</span>`;
          if (!evs.length && h.feiertag) inner = `<span class="yh">${K.esc(h.feiertag)}</span>`;
          else if (!evs.length && h.ferien && !labeled.has(h.ferien)) { labeled.add(h.ferien); inner = `<span class="yh">${K.esc(h.ferien)}</span>`; }
          const tip = evs.map(e => `${e.start_time && e.start_date === ds ? e.start_time + ' ' : ''}${withPlace(e)}`).concat(h.feiertag || [], h.ferien || []).join(' · ');
          rows += `<div class="${cls}" title="${K.esc(tip)}"><b>${d}</b><i>${K.WD[w]}</i><span class="yev">${inner}</span></div>`;
        }
        cols += `<div class="ycol"><div class="ym">${K.MONTHS[m]}</div>${rows}</div>`;
      }
      html += `<h3 class="month-h ystatic">${half + 1}. Halbjahr ${YEAR}</h3><p class="yhint">↔ Zum Blättern seitlich wischen</p><div class="yscroll"><div class="year">${cols}</div></div>`;
    }
    $('#view').innerHTML = `<div class="ywide">${html}</div>`;
  }

  // Logo für das PDF (einmal laden)
  let logoData = null;
  async function loadLogo() {
    if (logoData) return logoData;
    try {
      const blob = await (await fetch('logo.png')).blob();
      logoData = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
    } catch { logoData = null; }
    return logoData;
  }

  // ---------------- PDF ----------------
  async function makePdf() {
    const btn = $('#btn-pdf');
    btn.disabled = true;
    toast('PDF wird erstellt …', 8000);
    try {
      await K.loadScript('vendor/jspdf.umd.min.js');
      const logo = await loadLogo();
      const vis = K.visible(state.sel);
      window.KAL_PDF.create({
        year: YEAR, title: C.TITLE, subtitle: C.SUBTITLE, events: filtered(),
        holidays: state.ferien ? K.holidayInfo(YEAR) : null, logo, theme: K.DESIGNS[state.design].pdf,
        groups: K.GROUPS.filter(g => vis.has(g.slug)), allGroups: state.sel.length === K.SELECTABLE.length,
      });
      toast('PDF ist fertig ✓');
    } catch (err) {
      console.error(err);
      toast('Das PDF konnte nicht erstellt werden. Bitte erneut versuchen.');
    } finally { btn.disabled = false; }
  }
})();
