import * as XLSX from 'xlsx';
import { Imp, SITE, hm, dlabel, monthlySummary } from './attendance';
import { loadLogo } from './pdf';

// Employees tab data: totals over the whole open time card (every date in the import), same rules as the time card.
export const SUMMARY_HEAD = ['Employee ID', 'Employee Name', 'Department', 'Days Worked', 'Total Working Hours', 'Total Excess Hours', 'Total Shortage Hours', 'Net Hours (Excess - Shortage)'];
export function summaryData(c: Imp) {
  const sm = monthlySummary(c, 'all', 'all'), zero = { days: 0, work: 0, excess: 0, shortage: 0 };
  const rows = [...c.emps].sort((a, b) => a.name.localeCompare(b.name)).map(e => ({ ...e, ...(sm[e.id] ?? zero) }));
  const tot = rows.reduce((t, r) => ({ days: t.days + r.days, work: t.work + r.work, excess: t.excess + r.excess, shortage: t.shortage + r.shortage }), { ...zero });
  const a = c.dates[0], b = c.dates[c.dates.length - 1];
  const period = a ? `${dlabel(a)} ${a.slice(0, 4)} – ${dlabel(b)} ${b.slice(0, 4)}` : '—';
  const netHours = (shortage: number, excess: number) => {
    const net = excess - shortage;
    return `${net < 0 ? '-' : ''}${hm(Math.abs(net))}`;
  };
  const cells = (r: (typeof rows)[number]) => [r.id, r.name, r.dept, r.days, hm(r.work), hm(r.excess), hm(r.shortage), netHours(r.shortage, r.excess)];
  const totalRow = ['', 'TOTAL', '', tot.days, hm(tot.work), hm(tot.excess), hm(tot.shortage), netHours(tot.shortage, tot.excess)];
  return { rows, tot, period, cells, totalRow };
}

export function exportSummaryExcel(c: Imp) {
  const { rows, period, cells, totalRow } = summaryData(c);
  if (!rows.length) return alert('Nothing to export.');
  const sheet = XLSX.utils.aoa_to_sheet([[`${SITE} — Employees Attendance Summary`], [`Source: ${c.name} | Period: ${period}${c.attendanceOverrides?.length ? ' | Manual present corrections credit 10:00 hours each' : ''}${c.leaveDates?.length ? ` | Extra head-office leave: ${c.leaveDates.join(', ')}` : ''}`], SUMMARY_HEAD, ...rows.map(cells), totalRow]);
  sheet['!cols'] = [{ wch: 16 }, { wch: 28 }, { wch: 22 }, { wch: 13 }, { wch: 20 }, { wch: 19 }, { wch: 21 }, { wch: 30 }];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, sheet, 'Employees Summary');
  XLSX.writeFile(wb, `Employees_Summary_${c.dates[0]}_${c.dates[c.dates.length - 1]}.xlsx`);
}

export async function exportSummaryPdf(c: Imp) {
  const { rows, tot, period, cells, totalRow } = summaryData(c);
  if (!rows.length) return alert('Nothing to export.');
  const { jsPDF } = await import('jspdf'); const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 10;
  const navy: [number, number, number] = [25, 48, 138], lb: [number, number, number] = [229, 234, 253];
  const logo = await loadLogo('/logo/NISM%20%26%20RM%20NEW%20ICON.png');
  autoTable(doc, {
    startY: 38, margin: { left: M, right: M, top: 38, bottom: 16 }, theme: 'grid', head: [SUMMARY_HEAD], body: rows.map(cells), foot: [totalRow], showFoot: 'lastPage',
    styles: { fontSize: 9.5, cellPadding: { top: 1.8, bottom: 1.8, left: 2.5, right: 2.5 }, halign: 'center', valign: 'middle', lineColor: [169, 175, 192], lineWidth: 0.2, textColor: [28, 34, 48] },
    headStyles: { fillColor: navy, textColor: 255, fontStyle: 'bold' }, footStyles: { fillColor: lb, textColor: navy, fontStyle: 'bold' }, alternateRowStyles: { fillColor: [246, 248, 252] },
    columnStyles: { 0: { halign: 'left' }, 1: { halign: 'left' }, 2: { halign: 'left' } },
    didParseCell: h => {
      if (h.section !== 'body') return;
      if (h.column.index === 5 && rows[h.row.index].excess) { h.cell.styles.textColor = [15, 122, 67]; h.cell.styles.fontStyle = 'bold'; }
      if (h.column.index === 6 && rows[h.row.index].shortage) { h.cell.styles.textColor = [200, 16, 26]; h.cell.styles.fontStyle = 'bold'; }
      if (h.column.index === 7) {
        const net = rows[h.row.index].excess - rows[h.row.index].shortage;
        if (net) { h.cell.styles.textColor = net > 0 ? [15, 122, 67] : [200, 16, 26]; h.cell.styles.fontStyle = 'bold'; }
      }
    },
    didDrawPage: () => {
      if (logo) doc.addImage(logo, 'PNG', M, 4, 30, 16);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(...navy); doc.text('EMPLOYEES ATTENDANCE SUMMARY', M + 35, 14);
      doc.setFontSize(12); doc.text(SITE, W - M, 14, { align: 'right' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(70);
      doc.text(`Period: ${period}    Employees: ${rows.length}    Total excess: ${hm(tot.excess)}    Total shortage: ${hm(tot.shortage)}    Generated: ${new Date().toLocaleDateString()}    Source: ${c.name}`, M, 25);
      doc.text('Standards 10:00 (Thursday 5:00); Thursday out at/after 13:00. Manual present corrections credit 10:00 hours. Net = excess - shortage. RM-HEAD OFFICE and NISM-HEAD OFFICE Fridays are leave; other departments work Fridays normally. Additional selected head-office leave dates are also excluded from excess/shortage; punches count as OT.', M, 30.5);
      doc.setDrawColor(255, 0, 0); doc.setLineWidth(0.9); doc.line(M, 33.2, W - M, 33.2);
    },
  });
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90);
    doc.setFillColor(25, 48, 138); doc.rect(0, H - 3, W * 0.66, 3, 'F'); doc.setFillColor(255, 0, 0); doc.rect(W * 0.66, H - 3, W * 0.34, 3, 'F');
    doc.text(SITE, M, H - 9); doc.text(`Page ${i} of ${n}`, W / 2, H - 9, { align: 'center' });
  }
  doc.save(`Employees_Summary_${c.dates[0]}_${c.dates[c.dates.length - 1]}.pdf`);
}
