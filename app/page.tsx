'use client';
import { useEffect, useState, DragEvent, Fragment } from 'react';
import Papa from 'papaparse';
import { Imp, Filters, SITE, REQ, TRANSACTION_REQ, MON, clean, fmt, dlabel, dateHeaderLabel, isWeeklyOff, processRows, processTransactionRows, buildView, effectiveAttendanceStatus, effectiveWorkMinutes, canManuallyMarkPresent } from '@/lib/attendance';
import { exportPdf } from '@/lib/pdf';
import { exportExcel } from '@/lib/excel';
import { SUMMARY_HEAD, summaryData, exportSummaryPdf, exportSummaryExcel } from '@/lib/summary';
import { hm } from '@/lib/attendance';

type View = 'dash' | 'import' | 'report' | 'emps' | 'hist';
const NAV: [View, string][] = [['dash', 'Dashboard'], ['import', 'Import CSV'], ['report', 'Time Card'], ['emps', 'Employees'], ['hist', 'History']];
const F0: Filters = { m: 'all', y: 'all', d: 'all', q: '' };
const KEY = 'att_imports';

export default function Page() {
  const [imports, setImports] = useState<Imp[]>([]);
  const [curId, setCurId] = useState<string | null>(null);
  const [view, setView] = useState<View>('dash');
  const [pending, setPending] = useState<Imp | null>(null);
  const [f, setF] = useState<Filters>(F0);
  const [ready, setReady] = useState(false);

  useEffect(() => { try { const l = JSON.parse(localStorage.getItem(KEY) || '[]'); setImports(l); setCurId(l[0]?.id ?? null); } catch {} setReady(true); }, []);
  const persist = (l: Imp[]) => { setImports(l); try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { alert('Storage unavailable; data kept for this session only.'); } };
  const updateAttendanceOverride = (importId: string, employeeId: string, date: string, reason?: string) => {
    const target = imports.find(i => i.id === importId);
    if (!target) return;
    const current = target.attendanceOverrides || [];
    const next = current.filter(o => o.id !== employeeId || o.date !== date);
    if (reason) next.push({ id: employeeId, date, reason, updatedAt: new Date().toISOString() });
    persist(imports.map(i => i.id === importId ? { ...i, attendanceOverrides: next } : i));
  };
  const cur = imports.find(i => i.id === curId) ?? null;
  const open = (id: string) => { setCurId(id); setF(F0); setView('report'); };
  const confirm_ = () => { if (!pending) return; persist([pending, ...imports.filter(i => i.sig !== pending.sig)]); setCurId(pending.id); setPending(null); setF(F0); setView('report'); };
  const del = (id: string) => { if (!window.confirm('Delete this import?')) return; const l = imports.filter(i => i.id !== id); persist(l); if (curId === id) setCurId(l[0]?.id ?? null); };
  if (!ready) return null;

  return (<>
    <header><span className="logo-chip"><img className="brand-logo" src="/logo/NISM%20%26%20RM%20NEW%20ICON.png" alt="NISM and RM" /></span><h1>{SITE}</h1>
      <nav>{NAV.map(([k, t]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{t}</button>)}</nav></header>
    <main>
      {view === 'dash' && <Dashboard imports={imports} cur={cur} go={setView} />}
      {view === 'import' && <ImportView pending={pending} setPending={setPending} imports={imports} confirm={confirm_} />}
      {view === 'report' && <Report cur={cur} f={f} setF={setF} go={setView} updateOverride={(employeeId, date, reason) => { if (cur) updateAttendanceOverride(cur.id, employeeId, date, reason); }} />}
      {view === 'emps' && <Employees imports={imports} cur={cur} />}
      {view === 'hist' && <History imports={imports} open={open} del={del} />}
    </main></>);
}

function UploadTable({ list, actions }: { list: Imp[]; actions?: { open: (id: string) => void; del: (id: string) => void; info: (id: string) => void } }) {
  if (!list.length) return <p style={{ color: 'var(--mu)' }}>No uploads yet.</p>;
  return <div style={{ overflow: 'auto' }}><table className="l"><thead><tr><th>File</th><th>Uploaded</th><th>Employees</th><th>Records</th><th>Status</th>{actions && <th />}</tr></thead><tbody>
    {list.map(i => { const w = i.stats.invalid || i.stats.dup || i.issues.length; return <tr key={i.id}><td>{i.name}</td><td>{new Date(i.at).toLocaleString()}</td><td>{i.emps.length}</td><td>{i.recs.length}</td>
      <td><span className={'tag ' + (w ? 'wn' : 'ok')}>{w ? 'Imported with warnings' : 'Imported'}</span></td>
      {actions && <td style={{ whiteSpace: 'nowrap' }}><button className="btn sm sec" onClick={() => actions.open(i.id)}>Open</button> <button className="btn sm sec" onClick={() => exportPdf(i, F0)}>PDF</button> <button className="btn sm sec" onClick={() => actions.info(i.id)}>Details</button> <button className="btn sm sec" onClick={() => actions.del(i.id)}>Delete</button></td>}</tr>; })}</tbody></table></div>;
}

function Dashboard({ imports, cur, go }: { imports: Imp[]; cur: Imp | null; go: (v: View) => void }) {
  const ids = new Set(imports.flatMap(i => i.emps.map(e => e.id)));
  const has = (r: { in: number | null; out: number | null; tot: number | null }) => r.in != null || r.out != null || r.tot != null;
  const present = cur ? new Set([...cur.recs.filter(has).map(r => r.id), ...(cur.attendanceOverrides || []).map(o => o.id)]).size : 0;
  const missing = cur ? cur.emps.filter(e => cur.recs.some(r => r.id === e.id && (r.in == null) !== (r.out == null))).length : 0;
  const period = cur?.dates.length ? `${dlabel(cur.dates[0])} – ${dlabel(cur.dates[cur.dates.length - 1])} ${cur.dates[cur.dates.length - 1].slice(0, 4)}` : '—';
  const cards: [string, string | number][] = [['Total Employees', ids.size], ['Attendance Records', cur?.recs.length ?? 0], ['Employees Present', present], ['Missing Attendance', missing], ['Selected Period', period]];
  return <>
    <section className="hero"><div className="hero-l"><h2>Attendance at a glance</h2><p>{cur ? `Showing ${cur.name}, ${period}` : 'Import a CSV to build your first monthly time card.'}</p><button className="btn light" onClick={() => go('import')}>Import Attendance CSV</button></div><div className="hero-r"><b>{ids.size}</b><span>employees tracked across {imports.length} upload{imports.length === 1 ? '' : 's'}</span></div></section>
    <div className="cards">{cards.map(([a, b]) => <div className="card" key={a}><b style={a === 'Selected Period' ? { fontSize: 15, padding: '6px 0' } : {}}>{b}</b><span>{a}</span></div>)}</div>
    <div className="panel"><h2>Recent uploads</h2><UploadTable list={imports.slice(0, 5)} /></div></>;
}

function ImportView({ pending, setPending, imports, confirm }: { pending: Imp | null; setPending: (p: Imp | null) => void; imports: Imp[]; confirm: () => void }) {
  const [msg, setMsg] = useState(''); const [hov, setHov] = useState(false);
  const [draft, setDraft] = useState<Imp | null>(null);
  const [step, setStep] = useState<'ask' | 'calendar' | null>(null);
  const [month, setMonth] = useState('');
  const [selectedLeaves, setSelectedLeaves] = useState<string[]>([]);
  const finishLeaveSelection = (dates: string[]) => {
    if (!draft) return;
    const leaveDates = [...new Set(dates)].sort();
    setPending({ ...draft, leaveDates, sig: leaveDates.length ? `${draft.sig}|leave:${leaveDates.join(',')}` : draft.sig });
    setDraft(null); setStep(null);
  };
  const load = (file?: File) => {
    if (!file) return; setMsg(''); setPending(null); setDraft(null); setStep(null); setSelectedLeaves([]);
    if (!/\.csv$/i.test(file.name)) return setMsg('Only CSV files are accepted.');
    Papa.parse<Record<string, string>>(file, { header: true, skipEmptyLines: true, transformHeader: h => clean(h).replace(/^\ufeff/, ''),
      complete: r => {
        if (!r.data.length) return setMsg('The file contains no data rows.');
        const fields = r.meta.fields || [];
        const hasColumns = (required: string[]) => required.every(c => fields.some(h => clean(h).toLowerCase() === c.toLowerCase()));
        let parsed: Imp | null = null;
        if (hasColumns(REQ)) parsed = processRows(r.data, file.name);
        else if (hasColumns(TRANSACTION_REQ)) parsed = processTransactionRows(r.data, file.name);
        else return setMsg(`CSV must contain either these columns: ${REQ.join(', ')}; or transaction columns: ${TRANSACTION_REQ.join(', ')}.`);
        if (parsed.dates.length) {
          setDraft(parsed); setMonth(parsed.dates[0].slice(0, 7)); setStep('ask');
        } else setPending(parsed);
      }, error: e => setMsg('Could not read file: ' + e.message) });
  };
  const drop = (e: DragEvent) => { e.preventDefault(); setHov(false); load(e.dataTransfer.files[0]); };
  const dupFile = pending && imports.find(i => i.sig === pending.sig);
  const s = pending?.stats;
  const firstDate = draft?.dates[0] || '';
  const lastDate = draft?.dates[draft.dates.length - 1] || '';
  const [calYear, calMonth] = month ? month.split('-').map(Number) : [0, 0];
  const monthKey = (year: number, monthNumber: number) => new Date(Date.UTC(year, monthNumber - 1, 1)).toISOString().slice(0, 7);
  const firstDayOffset = calYear && calMonth ? new Date(Date.UTC(calYear, calMonth - 1, 1)).getUTCDay() : 0;
  const daysInMonth = calYear && calMonth ? new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate() : 0;
  const calendarDays: (string | null)[] = calYear && calMonth
    ? [...Array.from({ length: firstDayOffset }, () => null),
      ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)]
    : [];
  return <><div className="panel"><h2>Import Attendance CSV</h2>
    <div className={'drop' + (hov ? ' hov' : '')} onDragOver={e => { e.preventDefault(); setHov(true); }} onDragLeave={() => setHov(false)} onDrop={drop}>
      <p><b>Drag &amp; drop a CSV file here</b></p><p>or</p>
      <label className="btn" style={{ display: 'inline-block', color: '#fff', cursor: 'pointer' }}>Browse files<input type="file" accept=".csv,text/csv" hidden onChange={e => load(e.target.files?.[0])} /></label>
      <p style={{ fontSize: 12 }}>Supported columns: {REQ.join(', ')} or {TRANSACTION_REQ.join(', ')}. For transaction exports, the earliest and latest Time per employee/date become clock in and clock out.</p></div>
    {msg && <div className="msg bad">{msg}</div>}
    {pending && s && <>
      <h2 style={{ marginTop: 16 }}>Preview — {pending.name}</h2>
      {dupFile && <div className="msg wn tag" style={{ display: 'block' }}>This exact file was already imported ({new Date(dupFile.at).toLocaleString()}). Confirming replaces that import instead of duplicating it.</div>}
      <div className="stats">{([['Employees', pending.emps.length], ['Date range', pending.dates.length ? `${dlabel(pending.dates[0])} → ${dlabel(pending.dates[pending.dates.length - 1])}` : '—'], ['Total rows', s.total], ['Valid (with data)', s.valid], ['Missing Clock In', s.noIn], ['Missing Clock Out', s.noOut], ['Invalid', s.invalid], ['Duplicates', s.dup]] as [string, string | number][]).map(([a, b]) => <div key={a}><b style={{ fontSize: a === 'Date range' ? 13 : 18 }}>{b}</b>{a}</div>)}</div>
      {pending.leaveDates?.length ? <p><b>Additional leave dates (head office):</b> {pending.leaveDates.map(d => `${dlabel(d)} ${d.slice(0, 4)}`).join(', ')}</p> : null}
      <p style={{ color: 'var(--mu)', fontSize: 12 }}>Rows with no clock data are kept as blank days, never as zero hours.</p>
      {pending.issues.length > 0 && <details open><summary>{pending.issues.length} issue(s) for review</summary><ul style={{ maxHeight: 160, overflow: 'auto', fontSize: 12 }}>{pending.issues.map((x, i) => <li key={i}>{x}</li>)}</ul></details>}
      <details><summary>Detected employees</summary><div style={{ fontSize: 12, columns: 2 }}>{pending.emps.map(e => <div key={e.id}>{e.id} — {e.name} ({e.dept})</div>)}</div></details>
      <div className="row" style={{ marginTop: 12 }}><button className="btn" onClick={confirm}>Confirm import</button><button className="btn sec" onClick={() => setPending(null)}>Cancel</button></div></>}
  </div>
    {draft && step && <div className="wizard-backdrop">
      {step === 'ask' ? <section className="wizard" role="dialog" aria-modal="true" aria-labelledby="leave-question-title">
        <h2 id="leave-question-title">Additional leave dates</h2>
        <p>Are there any leave dates in this report besides Fridays?</p>
        <p className="wizard-note">Fridays are already treated as leave for head-office departments. Additional dates you select apply to head-office departments only.</p>
        <div className="row wizard-actions">
          <button className="btn" onClick={() => setStep('calendar')}>Yes, select dates</button>
          <button className="btn sec" onClick={() => finishLeaveSelection([])}>No additional leave</button>
        </div>
      </section> : <section className="wizard" role="dialog" aria-modal="true" aria-labelledby="leave-calendar-title">
        <h2 id="leave-calendar-title">Select additional leave dates</h2>
        <p className="wizard-note">Choose one or more dates from {dlabel(firstDate)} {firstDate.slice(0, 4)} to {dlabel(lastDate)} {lastDate.slice(0, 4)}. Fridays are locked as leave.</p>
        <div className="calendar-toolbar">
          <button className="btn sec sm" disabled={month <= firstDate.slice(0, 7)} onClick={() => setMonth(monthKey(calYear, calMonth - 1))}>Previous</button>
          <strong>{MON[calMonth - 1]} {calYear}</strong>
          <button className="btn sec sm" disabled={month >= lastDate.slice(0, 7)} onClick={() => setMonth(monthKey(calYear, calMonth + 1))}>Next</button>
        </div>
        <div className="leave-calendar" role="group" aria-label={`${MON[calMonth - 1]} ${calYear}`}>
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => <b className="calendar-weekday" key={day}>{day}</b>)}
          {calendarDays.map((date, i) => {
            if (!date) return <span className="calendar-empty" key={`empty-${i}`} />;
            const friday = isWeeklyOff(date), inRange = date >= firstDate && date <= lastDate, selected = selectedLeaves.includes(date);
            return <button key={date} type="button" className={`calendar-day${selected ? ' selected' : ''}${friday ? ' locked' : ''}`} disabled={!inRange || friday} aria-pressed={selected} title={friday ? 'Friday leave is locked' : inRange ? date : 'Outside the report date range'}
              onClick={() => setSelectedLeaves(current => selected ? current.filter(d => d !== date) : [...current, date].sort())}>
              {Number(date.slice(8))}{friday && <small>Leave</small>}
            </button>;
          })}
        </div>
        <p className="wizard-note">{selectedLeaves.length ? `Selected: ${selectedLeaves.map(d => `${dlabel(d)} ${d.slice(0, 4)}`).join(', ')}` : 'No additional dates selected.'}</p>
        <div className="row wizard-actions">
          <button className="btn sec" onClick={() => setStep('ask')}>Back</button>
          <button className="btn" onClick={() => finishLeaveSelection(selectedLeaves)}>Continue to review</button>
          <button className="btn sec" onClick={() => { setDraft(null); setStep(null); setSelectedLeaves([]); }}>Cancel import</button>
        </div>
      </section>}
    </div>}
  </>;
}

function Report({ cur, f, setF, go, updateOverride }: { cur: Imp | null; f: Filters; setF: (f: Filters) => void; go: (v: View) => void; updateOverride: (employeeId: string, date: string, reason?: string) => void }) {
  const [editing, setEditing] = useState<{ id: string; date: string; reason: string } | null>(null);
  if (!cur) return <div className="panel">No report yet. <a href="#" onClick={e => { e.preventDefault(); go('import'); }}>Import a CSV</a>.</div>;
  const ms = [...new Set(cur.dates.map(d => +d.slice(5, 7)))], ys = [...new Set(cur.dates.map(d => d.slice(0, 4)))], ds = [...new Set(cur.emps.map(e => e.dept))].sort();
  const { dates, emps, map, overrideMap, off } = buildView(cur, f);
  return <>
    <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
      <h2 style={{ margin: 0 }}>Monthly Employee Time Card <span style={{ fontWeight: 400, color: 'var(--mu)', fontSize: 12 }}>· {cur.name}</span></h2>
      <div className="row" style={{ gap: 8 }}><button className="btn sec" onClick={() => exportExcel(cur, f)}>Export Excel</button><button className="btn" onClick={() => exportPdf(cur, f)}>Export Monthly Attendance PDF</button></div></div>
    <div className="panel"><div className="row">
      <label>Month<select value={f.m} onChange={e => setF({ ...f, m: e.target.value })}><option value="all">Full period</option>{ms.map(m => <option key={m} value={m}>{MON[m - 1]}</option>)}</select></label>
      <label>Year<select value={f.y} onChange={e => setF({ ...f, y: e.target.value })}><option value="all">All</option>{ys.map(y => <option key={y}>{y}</option>)}</select></label>
      <label>Department<select value={f.d} onChange={e => setF({ ...f, d: e.target.value })}><option value="all">All departments</option>{ds.map(d => <option key={d}>{d}</option>)}</select></label>
      <label>Search name or ID<input type="text" value={f.q} placeholder="Search…" onChange={e => setF({ ...f, q: e.target.value })} /></label></div>
      {!emps.length || !dates.length ? <p style={{ color: 'var(--mu)' }}>No data for the selected filters.</p> : <>
        <div className="wrap"><table className="tc"><thead>
          <tr><th className="emp-id">EMPLOYEE ID</th><th className="emp-name">EMPLOYEE NAME</th><th className="emp-dept">DEPARTMENT</th>{dates.map(d => <th key={d} colSpan={off.has(d) ? 1 : 5}>{dateHeaderLabel(d)}</th>)}</tr>
          <tr><th className="emp-id" /><th className="emp-name" /><th className="emp-dept" />{dates.map(d => off.has(d) ? <th key={d}>Status</th> : <FragHead key={d} />)}</tr></thead>
          <tbody>{emps.map(e => <tr key={e.id}><td className="emp-id" title={e.dept}>{e.id}</td><td className="emp-name">{e.name}</td><td className="emp-dept">{e.dept}</td>
            {dates.map(d => { const key = e.id + '|' + d, r = map[key], override = overrideMap[key]; const c = r?.dup ? 'dup' : undefined; const t = r?.dup ? 'Duplicate flagged: ' + (r.dupInfo || []).join('; ') : undefined;
              if (off.has(d)) return <td key={d} className="st st-W">W</td>;
              const status = effectiveAttendanceStatus(d, r, e.dept, cur.leaveDates, override);
              return <Fragment key={d}><TdGroup v={[fmt(r?.in ?? null), fmt(r?.out ?? null), fmt(effectiveWorkMinutes(d, e.dept, r, override))]} c={c} t={t} /><td className={'st st-' + status.code}>
                <span>{status.code}</span>{override
                  ? <button type="button" className="btn sec sm attendance-action" aria-label={`Undo manual present status for ${e.name} on ${d}`} onClick={() => updateOverride(e.id, d)}>Undo</button>
                  : status.code !== 'P' && status.code !== 'OT' && canManuallyMarkPresent(d, e.dept) && <button type="button" className="btn sec sm attendance-action" aria-label={`Mark ${e.name} present on ${d}`} onClick={() => setEditing({ id: e.id, date: d, reason: 'Overnight stock check' })}>Mark present</button>}
              </td><td title={override?.reason}>{status.reason || '—'}</td></Fragment>; })}</tr>)}</tbody></table></div>
        <p style={{ fontSize: 12, color: 'var(--mu)' }}>{emps.length} employees × {dates.length} dates. "-" = no attendance recorded (not zero hours). OT = overtime; W = Friday leave; L = additional head-office leave. Manual present corrections credit 10:00 work hours without adding clock-in/out times. Orange outline = duplicate flagged.</p></>}
    </div>
    {editing && <div className="wizard-backdrop">
      <form className="wizard" role="dialog" aria-modal="true" aria-labelledby="attendance-edit-title" onSubmit={event => {
        event.preventDefault();
        const reason = editing.reason.trim();
        if (!reason) return;
        updateOverride(editing.id, editing.date, reason);
        setEditing(null);
      }}>
        <h2 id="attendance-edit-title">Mark employee present</h2>
        <p><b>{cur.emps.find(e => e.id === editing.id)?.name || editing.id}</b> · {dlabel(editing.date)} {editing.date.slice(0, 4)}</p>
        <p className="wizard-note">Use this for someone who worked overnight and was not recorded by the daytime attendance system.</p>
        <label>Reason<input type="text" required maxLength={120} value={editing.reason} onChange={event => setEditing({ ...editing, reason: event.target.value })} /></label>
        <p className="wizard-note">This marks the day Present and credits 10:00 work hours. It will not add clock-in or clock-out times.</p>
        <div className="row wizard-actions">
          <button type="button" className="btn sec" onClick={() => setEditing(null)}>Cancel</button>
          <button type="submit" className="btn" disabled={!editing.reason.trim()}>Confirm present</button>
        </div>
      </form>
    </div>}
  </>;
}
const FragHead = () => <><th>Clock In</th><th>Clock Out</th><th>Total Hours</th><th>Status</th><th>Reason</th></>;
const TdGroup = ({ v, c, t }: { v: string[]; c?: string; t?: string }) => <>{v.map((x, i) => <td key={i} className={c} title={t}>{x || '-'}</td>)}</>;

function Employees({ cur }: { imports: Imp[]; cur: Imp | null }) {
  if (!cur) return <div className="panel"><h2>Employees</h2><p style={{ color: 'var(--mu)' }}>Import a CSV to see the attendance summary.</p></div>;
  const { rows, tot, period, cells, totalRow } = summaryData(cur);
  return <div className="panel">
    <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
      <div><h2 style={{ margin: 0 }}>Employees: attendance summary</h2><p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--mu)' }}>{cur.name}, {period}</p></div>
      <div className="row" style={{ margin: 0, gap: 8 }}><button className="btn sec" onClick={() => exportSummaryExcel(cur)}>Export Excel</button><button className="btn" onClick={() => exportSummaryPdf(cur)}>Export Summary PDF</button></div></div>
    <div className="stats"><div><b>{rows.length}</b>Employees</div><div className="ex"><b>{hm(tot.excess)}</b>Total excess hours</div><div className="sh"><b>{hm(tot.shortage)}</b>Total shortage hours</div></div>
    <div style={{ overflow: 'auto' }}><table className="l"><thead><tr>{SUMMARY_HEAD.map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr key={r.id}>{cells(r).map((v, k) => {
        const net = r.excess - r.shortage;
        const cls = k === 5 && r.excess ? 'ex' : k === 6 && r.shortage ? 'sh' : k === 7 && net !== 0 ? (net > 0 ? 'ex' : 'sh') : k >= 5 ? 'zero' : undefined;
        return <td key={k} className={cls}>{v}</td>;
      })}</tr>)}</tbody>
      <tfoot><tr>{totalRow.map((v, k) => <td key={k} style={{ fontWeight: 700, background: 'var(--lb)' }}>{v}</td>)}</tr></tfoot></table></div>
    <p style={{ fontSize: 12, color: 'var(--mu)' }}>Totals cover every date in this time card. Manual present corrections count as 10:00 work hours; hour balances use that credited time. Shortage and excess use the full standard: 10:00 (Thursday 5:00). Thursday attendance requires clock-out at or after 13:00. RM-HEAD OFFICE and NISM-HEAD OFFICE employees have leave on Fridays; Friday overtime is not counted as excess or shortage. Other departments work Fridays normally. Selected additional leave dates also apply to head-office departments only; punches on those dates count as overtime and are excluded from excess/shortage. Net Hours = excess minus shortage; a negative value means shortage exceeds excess. Values are H:MM.</p>
  </div>;
}

function History({ imports, open, del }: { imports: Imp[]; open: (id: string) => void; del: (id: string) => void }) {
  const [q, setQ] = useState(''); const [det, setDet] = useState<Imp | null>(null);
  const t = q.toLowerCase().trim();
  const list = imports.filter(i => !t || i.name.toLowerCase().includes(t) || i.dates.some(d => `${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`.toLowerCase().includes(t) || d.includes(t)));
  return <div className="panel"><h2>Attendance History</h2>
    <div className="row"><label>Search by month/year (e.g. Oct 2026)<input type="text" value={q} onChange={e => setQ(e.target.value)} /></label></div>
    <UploadTable list={list} actions={{ open, del, info: id => setDet(imports.find(i => i.id === id) ?? null) }} />
    {det && <><h2 style={{ marginTop: 16 }}>Import details — {det.name}</h2>
      <div className="stats">{([['Rows', det.stats.total], ['Valid', det.stats.valid], ['No Clock In', det.stats.noIn], ['No Clock Out', det.stats.noOut], ['Invalid', det.stats.invalid], ['Duplicates', det.stats.dup]] as [string, number][]).map(([a, b]) => <div key={a}><b>{b}</b>{a}</div>)}</div>
      <ul style={{ fontSize: 12, maxHeight: 200, overflow: 'auto' }}>{det.issues.length ? det.issues.map((x, i) => <li key={i}>{x}</li>) : <li>No issues.</li>}</ul></>}
  </div>;
}
