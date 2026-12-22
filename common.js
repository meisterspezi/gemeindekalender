// Gemeinsame Daten und Hilfsfunktionen für öffentliche Seite, PDF und Admin
(function () {
  // Gruppenfarben: kräftig genug für weiße Schrift (Kontrast mind. 5:1); im Kalender als heller Ton mit kräftigem Rand
  // includes: frühere Gruppen, die in dieser aufgegangen sind (Kürzel bleiben in Datenbank und Abo-Links gültig)
  const GROUPS = [
    { slug: 'fuer-alle',        label: 'Freie-Baptisten-Termine', color: '#141416', always: true },
    { slug: 'kinder',           label: 'Kinder',                color: '#16763A' },
    { slug: 'jugend',           label: 'Jugend',                color: '#C24400' },
    { slug: 'junge-erwachsene', label: 'Junge Erwachsene',      color: '#00729B' },
    { slug: 'maenner',          label: 'Männer',                color: '#1B3CC4' },
    { slug: 'frauen',           label: 'Frauen',                color: '#C4124F' },
    { slug: 'mission',          label: 'Mission und Konferenzen', color: '#74492A', includes: ['pastor'] },
  ];
  /** Termine für zwei Gruppen zugleich (Kürzel der Datenbank): keine eigene Gruppe, gehören zu beiden (of) und zeigen beide Farben */
  const SHARED = [
    { slug: 'kinder-jugend', label: 'Kinder und Jugend', of: ['kinder', 'jugend'] },
    { slug: 'ehepaare', label: 'Männer und Frauen', of: ['maenner', 'frauen'] },
  ].map(s => { const [a, b] = s.of.map(x => GROUPS.find(g => g.slug === x)); return { ...s, color: a.color, color2: b.color }; });
  const SELECTABLE = GROUPS.filter(g => !g.always).map(g => g.slug);
  const PRESETS = {
    gemeinde: { label: 'Nur Gemeinde', groups: ['mission'] },
    familie: { label: 'Familie', groups: ['mission', 'kinder', 'jugend', 'maenner', 'frauen'] },
    alles: { label: 'Alles', groups: SELECTABLE.slice() },
  };
  /** Gruppenname oder Kürzel -> Kürzel; frühere Namen gelten weiter (alte Excel-Dateien) */
  const OLD_LABELS = { 'pastor & überregional': 'mission', konferenzen: 'mission', 'mission & einsätze': 'mission', 'für alle': 'fuer-alle', 'kinder + jugend': 'kinder-jugend' };
  function groupSlug(text) {
    const n = String(text || '').trim().toLowerCase();
    return OLD_LABELS[n] || (GROUPS.concat(SHARED).find(g => g.slug === n || (g.includes || []).includes(n) || g.label.toLowerCase() === n) || {}).slug || null;
  }
  /** Termine mit früherem Gruppenkürzel der heutigen Gruppe zuordnen; dbGrp behält den Wert aus der Datenbank */
  const mapGroups = events => events.map(e => ({ ...e, dbGrp: e.grp, grp: groupSlug(e.grp) || e.grp }));
  /** Gruppenkürzel für den Abo-Link, inklusive der darin aufgegangenen Gruppen und gemeinsamer Termine */
  const feedGroups = selected => GROUPS.filter(g => selected.includes(g.slug)).flatMap(g => [g.slug, ...(g.includes || [])])
    .concat(SHARED.filter(s => s.of.some(x => selected.includes(x))).map(s => s.slug));
  const byslug = Object.fromEntries(GROUPS.concat(SHARED).map(g => [g.slug, g]));

  /** gewählte Gruppen -> sichtbare Gruppen (inkl. Freie-Baptisten-Termine und gemeinsamer Termine zweier Gruppen) */
  function visible(selected) {
    const v = new Set(selected.filter(s => SELECTABLE.includes(s)));
    v.add('fuer-alle');
    SHARED.forEach(s => { if (s.of.some(x => v.has(x))) v.add(s.slug); });
    return v;
  }

  // ---------- Feiertage & Schulferien Bayern (nur Anzeige) ----------
  // Quelle: Bayerisches Kultusministerium (km.bayern.de), Stand Nov. 2026
  const FEIERTAGE = {
    2027: [
      ['2027-01-01', 'Neujahr'], ['2027-01-06', 'Heilige Drei Könige'], ['2027-03-26', 'Karfreitag'],
      ['2027-03-28', 'Ostersonntag'], ['2027-03-29', 'Ostermontag'], ['2027-05-01', 'Tag der Arbeit'],
      ['2027-05-06', 'Christi Himmelfahrt'], ['2027-05-16', 'Pfingstsonntag'], ['2027-05-17', 'Pfingstmontag'],
      ['2027-05-27', 'Fronleichnam'], ['2027-08-15', 'Mariä Himmelfahrt'], ['2027-10-03', 'Tag der Deutschen Einheit'],
      ['2027-11-01', 'Allerheiligen'], ['2027-11-17', 'Buß- und Bettag (schulfrei)'],
      ['2027-12-25', '1. Weihnachtstag'], ['2027-12-26', '2. Weihnachtstag'],
    ],
  };
  const FERIEN = {
    2027: [
      ['2026-12-24', '2027-01-08', 'Weihnachtsferien'], ['2027-02-08', '2027-02-12', 'Frühjahrsferien'],
      ['2027-03-22', '2027-04-02', 'Osterferien'], ['2027-05-18', '2027-05-28', 'Pfingstferien'],
      ['2027-08-02', '2027-09-13', 'Sommerferien'], ['2027-11-02', '2027-11-05', 'Herbstferien'],
      ['2027-12-24', '2028-01-07', 'Weihnachtsferien'],
    ],
  };
  function holidayInfo(year) {
    const map = {};
    (FEIERTAGE[year] || []).forEach(([d, n]) => { (map[d] = map[d] || {}).feiertag = n; });
    (FERIEN[year] || []).forEach(([a, b, n]) => {
      for (let d = a; d <= b; d = addDays(d, 1)) (map[d] = map[d] || {}).ferien = n;
    });
    return map;
  }

  // ---------- Datum ----------
  const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const WDL = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  const wd = s => parse(s).getDay();
  const dayDiff = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
  const fmtShort = s => `${s.slice(8, 10)}.${s.slice(5, 7)}.`;
  const fmtLong = s => `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}`;
  const today = () => iso(new Date());

  function timeText(e) {
    if (!e.start_time) return e.end_date ? 'mehrtägig' : 'ganztägig';
    return e.end_time ? `${e.start_time}–${e.end_time} Uhr` : `${e.start_time} Uhr`;
  }
  /** Ort für die Jahresansicht: Ingolstadt als „IN“, Landshut als „LA“. Eichstätt (Gemeindeort) wird nicht angezeigt,
   *  außer beim JET-Wochenende („EI“), weil es an wechselnden Orten stattfindet */
  function placeText(e) {
    const p = String(e.location || '').trim();
    if (/^Eichstätt$/i.test(p)) return /^JET\b/.test(e.title) ? 'EI' : '';
    return p.replace(/\bIngolstadt\b/g, 'IN').replace(/\bLandshut\b/g, 'LA');
  }
  function dateText(e) {
    if (e.end_date) return `${WD[wd(e.start_date)]} ${fmtShort(e.start_date)} – ${WD[wd(e.end_date)]} ${fmtShort(e.end_date)}`;
    return `${WD[wd(e.start_date)]} ${fmtShort(e.start_date)}`;
  }
  /** Alle Tage, an denen ein Termin stattfindet */
  function eventDays(e) {
    const out = [e.start_date];
    if (e.end_date) for (let d = addDays(e.start_date, 1); d <= e.end_date; d = addDays(d, 1)) out.push(d);
    return out;
  }
  /** Anordnung eines Monats im Wandkalender (Webseite und PDF): jeder Termin ist ein Block von Tag a bis Tag b.
   *  Überschneiden sich Termine, teilen sie sich die Spaltenbreite (left/width als Anteil 0–1, lanes = Spuren) */
  function wallMonth(events, year, m) {
    const first = `${year}-${pad(m + 1)}-01`;
    const days = new Date(year, m + 1, 0).getDate();
    const last = `${year}-${pad(m + 1)}-${pad(days)}`;
    const items = events
      .filter(e => e.start_date <= last && (e.end_date || e.start_date) >= first)
      .map(e => {
        const end = e.end_date || e.start_date;
        return { e, a: e.start_date < first ? 1 : Number(e.start_date.slice(8)), b: end > last ? days : Number(end.slice(8)) };
      })
      .sort((x, y) => x.a - y.a || (y.b - y.a) - (x.b - x.a) || sortEvents(x.e, y.e));
    for (let i = 0; i < items.length;) {
      let j = i + 1, max = items[i].b;
      while (j < items.length && items[j].a <= max) { max = Math.max(max, items[j].b); j++; }
      const group = items.slice(i, j), ends = [];
      group.forEach(x => {
        let l = ends.findIndex(b => b < x.a);
        if (l < 0) l = ends.length;
        ends[l] = x.b; x.lane = l;
      });
      const lanes = ends.length;
      group.forEach(x => {
        let span = 1; // freie Spuren rechts daneben mitbenutzen
        while (x.lane + span < lanes && !group.some(z => z.lane === x.lane + span && z.a <= x.b && z.b >= x.a)) span++;
        x.lanes = lanes; x.left = x.lane / lanes; x.width = span / lanes;
      });
      // Zwei eintägige Termine am selben Tag: untereinander in voller Breite (top/height als Anteil der Zeile)
      if (group.length === 2 && group.every(x => x.a === x.b)) {
        group.forEach((x, k) => { x.lanes = 1; x.left = 0; x.width = 1; x.top = k / 2; x.height = .5; });
      }
      i = j;
    }
    return items;
  }
  /** Zeitraum eines mehrtägigen Termins: „Mo–Fr 17.–21.“, über den Monat hinaus „30.07.–02.08.“ */
  function rangeText(e, short) {
    const days = e.start_date.slice(0, 7) === e.end_date.slice(0, 7)
      ? `${Number(e.start_date.slice(8))}.–${Number(e.end_date.slice(8))}.` : `${fmtShort(e.start_date)}–${fmtShort(e.end_date)}`;
    return short ? days : `${WD[wd(e.start_date)]}–${WD[wd(e.end_date)]} ${days}`;
  }
  const untilText = e => `bis ${WD[wd(e.end_date)]} ${Number(e.end_date.slice(8))}. ${MONTHS[Number(e.end_date.slice(5, 7)) - 1]}`;
  /** Weiche Trennstellen in den üblichen zusammengesetzten Wörtern */
  const softHyphen = t => String(t).replace(/(Gemeinde|Erziehungs|Fußball|Freizeit|Frauen|Männer|Pastoren|Prediger|Jugend|Kinder|Wochen|Missions|Transnis|Konfe|Entde|Ober|Öster|Gaimers|Röt|Nürn|Ham|Land)(?=[a-zäöüß]{3,})/g, '$1\u00ad');

  const sortEvents = (a, b) => (a.start_date + (a.start_time || '00:00') + a.title).localeCompare(b.start_date + (b.start_time || '00:00') + b.title);

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function loadScript(src) {
    return new Promise((res, rej) => {
      if (document.querySelector(`script[src="${src}"]`)) return res();
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('Laden fehlgeschlagen: ' + src));
      document.head.appendChild(s);
    });
  }

  // Designs (Web + PDF)
  const DESIGNS = {
    1: { name: 'Weiß & Klar',     pdf: { mFill: [255, 255, 255], mInk: [20, 20, 22], title: [20, 20, 22] } },
    2: { name: 'Schwarz & Edel',  pdf: { mFill: [29, 29, 31],   mInk: [255, 255, 255], mLine: null, title: [29, 29, 31], rule: [227, 6, 19] } },
    3: { name: 'Rot & Lebendig',  pdf: { mFill: [215, 0, 21],   mInk: [255, 255, 255], mLine: null, title: [215, 0, 21] } },
  };

  window.KAL = { DESIGNS,
    GROUPS, SHARED, SELECTABLE, PRESETS, byslug, groupSlug, mapGroups, feedGroups, visible, holidayInfo, FEIERTAGE, FERIEN,
    WD, WDL, MONTHS, pad, iso, parse, addDays, wd, dayDiff, fmtShort, fmtLong, today, timeText, dateText, placeText,
    eventDays, sortEvents, wallMonth, rangeText, untilText, softHyphen, esc, loadScript,
  };
})();
