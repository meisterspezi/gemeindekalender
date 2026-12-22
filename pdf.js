// PDF-Erzeugung im Browser (jsPDF): Jahresübersicht A4 quer (2 Halbjahre) + Terminliste
(function () {
  const K = window.KAL;
  const W = 297, H = 210, M = 6;
  const BRAND = [29, 78, 95];
  const INK = [20, 20, 22];
  const MUTED = [77, 77, 85];
  const RED = [192, 0, 13];
  const OFF = [125, 125, 133]; // ausgeblendete Gruppen in der Legende
  const FERIEN = [255, 224, 138];

  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const tint = (c, f) => c.map(v => Math.round(v + (255 - v) * f));

  function fit(doc, text, width) {
    if (doc.getTextWidth(text) <= width) return text;
    let t = text;
    while (t.length > 1 && doc.getTextWidth(t + '…') > width) t = t.slice(0, -1);
    return t.trimEnd() + '…';
  }

  function header(doc, o, sub) {
    let tx = M;
    if (o.logo) { try { doc.addImage(o.logo, 'PNG', M, 3, 12, 12); tx = M + 14.5; } catch (e) { /* ohne Logo */ } }
    const th = o.theme || {};
    doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(...(th.title || BRAND));
    doc.text(`${o.title} – ${sub}`, tx, 7.8);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
    doc.text(`${o.subtitle} · Stand: ${K.fmtLong(K.today())}`, W - M, 7.6, { align: 'right' });
    legend(doc, o, tx, 13.6);
  }

  /** Text in Zeilen umbrechen: an Leerzeichen, Bindestrich, „/“ und weichen Trennstellen, notfalls im Wort */
  function wrap(doc, text, width) {
    const lines = [];
    let line = '';
    const shown = t => t.replace(/\u00ad$/, '-').replace(/\u00ad/g, '').trim();
    const fits = t => doc.getTextWidth(shown(t)) <= width;
    let broken = false;
    for (let part of text.match(/[^\s\-\/\u00ad]*[\s\-\/\u00ad]?/g).filter(Boolean)) {
      if (line && !fits(line + part)) { lines.push(shown(line)); line = ''; }
      while (!fits(part) && part.length > 2) {
        broken = true;
        let n = part.length - 1;
        while (n > 1 && doc.getTextWidth(part.slice(0, n) + '-') > width) n--;
        lines.push(part.slice(0, n) + '-'); part = part.slice(n);
      }
      line += part;
    }
    if (shown(line)) lines.push(shown(line));
    return { lines, broken };
  }

  /** Größte Schrift suchen, bei der die Absätze in w × h passen (einzeilig vor mehrzeilig, ohne Trennung mitten im Wort) */
  function layout(doc, paras, w, h, max, min) {
    const LH = 0.385; // Zeilenhöhe in mm je Punkt
    const at = fs => { doc.setFontSize(fs); const r = paras.map(p => wrap(doc, p, w)); return { fs, lh: fs * LH, lines: r.flatMap(x => x.lines), broken: r.some(x => x.broken) }; };
    if (paras.length === 1) {
      for (let fs = max; fs >= max * 0.78; fs -= 0.1) { const r = at(fs); if (r.lines.length === 1 && r.lh <= h) return r; }
    }
    for (let fs = max; fs >= min; fs -= 0.1) { const r = at(fs); if (!r.broken && r.lines.length * r.lh <= h) return r; }
    const r = at(min); // letzte Rückfallstufe: abschneiden statt überlaufen
    const n = Math.max(1, Math.floor(h / r.lh));
    if (r.lines.length > n) { r.lines = r.lines.slice(0, n); r.lines[n - 1] = r.lines[n - 1].replace(/-$/, '') + '…'; }
    return r;
  }
  function drawLines(doc, r, x, y) {
    doc.setFontSize(r.fs);
    r.lines.forEach((t, i) => doc.text(t, x, y + (i + 0.76) * r.lh));
    return r.lines.length * r.lh;
  }

  /** Legende im Kopf, zeigt zugleich den Filter: ausgeblendete Gruppen sind grau und durchgestrichen */
  function legend(doc, o, x, y) {
    doc.setFont('helvetica', 'bold');
    const names = K.GROUPS.map(g => g.label), BOX = 4.4, GAP = 4.6;
    let size = 9.5;
    const total = () => { doc.setFontSize(size); return names.reduce((n, t) => n + BOX + 1.2 + doc.getTextWidth(t) + GAP, -GAP); };
    while (size > 6 && total() > W - M - x) size -= 0.1;
    K.GROUPS.forEach(g => {
      const on = o.groups.includes(g), w = doc.getTextWidth(g.label);
      if (on) { doc.setFillColor(...rgb(g.color)); doc.roundedRect(x, y - 3.1, BOX, 3.7, 0.6, 0.6, 'F'); }
      else { doc.setDrawColor(...OFF); doc.setLineWidth(0.3); doc.roundedRect(x + 0.15, y - 2.95, BOX - 0.3, 3.4, 0.6, 0.6, 'S'); }
      doc.setTextColor(...(on ? INK : OFF)); doc.text(g.label, x + BOX + 1.2, y);
      if (!on) { doc.setLineWidth(0.4); doc.line(x + BOX + 0.6, y - 1.15, x + BOX + 1.8 + w, y - 1.15); }
      x += BOX + 1.2 + w + GAP;
    });
  }

  const WHITE = [255, 255, 255], DARK = [10, 10, 12];
  /** Füllung eines Blocks; bei zwei Gruppen beide Farben nebeneinander */
  function fill(doc, g, f, x, y, w, h) {
    doc.setFillColor(...tint(rgb(g.color || '#666666'), 1 - f)); doc.rect(x, y, w, h, 'F');
    if (g.color2) { doc.setFillColor(...tint(rgb(g.color2), 1 - f)); doc.rect(x + w / 2, y, w / 2, h, 'F'); }
  }
  function bars(doc, g, b, x, y, w, h) {
    doc.setFillColor(...rgb(g.color || '#666666')); doc.rect(x, y, b, h, 'F');
    if (g.color2) { doc.setFillColor(...rgb(g.color2)); doc.rect(x + w - b, y, b, h, 'F'); }
  }

  function event(doc, item, x0, y0, width, rh) {
    const e = item.e, n = item.b - item.a + 1, g = K.byslug[e.grp] || {}, long = n > 2;
    const x = x0 + item.left * width + 0.15, w = item.width * width - 0.3;
    const y = y0 + (item.a - 1 + (item.top || 0)) * rh + (item.top ? 0.15 : 0.25), h = (item.height || n) * rh - (item.height ? 0.35 : 0.4);
    const max = 9.4, min = 5, time = !long && e.start_time;
    const bar = time ? 0 : long ? 0.9 : 1.9;
    fill(doc, g, 0.18, x, y, w, h);
    if (bar) bars(doc, g, bar, x, y, w, h);
    let iw = w - bar - 0.8 - (g.color2 && bar ? bar + 0.4 : 0.4);
    const tx = x + bar + 0.8;
    const place = K.placeText(e), title = K.softHyphen(e.title), ort = K.softHyphen(place);
    doc.setFont('helvetica', 'bold');
    if (long) { // ab 3 Tagen: Titel im Farbfeld, Zeitraum, Ende
      const head = layout(doc, [title], iw, h * 0.55, max, min), hh = head.lines.length * head.lh + 1.8;
      fill(doc, g, 1, x, y, w, hh);
      doc.setTextColor(...WHITE); drawLines(doc, head, tx, y + 0.9);
      doc.setTextColor(...DARK); doc.setFont('helvetica', 'normal');
      const foot = n > 4 ? layout(doc, [K.untilText(e)], iw, rh * 1.6, max - 0.8, min) : null;
      const fh = foot ? foot.lines.length * foot.lh + 0.9 : 0;
      drawLines(doc, layout(doc, [K.rangeText(e, item.lanes > 2)].concat(ort || []), iw, h - hh - fh - 0.8, max - 0.4, min), tx, y + hh + 0.4);
      if (foot) drawLines(doc, foot, tx, y + h - fh + 0.3);
      return;
    }
    const text = title + (ort ? ` (${ort})` : ''), more = e.end_date && item.lanes < 3 ? [K.rangeText(e)] : [];
    if (g.color2 && time) { doc.setFillColor(...rgb(g.color2)); doc.rect(x + w - 1.6, y, 1.6, h, 'F'); iw -= 1.9; }
    if (time) { // Uhrzeit weiß im Farbfeld, Titel daneben
      const fs = item.height ? 6.6 : item.lanes > 1 ? 7.4 : 8.2;
      doc.setFontSize(fs);
      const bw = doc.getTextWidth('00:00') + 1.8;
      const r = layout(doc, [text].concat(more), iw - bw, h - 0.1, max, min);
      doc.setFillColor(...rgb(g.color)); doc.setTextColor(...WHITE);
      if (item.lanes === 1 || (r.lines.length === 1 && r.fs >= 6.5)) {
        doc.rect(x, y, bw, h, 'F'); doc.setFontSize(fs); doc.text(time, x + 0.9, y + h / 2 + fs * 0.125);
        doc.setTextColor(...DARK); drawLines(doc, r, x + bw + 0.9, y + (h - r.lines.length * r.lh) / 2);
        return;
      }
      // schmale Spur: Titel läuft unter der Uhrzeit weiter
      const f = layout(doc, [`${time} ${text}`].concat(more), iw - 1.4, h - 0.3, 7.6, min), fy = y + (h - f.lines.length * f.lh) / 2, x1 = x + 2.1;
      doc.setFontSize(f.fs);
      const tw = doc.getTextWidth(time);
      doc.rect(x, y, 1.4, h, 'F'); doc.rect(x + 1.3, y, tw + 1.3, fy - y + f.lh, 'F');
      doc.text(time, x1, fy + 0.76 * f.lh);
      doc.setTextColor(...DARK);
      doc.text(f.lines[0].slice(time.length).trim(), x1 + tw + 1, fy + 0.76 * f.lh);
      f.lines.slice(1).forEach((t, i) => doc.text(t, x1, fy + (i + 1.76) * f.lh));
      return;
    }
    doc.setTextColor(...DARK);
    const r = layout(doc, [text].concat(more), iw, h - 0.1, max, min);
    drawLines(doc, r, tx, y + (h - r.lines.length * r.lh) / 2);
  }

  function halfYear(doc, o, half) {
    header(doc, o, half === 0 ? '1. Halbjahr' : '2. Halbjahr');
    const top = 17, headH = 6, bottom = H - 4.5, gap = 1.2;
    const cw = (W - 2 * M + gap) / 6, w = cw - gap;
    const rh = (bottom - top - headH) / 31;
    const th = o.theme || { mFill: INK, mInk: [255, 255, 255] };
    for (let c = 0; c < 6; c++) {
      const m = half * 6 + c, x = M + c * cw, y0 = top + headH;
      doc.setFillColor(...th.mFill); doc.rect(x, top, w, headH, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...th.mInk);
      doc.text(K.MONTHS[m], x + 1.8, top + 4.4);
      const items = K.wallMonth(o.events, o.year, m);
      const days = new Date(o.year, m + 1, 0).getDate();
      const labeled = new Set();
      for (let d = 1; d <= 31; d++) {
        const y = y0 + (d - 1) * rh;
        if (d > days) continue;
        const ds = `${o.year}-${K.pad(m + 1)}-${K.pad(d)}`, wd = K.wd(ds), hol = (o.holidays || {})[ds] || {};
        if (wd === 0 || wd === 6) { doc.setFillColor(243, 243, 247); doc.rect(x, y, w, rh, 'F'); }
        if (hol.ferien) { doc.setFillColor(...FERIEN); doc.rect(x, y, 1.1, rh, 'F'); }
        doc.setDrawColor(222, 222, 228); doc.setLineWidth(0.12); doc.line(x, y, x + w, y);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...(hol.feiertag ? RED : INK));
        doc.text(String(d), x + 4.8, y + rh / 2 + 1.1, { align: 'right' });
        doc.setFont('helvetica', wd === 0 || hol.feiertag ? 'bold' : 'normal'); doc.setFontSize(7.2);
        doc.text(K.WD[wd], x + 5.2, y + rh / 2 + 1);
        if (items.some(i => i.a <= d && i.b >= d)) continue;
        let label = '';
        if (hol.feiertag) label = hol.feiertag;
        else if (hol.ferien && !labeled.has(hol.ferien)) { labeled.add(hol.ferien); label = hol.ferien; }
        if (label) {
          doc.setFont('helvetica', hol.feiertag ? 'bold' : 'normal'); doc.setFontSize(7.6);
          if (!hol.feiertag) doc.setTextColor(91, 71, 0);
          doc.text(fit(doc, label, w - 10.4), x + 10, y + rh / 2 + 1);
        }
      }
      items.forEach(i => event(doc, i, x + 9.2, y0, w - 9.4, rh));
      doc.setDrawColor(190, 190, 198); doc.setLineWidth(0.2); doc.rect(x, top, w, bottom - top, 'S');
    }
  }

  function list(doc, o) {
    const cols = [
      { t: 'Datum', w: 40 }, { t: 'Zeit', w: 30 }, { t: 'Termin', w: 92 }, { t: 'Gruppe', w: 48 }, { t: 'Ort', w: W - 2 * M - 210 },
    ];
    const rowH = 6.4, top = 22;
    let y = top, page = 0, lastMonth = '';
    const head = () => {
      header(doc, o, 'Terminliste' + (page > 0 ? ' (Fortsetzung)' : ''));
      let x = M;
      doc.setFillColor(...BRAND); doc.rect(M, 15.5, W - 2 * M, 6, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(255, 255, 255);
      cols.forEach(c => { doc.text(c.t, x + 2.5, 19.6); x += c.w; });
      y = top + 1;
    };
    head();
    o.events.forEach(e => {
      const mon = e.start_date.slice(0, 7);
      const needMonth = mon !== lastMonth;
      if (y + rowH * (needMonth ? 2 : 1) > H - M - 4) {
        doc.addPage('a4', 'landscape'); page++; head();
      }
      if (needMonth) {
        lastMonth = mon;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...BRAND);
        doc.text(`${K.MONTHS[Number(mon.slice(5, 7)) - 1]} ${mon.slice(0, 4)}`, M + 1, y + 4.6);
        y += rowH;
      }
      const c = rgb((K.byslug[e.grp] || {}).color || '#888888');
      doc.setFillColor(...tint(c, 0.85)); doc.rect(M, y, W - 2 * M, rowH - 0.4, 'F');
      doc.setFillColor(...c); doc.rect(M, y, 1.4, rowH - 0.4, 'F');
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...INK);
      const vals = [
        K.dateText(e), K.timeText(e).replace(' Uhr', '') + (e.start_time ? ' Uhr' : ''), e.title,
        (K.byslug[e.grp] || {}).label || e.grp, e.location || '',
      ];
      let x = M;
      vals.forEach((v, i) => {
        doc.setFont('helvetica', i === 2 ? 'bold' : 'normal');
        doc.text(fit(doc, v, cols[i].w - 4), x + 2.5, y + 4.2);
        x += cols[i].w;
      });
      y += rowH;
    });
  }

  function create(o) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    doc.setProperties({ title: `${o.title} – FBG Eichstätt`, author: 'FBG Eichstätt', creator: 'Gemeindekalender' });
    halfYear(doc, o, 0);
    doc.addPage('a4', 'landscape');
    halfYear(doc, o, 1);
    if (o.withList) { doc.addPage('a4', 'landscape'); list(doc, o); } // Terminliste nur auf Wunsch
    const name = `FBG-Kalender-${o.year}${o.allGroups ? '' : '-Auswahl'}.pdf`;
    if (o.returnDoc) return doc;
    doc.save(name);
  }

  window.KAL_PDF = { create };
})();
