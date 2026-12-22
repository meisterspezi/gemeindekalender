// PDF-Erzeugung im Browser (jsPDF): Jahresübersicht A4 quer (2 Halbjahre) + Terminliste
(function () {
  const K = window.KAL;
  const W = 297, H = 210, M = 8;
  const BRAND = [29, 78, 95];
  const INK = [20, 20, 22];
  const MUTED = [77, 77, 85];
  const RED = [192, 0, 13];
  const FERIEN = [255, 215, 102];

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
    if (o.logo) { try { doc.addImage(o.logo, 'PNG', M, 2.6, 12, 12); tx = M + 14.5; } catch (e) { /* ohne Logo */ } }
    const th = o.theme || {};
    doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(...(th.title || BRAND));
    doc.text(`${o.title} – ${sub}`, tx, 11.2);
    if (th.rule) { doc.setFillColor(...th.rule); doc.rect(tx, 13, 40, 0.8, 'F'); }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
    const auswahl = o.allGroups ? 'alle Gruppen' : o.groups.map(g => g.label).join(', ');
    doc.text(fit(doc, `${o.subtitle} · Auswahl: ${auswahl}`, 150), W - M, 8.5, { align: 'right' });
    doc.text('Stand: ' + K.fmtLong(K.today()), W - M, 12.5, { align: 'right' });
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

  function legend(doc, o, y) {
    let x = M;
    const size = 7;
    const tag = (text, fill, ink) => {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(size);
      const w = doc.getTextWidth(text) + 3.4;
      doc.setFillColor(...fill); doc.roundedRect(x, y - 3.3, w, 4.6, 0.7, 0.7, 'F');
      doc.setTextColor(...ink); doc.text(text, x + 1.7, y);
      x += w + 1.4;
    };
    o.groups.forEach(g => tag(g.label, rgb(g.color), g.ink ? rgb(g.ink) : [255, 255, 255]));
    if (o.holidays && !o.noFerienLegend) {
      tag('Schulferien', FERIEN, INK);
      doc.setTextColor(...RED); doc.text('Feiertag', x + 1, y);
    }
  }

  function event(doc, item, x0, y0, width, rh) {
    const e = item.e, g = K.byslug[e.grp] || {}, c = rgb(g.color || '#666666'), ink = g.ink ? rgb(g.ink) : [255, 255, 255];
    const n = item.b - item.a + 1;
    const x = x0 + item.left * width + 0.15, w = item.width * width - 0.3;
    const y = y0 + (item.a - 1) * rh + 0.3, h = n * rh - 0.45;
    const pad = 0.8, iw = w - 2 * pad, max = 7.6, min = 4.6;
    const place = K.placeText(e), title = K.softHyphen(e.title), ort = K.softHyphen(place);
    doc.setFont('helvetica', 'bold');
    if (n > 2) { // ab 3 Tagen: Kopf, Zeitraum, Ende
      doc.setFillColor(...tint(c, 0.83)); doc.setDrawColor(...c); doc.setLineWidth(0.45);
      doc.rect(x + 0.22, y + 0.22, w - 0.45, h - 0.45, 'FD');
      const head = layout(doc, [title], iw, h * 0.55, max, min);
      const hh = Math.max(rh - 0.5, head.lines.length * head.lh + 1.2);
      doc.setFillColor(...c); doc.rect(x, y, w, hh, 'F');
      doc.setTextColor(...ink); drawLines(doc, head, x + pad, y + (hh - head.lines.length * head.lh) / 2);
      const foot = n > 4 ? layout(doc, [K.untilText(e)], iw, rh * 1.6, max - 0.6, min) : null;
      const fh = foot ? foot.lines.length * foot.lh + 0.9 : 0;
      const body = layout(doc, [K.rangeText(e, item.lanes > 2)].concat(ort || []), iw, h - hh - fh - 0.8, max - 0.4, min);
      doc.setTextColor(...INK); drawLines(doc, body, x + pad, y + hh + 0.6);
      if (foot) { doc.setFillColor(...c); doc.rect(x, y + h - fh, w, fh, 'F'); doc.setTextColor(...ink); drawLines(doc, foot, x + pad, y + h - fh + 0.45); }
      return;
    }
    doc.setFillColor(...c); doc.roundedRect(x, y, w, h, 0.5, 0.5, 'F');
    const text = (e.start_time ? e.start_time + ' ' : '') + title + (ort ? ` (${ort})` : '');
    const r = layout(doc, e.end_date && item.lanes < 3 ? [text, K.rangeText(e)] : [text], iw, h - 0.2, max, min);
    doc.setTextColor(...ink); drawLines(doc, r, x + pad, y + (h - r.lines.length * r.lh) / 2);
  }

  function halfYear(doc, o, half) {
    header(doc, o, half === 0 ? '1. Halbjahr' : '2. Halbjahr');
    const top = 16.5, headH = 6.5, bottom = H - 11.5, gap = 1.2;
    const cw = (W - 2 * M + gap) / 6, w = cw - gap;
    const rh = (bottom - top - headH) / 31;
    const th = o.theme || { mFill: INK, mInk: [255, 255, 255] };
    for (let c = 0; c < 6; c++) {
      const m = half * 6 + c, x = M + c * cw, y0 = top + headH;
      doc.setFillColor(...th.mFill); doc.rect(x, top, w, headH, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...th.mInk);
      doc.text(K.MONTHS[m], x + w / 2, top + 4.6, { align: 'center' });
      const items = K.wallMonth(o.events, o.year, m);
      const days = new Date(o.year, m + 1, 0).getDate();
      const labeled = new Set();
      for (let d = 1; d <= 31; d++) {
        const y = y0 + (d - 1) * rh;
        if (d > days) { doc.setFillColor(228, 228, 232); doc.rect(x, y, w, rh, 'F'); continue; }
        const ds = `${o.year}-${K.pad(m + 1)}-${K.pad(d)}`, wd = K.wd(ds), hol = (o.holidays || {})[ds] || {};
        if (wd === 0 || wd === 6) { doc.setFillColor(226, 226, 233); doc.rect(x, y, w, rh, 'F'); }
        if (hol.ferien) { doc.setFillColor(...FERIEN); doc.rect(x, y, 1.1, rh, 'F'); }
        doc.setDrawColor(200, 200, 208); doc.setLineWidth(0.12); doc.line(x, y + rh, x + w, y + rh);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...(hol.feiertag ? RED : INK));
        doc.text(String(d), x + 4.9, y + rh / 2 + 1, { align: 'right' });
        doc.setFont('helvetica', wd === 0 || hol.feiertag ? 'bold' : 'normal'); doc.setFontSize(7);
        doc.text(K.WD[wd], x + 5.6, y + rh / 2 + 0.95);
        if (items.some(i => i.a <= d && i.b >= d)) continue;
        let label = '';
        if (hol.feiertag) label = hol.feiertag;
        else if (hol.ferien && !labeled.has(hol.ferien)) { labeled.add(hol.ferien); label = hol.ferien; }
        if (label) {
          doc.setFont('helvetica', hol.feiertag ? 'bold' : 'normal'); doc.setFontSize(6.6);
          if (!hol.feiertag) doc.setTextColor(91, 71, 0);
          doc.text(fit(doc, label, w - 11), x + 10.6, y + rh / 2 + 0.9);
        }
      }
      items.forEach(i => event(doc, i, x + 9.8, y0, w - 10, rh));
      doc.setDrawColor(120, 120, 130); doc.setLineWidth(0.2); doc.rect(x, top, w, bottom - top, 'S');
    }
    legend(doc, o, H - 5.6);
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
        legend(doc, { ...o, noFerienLegend: true }, H - M - 1.5);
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
    legend(doc, { ...o, noFerienLegend: true }, H - M - 1.5);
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
