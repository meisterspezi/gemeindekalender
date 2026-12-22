// PDF-Kalender: zeigt immer das aktuelle Kalender-PDF und lässt sich als Symbol auf den Startbildschirm legen
(function () {
  const C = window.KAL_CONFIG, K = window.KAL, P = window.pdfjsLib;
  const $ = s => document.querySelector(s);
  const STORE = 'fbgKalenderPdf', CACHE = 'fbgKalender:cache'; // CACHE teilt sich die Seite mit dem Online-Kalender
  const read = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* privat */ } };

  const UA = navigator.userAgent;
  const GERAET = /iPhone|iPod|iPad/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1) ? 'iphone' : /Android/.test(UA) ? 'android' : 'computer';
  const ALS_APP = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

  const params = new URLSearchParams(location.search), saved = read(STORE);
  const key = params.get('k') || saved.k || read('fbgKalender').k || '';
  const group = params.get('g') || (params.has('k') ? 'alle' : saved.g) || 'alle'; // ein Link ohne g zeigt alle Gruppen
  const sel = K.parseSelection(group), all = sel.length === K.SELECTABLE.length;

  document.documentElement.dataset.design = C.DESIGN || 1;
  $('#title').textContent = C.TITLE;
  if (!key) return noKey();

  // Adresse vollständig halten: das iPhone merkt sie sich für das Symbol, Android liest die gespeicherten Werte
  const query = '?' + new URLSearchParams(all ? { k: key } : { k: key, g: group });
  history.replaceState(null, '', location.pathname + query);
  write(STORE, { k: key, g: group });
  $('#zum-kalender').href = '../' + query;

  P.GlobalWorkerOptions.workerSrc = 'pdfjs/pdf.worker.min.js';
  const started = Date.now();
  let file = null, shown = '', loadedAt = 0, busy = false;

  setupInstall();
  setupActions();
  load();
  // Beim erneuten Öffnen des Symbols nachsehen, ob es Änderungen gibt; nach längerer Zeit die Seite selbst erneuern
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - started > 6 * 3600e3 && navigator.onLine) location.reload();
    else if (Date.now() - loadedAt > 60e3) load();
  });

  function noKey() { $('#app').hidden = $('#actions').hidden = true; $('#stand').textContent = C.SUBTITLE; $('#nokey').hidden = false; }

  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 4000);
  }

  // ---------------- Laden und anzeigen ----------------
  async function load() {
    if (busy) return;
    busy = true;
    const when = t => new Date(t).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) + ' Uhr';
    try {
      let events, stand;
      try {
        const r = await fetch(`${C.API}/api/public/events?k=${encodeURIComponent(key)}`, { cache: 'no-store' });
        if (r.status === 403) return noKey();
        if (!r.ok) throw new Error('HTTP ' + r.status);
        events = (await r.json()).events;
        write(CACHE, { t: Date.now(), events });
        loadedAt = Date.now();
        stand = 'Stand: ' + when(loadedAt);
      } catch (err) {
        const c = read(CACHE);
        if (!c.events) throw err;
        events = c.events;
        stand = 'Keine Verbindung – gespeicherter Stand vom ' + when(c.t);
      }
      const sig = K.today() + JSON.stringify(events);
      if (sig !== shown) { await show(events); shown = sig; }
      $('#stand').textContent = stand;
    } catch (err) {
      console.error(err);
      if (!shown) $('#stand').textContent = 'Der Kalender konnte nicht geladen werden. Bitte später erneut versuchen.';
    } finally { busy = false; }
  }

  async function logo() {
    try {
      const blob = await (await fetch('../logo.png')).blob();
      return await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
    } catch { return null; }
  }

  async function show(raw) {
    const vis = K.visible(sel);
    const doc = window.KAL_PDF.create({
      year: C.YEAR, title: C.TITLE, subtitle: C.SUBTITLE, holidays: K.holidayInfo(C.YEAR), logo: await logo(),
      events: K.mapGroups(raw).filter(e => vis.has(e.grp)).sort(K.sortEvents),
      theme: K.DESIGNS[C.DESIGN || 1].pdf, groups: K.GROUPS.filter(g => vis.has(g.slug)), allGroups: all, returnDoc: true,
    });
    const bytes = doc.output('arraybuffer');
    file = new File([bytes.slice(0)], `FBG-Kalender-${C.YEAR}${all ? '' : '-Auswahl'}.pdf`, { type: 'application/pdf' });

    // Eigene Schriften mitliefern, damit das PDF auf jedem Gerät gleich aussieht
    const task = P.getDocument({ data: bytes, standardFontDataUrl: 'pdfjs/fonts/', useSystemFonts: false, isEvalSupported: false });
    const pdf = await task.promise, sheets = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n), canvas = document.createElement('canvas');
      const view = page.getViewport({ scale: 3400 / page.getViewport({ scale: 1 }).width }); // scharf genug zum Vergrößern
      canvas.width = Math.round(view.width); canvas.height = Math.round(view.height);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `${C.TITLE}, ${n}. Halbjahr`);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: view }).promise;
      const sheet = document.createElement('div');
      sheet.className = 'blatt'; sheet.append(canvas); sheets.push(sheet);
    }
    task.destroy();
    $('#seiten').replaceChildren(...sheets);
    $('#actions').hidden = false;
    $('#tipp').hidden = GERAET === 'computer';
  }

  // ---------------- Vergrößern, Speichern, Teilen ----------------
  function setupActions() {
    if (GERAET !== 'computer') $('#seiten').addEventListener('click', e => {
      const sheet = e.target.closest('.blatt');
      if (!sheet) return;
      const c = sheet.firstChild, a = c.getBoundingClientRect();
      const fx = (e.clientX - a.left) / a.width, fy = (e.clientY - a.top) / a.height;
      const big = sheet.classList.toggle('gross'), b = c.getBoundingClientRect();
      if (big) sheet.scrollLeft = fx * b.width - innerWidth / 2; // angetippte Stelle in die Bildmitte holen
      scrollTo(0, scrollY + b.top + fy * b.height - innerHeight / 2);
    });

    const canShare = GERAET !== 'computer' && navigator.canShare && navigator.canShare({ files: [new File([''], 'a.pdf', { type: 'application/pdf' })] });
    $('#btn-share').hidden = !canShare;
    if (canShare && GERAET === 'iphone') { $('#btn-save').hidden = true; $('#btn-share').textContent = 'PDF teilen oder speichern'; } // beides im Teilen-Menü
    $('#btn-share').addEventListener('click', async () => {
      try { await navigator.share({ files: [file] }); } catch (err) { if (err.name !== 'AbortError') toast('Teilen hat nicht geklappt. Bitte erneut versuchen.'); }
    });
    $('#btn-save').addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
      toast('PDF ist gespeichert ✓');
    });
  }

  // ---------------- Symbol auf dem Startbildschirm ----------------
  function setupInstall() {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* geht auch ohne */ });
    if (GERAET === 'android') {
      const m = document.createElement('link'); m.rel = 'manifest'; m.href = 'manifest.webmanifest'; document.head.append(m);
    }
    if (ALS_APP || GERAET === 'computer') return;
    $('#install').hidden = false;
    document.querySelector(`#install [data-geraet="${GERAET}"]`).hidden = false;
    let prompt = null;
    addEventListener('beforeinstallprompt', e => {
      e.preventDefault(); prompt = e;
      $('#btn-install').hidden = false; $('#android-weg').hidden = true;
    });
    addEventListener('appinstalled', () => { $('#install').hidden = true; toast('Das Symbol liegt jetzt auf dem Startbildschirm ✓'); });
    $('#btn-install').addEventListener('click', async () => {
      if (!prompt) return;
      prompt.prompt();
      const { outcome } = await prompt.userChoice;
      prompt = null; $('#btn-install').hidden = true; // die Nachfrage geht nur einmal, danach hilft die Anleitung
      if (outcome !== 'accepted') $('#android-weg').hidden = false;
    });
  }
})();
