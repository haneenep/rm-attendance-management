import * as XLSX from 'xlsx-js-style';
import { Imp, Filters, buildView, dateHeaderLabel, fmt, MON, attendanceStatus } from './attendance';

export function exportExcel(c: Imp, F: Filters) {
  const { dates, emps, map, off } = buildView(c, F);
  if (!dates.length || !emps.length) return alert('Nothing to export for the current filters.');

  const months = [...new Set(dates.map(d => MON[+d.slice(5, 7) - 1]))].join(' / ');
  const years = [...new Set(dates.map(d => d.slice(0, 4)))].join(' / ');
  const rows: (string | number)[][] = [
    ['Monthly Employee Time Card'],
    [`Source: ${c.name} | Month: ${months} | Year: ${years}${F.d === 'all' ? '' : ` | Department: ${F.d}`}${c.leaveDates?.length ? ` | Extra head-office leave: ${c.leaveDates.join(', ')}` : ''}`],
    [
      'Employee ID',
      'Employee Name',
      'Department',
      ...dates.flatMap(d => {
        const span = off.has(d) ? 1 : 5;
        return [dateHeaderLabel(d), ...Array<string>(span - 1).fill('')];
      }),
    ],
    ['', '', '', ...dates.flatMap(d => off.has(d) ? ['Status'] : ['Clock In', 'Clock Out', 'Total Hours', 'Status', 'Reason'])],
    ...emps.map(e => [
      e.id,
      e.name,
      e.dept,
      ...dates.flatMap(d => {
        if (off.has(d)) return ['W'];
        const r = map[e.id + '|' + d];
        const status = attendanceStatus(d, r, e.dept, c.leaveDates);
        return [fmt(r?.in ?? null) || '-', fmt(r?.out ?? null) || '-', fmt(r?.tot ?? null) || '-', status.code, status.reason || '-'];
      }),
    ]),
  ];

  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const statusStyles = {
    P: { font: { bold: true, color: { rgb: '0F7A43' } } },
    OT: { font: { bold: true, color: { rgb: '9A6700' } }, fill: { patternType: 'solid', fgColor: { rgb: 'FFF3D6' } } },
    A: { font: { bold: true, color: { rgb: 'C8101A' } }, fill: { patternType: 'solid', fgColor: { rgb: 'FFEAEA' } } },
    W: { font: { bold: true, color: { rgb: '59637D' } }, fill: { patternType: 'solid', fgColor: { rgb: 'E8EAF2' } } },
    L: { font: { bold: true, color: { rgb: '59637D' } }, fill: { patternType: 'solid', fgColor: { rgb: 'E8EAF2' } } },
  };
  emps.forEach((e, employeeIndex) => {
    let col = 3;
    dates.forEach(d => {
      if (off.has(d)) {
        const cell = sheet[XLSX.utils.encode_cell({ r: employeeIndex + 4, c: col })];
        if (cell) cell.s = statusStyles.W;
        col++;
        return;
      }

      const status = attendanceStatus(d, map[e.id + '|' + d], e.dept, c.leaveDates);
      const cell = sheet[XLSX.utils.encode_cell({ r: employeeIndex + 4, c: col + 3 })];
      const style = status.code === 'P' ? statusStyles.P : status.code === 'OT' ? statusStyles.OT : status.code === 'A' ? statusStyles.A : status.code === 'L' ? statusStyles.L : statusStyles.W;
      if (cell) cell.s = style;
      col += 5;
    });
  });
  let headerCol = 3;
  sheet['!merges'] = dates.map(d => {
    const span = off.has(d) ? 1 : 5;
    const merge = { s: { r: 2, c: headerCol }, e: { r: 2, c: headerCol + span - 1 } };
    headerCol += span;
    return merge;
  });
  sheet['!cols'] = [
    { wch: 16 }, { wch: 24 }, { wch: 20 },
    ...dates.flatMap(d => off.has(d) ? [{ wch: 14 }] : [{ wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 9 }, { wch: 20 }]),
  ];
  sheet['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 2, c: 0 }, e: { r: rows.length - 1, c: rows[3].length - 1 } }) };

  const flagged = emps.flatMap(e => dates.flatMap(d => {
    const r = map[e.id + '|' + d];
    return r?.dup ? [[e.id, e.name, d, (r.dupInfo || []).join('; ')]] : [];
  }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Time Card');
  if (flagged.length) {
    const review = XLSX.utils.aoa_to_sheet([
      ['Employee ID', 'Employee Name', 'Date', 'Duplicate rows (kept first record)'],
      ...flagged,
    ]);
    review['!cols'] = [{ wch: 16 }, { wch: 24 }, { wch: 14 }, { wch: 40 }];
    XLSX.utils.book_append_sheet(workbook, review, 'Duplicate Review');
  }
  XLSX.writeFile(workbook, `Monthly_Time_Card_${dates[0]}_${dates[dates.length - 1]}.xlsx`);
}
