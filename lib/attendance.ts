// Pure attendance-processing logic (no UI).
export type Emp = { id: string; name: string; dept: string };
export type Rec = { id: string; date: string; in: number | null; out: number | null; tot: number | null; dup?: boolean; dupInfo?: string[] };
export type AttendanceOverride = { id: string; date: string; reason: string; updatedAt: string };
export type Stats = { total: number; valid: number; noIn: number; noOut: number; invalid: number; dup: number };
export type Imp = { id: string; name: string; at: string; emps: Emp[]; recs: Rec[]; dates: string[]; stats: Stats; issues: string[]; sig: string; leaveDates?: string[]; attendanceOverrides?: AttendanceOverride[] };
export type Filters = { m: string; y: string; d: string; q: string };
export const SITE = 'Attendance Management';
export const REQ = ['Employee ID', 'First Name', 'Department', 'Date', 'Weekday', 'Clock In', 'Clock Out', 'Total Hours'];
export const TRANSACTION_REQ = ['Employee ID', 'First Name', 'Department', 'Date', 'Time'];
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MANUAL_PRESENT_MINUTES = 10 * 60;
export const clean = (s?: string) => (s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
export const fmt = (m: number | null) => (m == null ? '' : String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'));
export const dlabel = (d: string) => `${+d.slice(8)} ${MON[+d.slice(5, 7) - 1].toUpperCase()}`;
export const weekdayLabel = (d: string) => ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][new Date(`${d}T00:00:00Z`).getUTCDay()];
export const dateHeaderLabel = (d: string) => `DATE ${dlabel(d)} (${weekdayLabel(d)})`;
export const isWeeklyOff = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 5;
export function isHeadOfficeDepartment(dept: string) {
  const normalized = clean(dept).toLowerCase().replace(/[^a-z0-9]+/g, '');
  return normalized === 'rmheadoffice' || normalized === 'rmheadofficedepartment'
    || normalized === 'nismheadoffice' || normalized === 'nismheadofficedepartment'
    || normalized === 'headoffice' || normalized === 'headofficedepartment';
}
export const canManuallyMarkPresent = (date: string, dept: string) => !(isWeeklyOff(date) && isHeadOfficeDepartment(dept));
export function attendanceStatus(date: string, rec?: Rec, dept = '', leaveDates: readonly string[] = []) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  const noPunch = rec?.in == null && rec?.out == null;
  if (noPunch) {
    if (day === 5 && isHeadOfficeDepartment(dept)) return { code: 'W', reason: 'Leave' };
    if (leaveDates.includes(date) && isHeadOfficeDepartment(dept)) return { code: 'L', reason: 'Additional leave' };
    return { code: 'A', reason: 'No punch' };
  }
  if (day === 5) {
    if (isHeadOfficeDepartment(dept)) return { code: 'OT', reason: 'Overtime' };
  }
  if (leaveDates.includes(date) && isHeadOfficeDepartment(dept)) return { code: 'OT', reason: 'Overtime' };
  if (rec?.in == null) return { code: 'A', reason: 'Missing clock in' };
  if (rec?.out == null) return { code: 'A', reason: 'Missing clock out' };
  if (rec.in > 8 * 60 + 3) return { code: 'A', reason: 'Late punch-in' };
  const minimum = day === 4 ? 4 * 60 + 57 : 9 * 60 + 57;
  if (day === 4 && rec.out < 13 * 60) return { code: 'A', reason: 'Clock-out before 13:00' };
  if (rec.tot != null && rec.tot < minimum) return { code: 'A', reason: `Below ${day === 4 ? '4:57' : '9:57'} hours` };
  return { code: 'P', reason: '' };
}
export function effectiveAttendanceStatus(date: string, rec: Rec | undefined, dept: string, leaveDates: readonly string[] = [], override?: AttendanceOverride) {
  if (override && canManuallyMarkPresent(date, dept)) return { code: 'P', reason: `Manual: ${override.reason}` };
  return attendanceStatus(date, rec, dept, leaveDates);
}
export function effectiveWorkMinutes(date: string, dept: string, rec: Rec | undefined, override?: AttendanceOverride) {
  return override && canManuallyMarkPresent(date, dept) ? MANUAL_PRESENT_MINUTES : rec?.tot ?? null;
}

export function parseDate(s: string): string | null {
  s = clean(s);
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/), y: number, mo: number, d: number;
  if (m) { mo = +m[1]; d = +m[2]; y = +m[3]; }
  else if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
}
const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const dow = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const nextDate = (date: string) => {
  const dt = new Date(`${date}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
};

function dateRange(first: string, last: string) {
  const dates: string[] = [];
  for (let date = first; date <= last; date = nextDate(date)) dates.push(date);
  return dates;
}
// Reads the Date column and cross-checks it against the Weekday column, so a DD/MM vs MM/DD mix-up can't silently shift attendance to the wrong day.
export function resolveDate(raw: string, weekday?: string): { date: string | null; note?: string } {
  const primary = parseDate(raw), sl = clean(raw).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const alt = sl ? parseDate(`${sl[2]}/${sl[1]}/${sl[3]}`) : null, wk = WD.indexOf(clean(weekday).slice(0, 3).toLowerCase());
  if (!primary) return alt ? { date: alt, note: 'read as DD/MM/YYYY' + (wk >= 0 && dow(alt) !== wk ? ` but weekday "${clean(weekday)}" does not match` : '') } : { date: null };
  if (wk >= 0 && dow(primary) !== wk) {
    if (alt && alt !== primary && dow(alt) === wk) return { date: alt, note: 'read as DD/MM/YYYY because the weekday matches' };
    return { date: primary, note: `weekday "${clean(weekday)}" does not match this date` };
  }
  return { date: primary };
}
export function parseTime(s?: string): { v?: number | null; bad?: boolean } {
  s = clean(s);
  if (!s) return { v: null };
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m || +m[1] > 47 || +m[2] > 59) return { bad: true };
  return { v: +m[1] * 60 + +m[2] };
}
const signature = (rows: Record<string, string>[], columns = REQ) => {
  let h = 0; const s = rows.map(r => columns.map(c => clean(r[c])).join('|')).join('\n');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h + ':' + rows.length;
};

export function processRows(rows: Record<string, string>[], name: string): Imp {
  const emps: Record<string, Emp> = {}, recs: Record<string, Rec> = {}, issues: string[] = []; let ddmm = 0;
  const st: Stats = { total: rows.length, valid: 0, noIn: 0, noOut: 0, invalid: 0, dup: 0 };
  rows.forEach((r, i) => {
    const line = i + 2, id = clean(r['Employee ID']), rd = resolveDate(r['Date'], r['Weekday']), date = rd.date;
    if (!id) { st.invalid++; issues.push(`Line ${line}: missing Employee ID`); return; }
    if (!date) { st.invalid++; issues.push(`Line ${line} (${id}): invalid date "${r['Date']}"`); return; }
    if (rd.note?.startsWith('read as DD/MM/YYYY') && !rd.note.includes('does not match')) ddmm++;
    else if (rd.note) issues.push(`Line ${line} (${id}): date "${r['Date']}" ${rd.note}`);
    const a = parseTime(r['Clock In']), b = parseTime(r['Clock Out']);
    if (a.bad || b.bad) { st.invalid++; issues.push(`Line ${line} (${id}, ${date}): malformed time "${r['Clock In']}" / "${r['Clock Out']}"`); return; }
    emps[id] ??= { id, name: clean(r['First Name']), dept: clean(r['Department']) };
    const k = id + '|' + date;
    if (recs[k]) {
      st.dup++; recs[k].dup = true;
      recs[k].dupInfo = [...(recs[k].dupInfo || []), [clean(r['Clock In']), clean(r['Clock Out']), clean(r['Total Hours'])].join(' / ')];
      issues.push(`Line ${line} (${id}, ${date}): duplicate of an earlier record, kept first, flagged for review`); return;
    }
    let tot: number | null = null; const th = clean(r['Total Hours']);
    if (th) { const t = parseTime(th); if (t.bad) issues.push(`Line ${line} (${id}, ${date}): invalid Total Hours "${th}"`); else tot = t.v ?? null; }
    if (tot == null && a.v != null && b.v != null) tot = b.v >= a.v ? b.v - a.v : b.v + 1440 - a.v; // overnight
    if (!(a.v == null && b.v == null && tot == null)) st.valid++;
    if (a.v == null && (b.v != null || tot != null)) st.noIn++;
    if (b.v == null && (a.v != null || tot != null)) st.noOut++;
    recs[k] = { id, date, in: a.v ?? null, out: b.v ?? null, tot };
  });
  if (ddmm) issues.unshift(`${ddmm} date(s) were read as DD/MM/YYYY (the Weekday column confirms this reading)`);
  const dates = [...new Set(Object.values(recs).map(r => r.date))].sort();
  return { id: Date.now() + '', name, at: new Date().toISOString(), emps: Object.values(emps), recs: Object.values(recs), dates, stats: st, issues, sig: signature(rows) };
}

export function processTransactionRows(rows: Record<string, string>[], name: string): Imp {
  const keys = Object.keys(rows[0] || {});
  const keyFor = (column: string) => keys.find(k => clean(k).toLowerCase() === column.toLowerCase());
  const columns = TRANSACTION_REQ.map(keyFor);
  if (columns.some(k => !k)) throw new Error('Transaction CSV is missing a required column.');
  const [idCol, nameCol, deptCol, dateCol, timeCol] = columns as string[];
  const grouped: Record<string, { id: string; name: string; dept: string; date: string; times: number[] }> = {};
  const issues: string[] = [];
  let invalidRows = 0, invalidPunches = 0;

  rows.forEach((row, i) => {
    const id = clean(row[idCol]), rawDate = clean(row[dateCol]), resolved = resolveDate(rawDate), date = resolved.date;
    if (!id) {
      invalidRows++;
      issues.push(`Line ${i + 2}: missing Employee ID`);
      return;
    }
    if (!date) {
      invalidRows++;
      issues.push(`Line ${i + 2} (${id}): invalid date "${rawDate}"`);
      return;
    }

    const rawTime = clean(row[timeCol]), parsed = parseTime(rawTime);
    if (parsed.bad || parsed.v == null) {
      invalidPunches++;
      issues.push(`Line ${i + 2} (${id}, ${date}): ${parsed.bad ? `malformed time "${rawTime}"` : 'missing Time'}`);
      if (!grouped[id + '|' + date]) grouped[id + '|' + date] = { id, name: clean(row[nameCol]), dept: clean(row[deptCol]), date, times: [] };
      return;
    }

    const key = id + '|' + date;
    grouped[key] ??= { id, name: clean(row[nameCol]), dept: clean(row[deptCol]), date, times: [] };
    grouped[key].times.push(parsed.v);
  });

  const dailyRows = Object.values(grouped).map(group => {
    const times = group.times.sort((a, b) => a - b);
    return {
      'Employee ID': group.id, 'First Name': group.name, Department: group.dept,
      Date: group.date, Weekday: '',
      'Clock In': times.length ? fmt(times[0]) : '',
      'Clock Out': times.length > 1 ? fmt(times[times.length - 1]) : '',
      'Total Hours': '',
    };
  });
  const imp = processRows(dailyRows, name);
  imp.stats.total = rows.length;
  imp.stats.invalid += invalidRows + invalidPunches;
  imp.issues.push(...issues);
  imp.sig = signature(rows, columns as string[]);
  return imp;
}

export function buildView(imp: Imp, f: Filters) {
  // Attendance exports can omit days where nobody has a row. Build the full
  // calendar span so the report/export never jumps from one date to another.
  const calendar = imp.dates.length ? dateRange(imp.dates[0], imp.dates[imp.dates.length - 1]) : [];
  const dates = calendar.filter(d => (f.m === 'all' || +d.slice(5, 7) === +f.m) && (f.y === 'all' || d.slice(0, 4) === f.y));
  const q = f.q.toLowerCase();
  const emps = imp.emps.filter(e => (f.d === 'all' || e.dept === f.d) && (!q || e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name));
  const map: Record<string, Rec> = {}; imp.recs.forEach(r => (map[r.id + '|' + r.date] = r));
  const overrideMap: Record<string, AttendanceOverride> = {};
  imp.attendanceOverrides?.forEach(override => { overrideMap[override.id + '|' + override.date] = override; });
  // If every displayed employee is RM/NISM-HEAD OFFICE and nobody punches on a
  // Friday, show a single Status column instead of clock/reason details.
  const off = new Set<string>();
  if (emps.length && emps.every(e => isHeadOfficeDepartment(e.dept))) {
    dates.forEach(d => {
      if (!isWeeklyOff(d)) return;
      const anyPunched = emps.some(e => {
        const r = map[e.id + '|' + d];
        return r != null && (r.in != null || r.out != null || r.tot != null);
      });
      const hasOverride = emps.some(e => overrideMap[e.id + '|' + d] != null);
      if (!anyPunched && !hasOverride) off.add(d);
    });
  }
  return { dates, emps, map, overrideMap, off };
}

// ---- Working-hours balance (all values in minutes) ----
// Shortage/excess use the full standard; attendance status also has a 3-minute grace and Thursday's 13:00 clock-out rule.
export const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
export function hourBalance(date: string, tot: number | null, dept = '', leaveDates: readonly string[] = []) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (tot == null || (day === 5 && isHeadOfficeDepartment(dept)) || (leaveDates.includes(date) && isHeadOfficeDepartment(dept))) return null;
  const std = day === 4 ? 300 : 600;
  return { excess: Math.max(0, tot - std), shortage: Math.max(0, std - tot) };
}
export type Summary = { days: number; work: number; excess: number; shortage: number };
export function monthlySummary(imp: Imp, m: string, y: string) {
  const out: Record<string, Summary> = {};
  const records: Record<string, Rec> = {};
  const overrides = new Set((imp.attendanceOverrides || []).map(o => o.id + '|' + o.date));
  imp.recs.forEach(r => { records[r.id + '|' + r.date] = r; });
  imp.emps.forEach(e => { out[e.id] = { days: 0, work: 0, excess: 0, shortage: 0 }; });
  const dates = imp.dates.length ? dateRange(imp.dates[0], imp.dates[imp.dates.length - 1]) : [];
  dates.forEach(date => {
    if ((m !== 'all' && +date.slice(5, 7) !== +m) || (y !== 'all' && date.slice(0, 4) !== y)) return;
    imp.emps.forEach(e => {
      const s = out[e.id], r = records[e.id + '|' + date], manuallyPresent = overrides.has(e.id + '|' + date) && canManuallyMarkPresent(date, e.dept);
      if (manuallyPresent) {
        s.days++; s.work += MANUAL_PRESENT_MINUTES;
        const b = hourBalance(date, MANUAL_PRESENT_MINUTES, e.dept, imp.leaveDates);
        if (b) { s.excess += b.excess; s.shortage += b.shortage; }
        return;
      }
      if (!r) {
        const b = hourBalance(date, 0, e.dept, imp.leaveDates);
        if (b) s.shortage += b.shortage;
        return;
      }
      if (r.tot == null) {
        const b = hourBalance(date, 0, e.dept, imp.leaveDates);
        if (b) s.shortage += b.shortage;
        return;
      }
      s.days++; s.work += r.tot;
      const b = hourBalance(date, r.tot, e.dept, imp.leaveDates);
      if (b) { s.excess += b.excess; s.shortage += b.shortage; }
    });
  });
  return out;
}
