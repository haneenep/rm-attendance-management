import { Imp, Filters, SITE, buildView, dlabel, dateHeaderLabel, fmt, MON, effectiveAttendanceStatus, effectiveWorkMinutes } from './attendance';

export async function loadLogo(url: string) {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

// A3 landscape (420 x 297 mm). Column widths are measured from the real text so nothing is ever cut off ("Clo...", "St...").
export async function exportPdf(c: Imp, F: Filters) {
  const { dates, emps, map, overrideMap, off } = buildView(c, F);
  if (!dates.length || !emps.length) return alert('Nothing to export for the current filters.');
  const { jsPDF } = await import('jspdf'); const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
  const lw = 30, logo = await loadLogo('/logo/NISM%20%26%20RM%20NEW%20ICON.png');
  const dt = (e: (typeof emps)[number]) => e.dept;
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 10;
  const navy: [number, number, number] = [25, 48, 138], lb: [number, number, number] = [229, 234, 253];
  const BODY = 7.2, HEAD = 7, PAD = 1.4, SAFE = 1.2;

  const HEADS = ['Clock In', 'Clock Out', 'Total Hours', 'Status', 'Reason'];
  const cellsFor = (e: (typeof emps)[number], d: string) => {
    const r = map[e.id + '|' + d], st = effectiveAttendanceStatus(d, r, e.dept, c.leaveDates, overrideMap[e.id + '|' + d]);
    return [fmt(r?.in ?? null) || '-', fmt(r?.out ?? null) || '-', fmt(effectiveWorkMinutes(d, e.dept, r, overrideMap[e.id + '|' + d])) || '-', st.code, st.reason || '-'];
  };

  // --- measure ---
  const textW = (t: string, bold: boolean, size: number) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); return doc.getTextWidth(t); };
  const widths = HEADS.map((h, i) => {
    let w = textW(h, true, HEAD);
    emps.forEach(e => dates.forEach(d => { if (!off.has(d)) w = Math.max(w, textW(cellsFor(e, d)[i], false, BODY)); }));
    return Math.ceil((w + 2 * PAD + SAFE) * 2) / 2;
  });
  const GROUP = widths.reduce((a, b) => a + b, 0);
  const OFF = Math.ceil((Math.max(textW('Weekly Off', true, HEAD), textW('DATE 28 OCT', true, HEAD + 0.5)) + 2 * PAD + SAFE) * 2) / 2;
  const EMP_ID = Math.min(38, Math.max(24, Math.ceil(Math.max(...emps.map(e => textW(e.id, false, BODY)), textW('EMPLOYEE ID', true, HEAD)) + 2 * PAD + SAFE)));
  const EMP_NAME = Math.min(72, Math.max(48, Math.ceil(Math.max(...emps.map(e => textW(e.name, false, BODY)), textW('EMPLOYEE NAME', true, HEAD)) + 2 * PAD + SAFE)));
  const EMP_DEPT = Math.min(60, Math.max(38, Math.ceil(Math.max(...emps.map(e => textW(dt(e), false, BODY)), textW('DEPARTMENT', true, HEAD)) + 2 * PAD + SAFE)));
  const gw = (d: string) => (off.has(d) ? OFF : GROUP);

  // --- split date groups across A3 pages ---
  const avail = W - 2 * M - EMP_ID - EMP_NAME - EMP_DEPT, pages: string[][] = []; let cur: string[] = [], used = 0;
  dates.forEach(d => {
    if (cur.length && used + gw(d) > avail) { pages.push(cur); cur = []; used = 0; }
    cur.push(d); used += gw(d);
  });
  if (cur.length) pages.push(cur);

  const months = [...new Set(dates.map(d => MON[+d.slice(5, 7) - 1]))].join(' / '), years = [...new Set(dates.map(d => d.slice(0, 4)))].join(' / ');
  const dept = F.d === 'all' ? '' : F.d;
  const hasDup = emps.some(e => dates.some(d => map[e.id + '|' + d]?.dup));
  const TOP = 40;

  pages.forEach((pd, pi) => {
    const cs: Record<number, object> = { 0: { cellWidth: EMP_ID, halign: 'left' }, 1: { cellWidth: EMP_NAME, halign: 'left' }, 2: { cellWidth: EMP_DEPT, halign: 'left' } };
    let col = 3;
    pd.forEach(d => (off.has(d) ? [OFF] : widths).forEach(w => { cs[col++] = { cellWidth: w }; }));
    const dateLabel = (d: string) => dateHeaderLabel(d);
    if (pi > 0) doc.addPage();
    autoTable(doc, {
      startY: TOP, margin: { left: M, right: M, top: TOP, bottom: 16 }, theme: 'grid', tableWidth: EMP_ID + EMP_NAME + EMP_DEPT + pd.reduce((s, d) => s + gw(d), 0), columnStyles: cs,
      head: [
        [{ content: 'EMPLOYEE ID', rowSpan: 2, styles: { halign: 'left', valign: 'middle' } }, { content: 'EMPLOYEE NAME', rowSpan: 2, styles: { halign: 'left', valign: 'middle' } }, { content: 'DEPARTMENT', rowSpan: 2, styles: { halign: 'left', valign: 'middle' } }, ...pd.map(d => ({ content: dateLabel(d), colSpan: off.has(d) ? 1 : 5 }))],
        pd.flatMap(d => (off.has(d) ? ['Status'] : HEADS)),
      ],
      body: emps.map(e => [e.id, e.name, dt(e), ...pd.flatMap(d => {
        if (off.has(d)) return ['W'];
        const cells = cellsFor(e, d);
        if (map[e.id + '|' + d]?.dup) cells[0] += ' *';
        return cells;
      })]),
      styles: { fontSize: BODY, cellPadding: { top: 1.1, bottom: 1.1, left: PAD, right: PAD }, halign: 'center', valign: 'middle', lineColor: [169, 175, 192], lineWidth: 0.2, overflow: 'linebreak', textColor: [28, 34, 48], minCellHeight: 5.6 },
      headStyles: { fillColor: navy, textColor: 255, fontStyle: 'bold', halign: 'center', fontSize: HEAD },
      alternateRowStyles: { fillColor: [246, 248, 252] },
      didParseCell: h => {
        if (h.section === 'head' && h.row.index === 1) { h.cell.styles.fillColor = lb; h.cell.styles.textColor = navy; }
        if (h.section === 'body' && h.column.index <= 2) h.cell.styles.halign = 'left';
        if (h.section === 'body' && h.column.index > 2) {
          const t = String(h.cell.raw);
          if (t === 'A') { h.cell.styles.textColor = [179, 38, 30]; h.cell.styles.fontStyle = 'bold'; }
          if (t === 'OT') { h.cell.styles.textColor = [154, 103, 0]; h.cell.styles.fillColor = [255, 243, 214]; h.cell.styles.fontStyle = 'bold'; }
          if (t === 'W' || t === 'L') h.cell.styles.textColor = [110, 118, 140];
        }
      },
      didDrawPage: () => {
        if (logo) doc.addImage(logo, 'PNG', M, 4, lw, 16);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(...navy); doc.text('MONTHLY EMPLOYEE TIME CARD', M + (logo ? lw + 5 : 0), 14);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(70);
        doc.text(`Month: ${months}    Year: ${years}${dept ? '    Department: ' + dept : ''}    Generated: ${new Date().toLocaleDateString()}    Source: ${c.name}`, M, 25);
        doc.text(`Dates ${dlabel(pd[0])} – ${dlabel(pd[pd.length - 1])} (${pi + 1}/${pages.length} column groups).  "-" = no attendance recorded.  P = Present, OT = Overtime (RM/NISM-HEAD OFFICE leave day), A = Absent, W = Friday leave, L = additional head-office leave.${hasDup ? '  * = duplicate rows flagged (first record kept).' : ''}`, M, 30.5);
        doc.setDrawColor(255, 0, 0); doc.setLineWidth(0.9); doc.line(M, 33.2, W - M, 33.2);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...navy); doc.text(SITE, W - M, 14, { align: 'right' });
      },
    });
  });
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90);
    doc.setFillColor(25, 48, 138); doc.rect(0, H - 3, W * 0.66, 3, 'F'); doc.setFillColor(255, 0, 0); doc.rect(W * 0.66, H - 3, W * 0.34, 3, 'F');
    doc.text(SITE, M, H - 9); doc.text(`Page ${i} of ${n}`, W / 2, H - 9, { align: 'center' });
  }
  doc.save(`Monthly_Time_Card_${dates[0]}_${dates[dates.length - 1]}.pdf`);
}
