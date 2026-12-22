// Öffentliche Kalenderseite
(function () {
  const C = window.KAL_CONFIG, K = window.KAL;
  const $ = s => document.querySelector(s);
  const STORE = 'fbgKalender';
  const YEAR = C.YEAR;

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { saved = {}; }
  const params = new URLSearchParams(location.search);

  const GERAET = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ? 'apple' : /Android/.test(navigator.userAgent) ? 'android' : 'computer';

  const state = {
    key: params.get('k') || saved.k || '',
    sel: params.has('g') ? parseSel(params.get('g')) : (saved.g ? parseSel(saved.g) : K.PRESETS.alles.groups.slice()),
    design: String(C.DESIGN || 1), // festes Design (config.js)
    panel: 'ansicht',
    events: [],
  };
  function parseSel(s) {
    if (s === 'alle') return K.PRESETS.alles.groups.slice();
    const list = String(s || '').split(',').map(K.groupSlug);
    // frühere Einzelgruppe (z. B. „Ehepaare“): deren beide Gruppen wählen, falls noch keine davon gewählt ist
    K.SHARED.forEach(x => { if (list.includes(x.slug) && !x.of.some(g => list.includes(g))) list.push(...x.of); });
    return [...new Set(list)].filter(x => K.SELECTABLE.includes(x));
  }
  // „Mission und Konferenzen“ ist aus zwei Gruppen entstanden: bei früher gespeicherter Auswahl einmalig einblenden
  if (saved.g && !saved.muk && !state.sel.includes('mission')) state.sel.push('mission');
  const selParam = () => (state.sel.length === K.SELECTABLE.length ? 'alle' : state.sel.join(',') || 'keine');

  function persist() {
    try { localStorage.setItem(STORE, JSON.stringify({ k: state.key, g: selParam(), d: state.design, muk: 1 })); } catch { /* privat */ }
    const p = new URLSearchParams();
    p.set('k', state.key); p.set('g', selParam());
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
  $('#actions').hidden = false;
  const now = K.today();

  buildFilter();
  bindUi();
  persist();
  load();

  async function load() {
    $('#view').innerHTML = '<p class="empty">Termine werden geladen …</p>';
    try {
      const r = await fetch(`${C.API}/api/public/events?k=${encodeURIComponent(state.key)}`, { cache: 'no-store' });
      if (r.status === 403) { $('#app').hidden = true; $('#actions').hidden = true; $('#nokey').hidden = false; return; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      state.events = K.mapGroups(d.events);
      try { localStorage.setItem(STORE + ':cache', JSON.stringify({ t: Date.now(), events: d.events })); } catch { }
      $('#stand').textContent = '· Stand: ' + new Date().toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) + ' Uhr';
    } catch (err) {
      const c = JSON.parse(localStorage.getItem(STORE + ':cache') || 'null');
      if (c) {
        state.events = K.mapGroups(c.events);
        $('#stand').textContent = '· Keine Verbindung – gespeicherter Stand vom ' + new Date(c.t).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
      } else {
        $('#view').innerHTML = '<p class="empty">Die Termine konnten nicht geladen werden. Bitte später erneut versuchen.</p>';
        return;
      }
    }
    render();
  }

  // ---------------- Filter (zugleich Legende) ----------------
  function colors(g) {
    const x = K.byslug[g] || {};
    return `--c:${x.color || '#666666'}` + (x.color2 ? `;--c2:${x.color2}` : '');
  }
  function buildFilter() {
    $('#chips').innerHTML = K.GROUPS.map(g => g.always
      ? `<span class="chip" style="${colors(g.slug)}">${K.esc(g.label)} <small>(immer)</small></span>`
      : `<button class="chip" data-g="${g.slug}" aria-pressed="false" style="${colors(g.slug)}">${K.esc(g.label)}</button>`).join('');
    syncFilter();
  }
  function syncFilter() {
    document.querySelectorAll('.chip[data-g]').forEach(b => b.setAttribute('aria-pressed', String(state.sel.includes(b.dataset.g))));
    syncToggle();
    updateAbo();
  }
  /** Handy: Knopf in der Leiste und Auswahlblatt am unteren Rand */
  function syncToggle() {
    const n = state.sel.length, all = n === K.SELECTABLE.length;
    const btn = $('#filter-toggle');
    btn.textContent = all ? 'Alle Gruppen' : n === 1 ? K.byslug[state.sel[0]].label : `${n} Gruppen`;
    btn.classList.toggle('part', !all);
    btn.setAttribute('aria-expanded', String($('#filter').classList.contains('open')));
    btn.setAttribute('aria-label', `Gruppen auswählen, sichtbar: ${btn.textContent}`);
    $('#sel-all').textContent = all ? 'Alle abwählen' : 'Alle auswählen';
  }
  function openSheet(open) { $('#filter').classList.toggle('open', open); syncToggle(); }

  function bindUi() {
    document.addEventListener('click', e => {
      const chip = e.target.closest('.chip[data-g]');
      if (chip) {
        const g = chip.dataset.g;
        state.sel = state.sel.includes(g) ? state.sel.filter(x => x !== g) : [...state.sel, g];
        changed();
      }
      const block = e.target.closest('.wblock');
      if (block) toast(block.title, 6000); // voller Text, falls der Block wenig Platz hat
      const jump = e.target.closest('[data-month]');
      if (jump) document.getElementById('monat-' + jump.dataset.month).scrollIntoView({ block: 'start' });
    });
    $('#filter-toggle').addEventListener('click', () => openSheet(!$('#filter').classList.contains('open')));
    $('#sheet-close').addEventListener('click', () => { openSheet(false); $('#filter-toggle').focus({ preventScroll: true }); });
    $('#sheet-bg').addEventListener('click', () => openSheet(false));
    addEventListener('keydown', e => { if (e.key === 'Escape') openSheet(false); });
    $('#sel-all').addEventListener('click', () => { state.sel = state.sel.length === K.SELECTABLE.length ? [] : K.SELECTABLE.slice(); changed(); });
    $('#btn-pdf').addEventListener('click', makePdf);
    $('#btn-abo').addEventListener('click', () => showPanel(state.panel === 'abo' ? 'ansicht' : 'abo'));
    document.querySelector(`.howto[data-geraet="${GERAET}"]`).hidden = false;
    if (GERAET !== 'apple') { $('#abo-link').target = '_blank'; $('#abo-link').rel = 'noopener'; }
    let width = innerWidth;
    addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; fitTexts(); } });
  }
  function changed() { syncFilter(); persist(); render(); }

  function showPanel(id) {
    state.panel = id;
    $('#ansicht').hidden = $('#jump').hidden = id !== 'ansicht';
    $('#abo').hidden = id !== 'abo';
    $('#btn-abo').setAttribute('aria-expanded', String(id === 'abo'));
    $('#btn-abo').textContent = id === 'abo' ? 'Zurück zum Kalender' : 'Aufs Handy holen';
    if (id === 'ansicht') fitTexts();
    scrollTo(0, 0);
  }

  // ---------------- Abo ----------------
  // Apple öffnet Abos direkt (webcal), alle anderen Geräte abonnieren über Google Kalender
  function feedUrl() {
    const groups = selParam() === 'alle' ? 'alle' : K.feedGroups(state.sel).join(',') || 'keine';
    return `${C.API}/kal/${encodeURIComponent(state.key)}.ics?g=${encodeURIComponent(groups)}`;
  }
  function updateAbo() {
    const vis = K.visible(state.sel);
    $('#abo-groups').textContent = state.sel.length === K.SELECTABLE.length ? 'Alle Gruppen' : K.GROUPS.filter(g => vis.has(g.slug)).map(g => g.label).join(', ');
    const https = feedUrl();
    const webcal = https.replace(/^https?:/, 'webcal:');
    $('#abo-link').href = GERAET === 'apple' ? webcal : 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(webcal);
    $('#abo-ics').href = https + '&download=1';
  }

  // ---------------- Daten ----------------
  function filtered() {
    const vis = K.visible(state.sel);
    return state.events.filter(e => vis.has(e.grp)).sort(K.sortEvents);
  }
  const withPlace = e => e.title + (e.location ? ` (${e.location})` : '');
  const html = t => K.esc(K.softHyphen(t)).replace(/\//g, '/<wbr>');

  function render() {
    const cur = now.slice(0, 4) === String(YEAR) ? Number(now.slice(5, 7)) - 1 : -1;
    $('#jump').innerHTML = K.MONTHS.map((n, m) => `<button data-month="${m}" ${m === cur ? 'aria-current="date"' : ''} aria-label="${n}">${n.slice(0, 3)}</button>`).join('');
    const hol = K.holidayInfo(YEAR);
    const events = filtered();
    $('#view').innerHTML = '<div class="wall">' + K.MONTHS.map((n, m) =>
      `<section class="wm" id="monat-${m}"><h2>${n}</h2>${monthHtml(events, hol, m)}</section>`).join('') + '</div>';
    fitTexts();
  }

  function monthHtml(events, hol, m) {
    const days = new Date(YEAR, m + 1, 0).getDate();
    const items = K.wallMonth(events, YEAR, m);
    const labeled = new Set();
    let rows = '';
    for (let d = 1; d <= 31; d++) {
      if (d > days) { rows += '<div class="wrow none"></div>'; continue; }
      const ds = `${YEAR}-${K.pad(m + 1)}-${K.pad(d)}`, w = K.wd(ds), h = hol[ds] || {};
      let label = '';
      if (!items.some(x => x.a <= d && x.b >= d)) {
        if (h.feiertag) label = h.feiertag;
        else if (h.ferien && !labeled.has(h.ferien)) { labeled.add(h.ferien); label = h.ferien; }
      }
      const cls = ['wrow', w === 0 ? 'so' : w === 6 ? 'sa' : '', h.ferien ? 'ferien' : '', h.feiertag ? 'feiertag' : '', ds === now ? 'today' : ''].filter(Boolean).join(' ');
      rows += `<div class="${cls}" title="${K.esc([h.feiertag, h.ferien].filter(Boolean).join(' · '))}"><b>${d}</b><i>${K.WD[w]}</i><span>${K.esc(label)}</span></div>`;
    }
    return `<div class="wdays-list">${rows}<div class="wevs">${items.map(blockHtml).join('')}</div></div>`;
  }

  /** Ein Termin im Wandkalender; ab 3 Tagen als Block mit Titel und Ort (das Datum zeigt der Kalender) */
  function blockHtml(x) {
    const e = x.e, n = x.b - x.a + 1, place = K.placeText(e);
    const pos = `left:calc(${x.left * 100}% + 1px);width:calc(${x.width * 100}% - 2px);top:calc(${x.a - 1 + (x.top || 0)} * var(--row) + ${x.top ? 1.5 : 2}px);height:calc(${x.height || n} * var(--row) - ${x.height ? 2.5 : 3}px)`;
    const tip = K.esc(`${K.dateText(e)}: ${e.start_time ? K.timeText(e) + ' ' : ''}${withPlace(e)}`);
    const open = cls => `<div class="${cls}${x.height ? ' half' : ''}${x.lanes > 1 ? ' eng' : ''}${n < 3 && e.start_time ? ' zeit' : ''}${(K.byslug[e.grp] || {}).color2 ? ' duo' : ''}" style="${colors(e.grp)};${pos}" title="${tip}">`;
    if (n > 2) {
      return open('wblock long') + `<div class="h">${html(e.title)}</div>${place ? `<div class="x">${html(place)}</div>` : ''}</div>`;
    }
    return open('wblock') + `<div>${e.start_time ? `<span class="tm">${e.start_time}</span> ` : ''}<span class="tx">${html(e.title)}${place ? ` (${html(place)})` : ''}</span></div></div>`;
  }

  /** Schrift einzelner Termine verkleinern, bis der Text in den Block passt */
  function fitTexts() {
    const MIN = 8.5;
    const over = el => el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth;
    document.querySelectorAll('.wblock').forEach(el => {
      el.style.fontSize = el.style.whiteSpace = el.style.overflowWrap = '';
      el.classList.remove('fluss');
      const full = parseFloat(getComputedStyle(el).fontSize);
      if (!over(el) && el.classList.contains('long')) return;
      let size = full;
      if (!el.classList.contains('long')) { // zuerst einzeilig versuchen, nur wenig kleiner: die Schrift soll überall gleich wirken
        el.style.whiteSpace = 'nowrap';
        for (; size >= full * .92; size -= .25) { el.style.fontSize = size + 'px'; if (!over(el)) return; }
        el.style.whiteSpace = ''; size = full; el.style.fontSize = size + 'px';
      }
      if (el.matches('.eng.zeit')) el.classList.add('fluss'); // schmale Spur: Titel läuft unter der Uhrzeit weiter
      while (size > MIN && over(el)) { size -= .25; el.style.fontSize = size + 'px'; }
      if (over(el)) el.style.overflowWrap = 'break-word'; // sehr lange Wörter notfalls umbrechen
    });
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
        holidays: K.holidayInfo(YEAR), logo, theme: K.DESIGNS[state.design].pdf,
        groups: K.GROUPS.filter(g => vis.has(g.slug)), allGroups: state.sel.length === K.SELECTABLE.length,
      });
      toast('PDF ist fertig ✓');
    } catch (err) {
      console.error(err);
      toast('Das PDF konnte nicht erstellt werden. Bitte erneut versuchen.');
    } finally { btn.disabled = false; }
  }
})();
