/**
 * A single read-only register for parish leadership. Audit trail records
 * are distinguished from ordinary saved activity, because earlier modules
 * do not necessarily preserve the original editor or every historical edit.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, ClipboardList,
  Download, FileText, History, RefreshCw, Search, ShieldCheck, X } from "lucide-react";
import { useOrganization } from "../firebase/organizationContext";
import { useAuth } from "../firebase/authContext";
import { canReadAuditRegister, loadAuditRegister } from "../Lib/auditRegisterService";
import { AUDIT_AREAS, auditCsv, auditDate, auditTime, defaultAuditRange, filterActivity,
  rangeBounds, dayKey } from "../Lib/auditRegister";
import { exportFilename, exportTitle } from "../Lib/exportNaming";
import "./auditRegister.css";

const PAGE_SIZE = 20;
const number = n => n.toLocaleString("en-GH");
const evidenceClass = row => row.evidence === "Audit trail" ? "ar-audited"
  : row.evidence === "Latest saved state" ? "ar-snapshot" : "ar-record";
const actorLabel = row => row.actor;
const reportName = "Audit & Activity Register";
const displayDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || "") &&
  Number.isFinite(Date.parse(value + "T00:00:00Z"))
  ? auditDate(Date.parse(value + "T00:00:00Z")) : value;
const recordDateLabel = row => ["Service records", "Attendance"].includes(row.area) ? "Service date"
  : row.area === "Assessments" ? "Effective date" : "Transaction date";

function downloadCsv(workspace, rows, range) {
  const body = auditCsv(rows, workspace.organization?.name || "Parish", range);
  const url = URL.createObjectURL(new Blob([body], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = exportFilename(workspace, reportName, range.from + " to " + range.to);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// The print window contains only text nodes, never concatenated raw parish
// labels or notes into HTML. Export all filtered events, not just one page.
function printRegister(workspace, rows, range, view, area, search) {
  const win = window.open("", "_blank");
  if (!win) throw new Error("Allow pop-ups to export the register as PDF.");
  const doc = win.document;
  doc.title = exportTitle(workspace, reportName, range.from + " to " + range.to);
  const add = (parent, tag, value, className) => {
    const el = doc.createElement(tag);
    if (value != null) el.textContent = value;
    if (className) el.className = className;
    parent.append(el);
    return el;
  };
  add(doc.head, "style", `
    @page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:12px Arial;color:#233333;margin:0}
    header{display:flex;gap:16px;align-items:center;border-bottom:2px solid #217a80;padding-bottom:12px;margin-bottom:15px}
    header img{width:56px;height:56px;object-fit:contain}h1{font-size:18px;color:#14555a;margin:0 0 5px}
    h2{font-size:16px;margin:0 0 5px}p{margin:5px 0;color:#546661}table{border-collapse:collapse;width:100%;table-layout:fixed}
    th,td{border-bottom:1px solid #dce5e1;text-align:left;padding:8px;vertical-align:top;overflow-wrap:anywhere}
    th{background:#e8f0ed;print-color-adjust:exact}thead{display:table-header-group}tr{break-inside:avoid}
    .notes{line-height:1.5}.evidence{font-size:10px;color:#546661}.reference{font-size:10px;color:#546661}
    footer{font-size:10px;margin-top:12px;color:#546661}
  `);
  const header = add(doc.body, "header");
  const logo = workspace.logoUrl || workspace.organization?.logoUrl;
  let img;
  if (typeof logo === "string" && /^(https:\/\/|data:image\/(png|jpeg|webp|svg\+xml);)/i.test(logo)) {
    img = add(header, "img"); img.alt = "Parish logo"; img.src = logo;
  }
  const headings = add(header, "div");
  add(headings, "h1", workspace.organization?.name || "Parish");
  add(headings, "h2", reportName);
  add(headings, "p", "Action dates: " + range.from + " to " + range.to + " · Ghana time · " + number(rows.length) + " events");
  add(headings, "p", (view === "audit" ? "Audit trail only" : "All recorded activity") + (area !== "all" ? " · " + area : "") + (search ? " · Search: " + search : ""));
  const table = add(doc.body, "table"), head = add(add(table, "thead"), "tr");
  for (const [label,width] of [["Recorded on","13%"],["Activity / area","18%"],["Record / reference","19%"],["Recorded by","15%"],["Reason / changes / saved details","35%"]]) {
    add(head, "th", label).style.width = width;
  }
  const body = add(table, "tbody");
  for (const row of rows) {
    const tr = add(body, "tr");
    add(tr, "td", auditDate(row.time) + " · " + auditTime(row.time));
    const event = add(tr, "td");
    add(event, "strong", row.action); add(event, "p", row.area + " · " + row.evidence, "evidence");
    const record = add(tr, "td", row.record);
    if (row.effectiveDate) add(record, "p", "Effective date: " + row.effectiveDate);
    add(record, "p", row.reference, "reference");
    const author = add(tr, "td", row.actor);
    if (row.actorUid) add(author, "p", row.actorUid, "reference");
    const description = add(tr, "td", null, "notes");
    if (row.reason) add(description, "p", "Reason: " + row.reason);
    for (const c of row.changes) add(description, "div", c.label + ": " + c.before + " → " + c.after);
    for (const d of row.details) add(description, "div", d.label + ": " + d.value);
    if (!row.changes.length && !row.details.length) add(description, "span", row.summary || "No further details recorded.");
  }
  add(doc.body, "footer", "Audit trail entries retain saved historical changes. Saved activity reflects available source records; it does not reconstruct missing edits, deletions, logins or unrecorded actors.");
  // Print even if the optional logo is unavailable; avoid waiting forever.
  const ready = !img || img.complete ? Promise.resolve() : new Promise(resolve => {
    const timeout = setTimeout(resolve, 3000);
    img.onload = img.onerror = () => { clearTimeout(timeout); resolve(); };
  });
  ready.then(() => { if (!win.closed) { win.focus(); win.print(); } });
}

function Evidence({ row }) {
  return <span className={"ar-evidence " + evidenceClass(row)}>{row.evidence}</span>;
}

function DetailsDialog({ row, close }) {
  const dialog = useRef(null);
  useEffect(() => {
    if (!row || !dialog.current) return;
    const element = dialog.current;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, [row]);
  if (!row) return null;
  return <dialog ref={dialog} className="ar-dialog" onCancel={close}
    aria-labelledby="ar-dialog-title" onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div className="ar-dialog-inner">
      <header className="ar-dialog-header">
        <div><Evidence row={row}/><h3 id="ar-dialog-title">{row.action}</h3><p>{row.record}</p></div>
        <button type="button" className="ar-icon-button" aria-label="Close details" onClick={close}><X size={20}/></button>
      </header>
      <dl className="ar-detail-grid">
        <div><dt>Recorded on</dt><dd>{auditDate(row.time)} · {auditTime(row.time)}</dd></div>
        <div><dt>Recorded by</dt><dd>{actorLabel(row)}</dd></div>
        <div><dt>Area</dt><dd>{row.area}</dd></div>
        <div><dt>{recordDateLabel(row)}</dt><dd>{displayDate(row.effectiveDate) || "Not recorded"}</dd></div>
      </dl>
      {row.reason ? <section className="ar-reason"><div className="ar-section-label">Reason for change</div><p>{row.reason}</p></section>
        : row.correction ? <section className="ar-reason"><div className="ar-section-label">Reason for change</div><p>Not recorded.</p></section> : null}
      {row.changes.length > 0 && <section><h4>What changed</h4><div className="ar-table-wrap">
        <table className="ar-change-table"><thead><tr><th>Item</th><th>Before</th><th>After</th></tr></thead>
          <tbody>{row.changes.map((c,i) => <tr key={i}><td>{c.label}</td><td className="ar-before">{c.before}</td>
            <td className={c.before !== c.after ? "ar-after" : ""}>{c.after}</td></tr>)}</tbody>
        </table></div></section>}
      {row.details.length > 0 && <section><h4>{row.evidence === "Audit trail" ? "Recorded details" : "Current saved details"}</h4>
        <dl className="ar-detail-list">{row.details.map((d,i) => <div key={i}><dt>{d.label}</dt><dd>{d.value}</dd></div>)}</dl>
      </section>}
      {row.evidence !== "Audit trail" && <p className="ar-note">This entry is based on a saved record, not a permanent before-and-after history. Values and names may have changed since it was first recorded.</p>}
      <details className="ar-reference"><summary>Record references</summary>
        <dl className="ar-detail-list"><div><dt>Record ID</dt><dd>{row.reference}</dd></div><div><dt>Event ID</dt><dd>{row.id}</dd></div>
          {row.actorUid && <div><dt>Recorder user ID</dt><dd>{row.actorUid}</dd></div>}</dl>
      </details>
      <footer className="ar-dialog-footer"><button type="button" className="ar-secondary" onClick={close}>Close</button></footer>
    </div>
  </dialog>;
}

function RegisterBody({ workspace, authUser }) {
  const [draft, setDraft] = useState(defaultAuditRange);
  const [range, setRange] = useState(defaultAuditRange);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [rangeError, setRangeError] = useState("");
  const [exportError, setExportError] = useState("");
  const [view, setView] = useState("all");
  const [area, setArea] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState("");
  const key = JSON.stringify([authUser?.uid, workspace.organizationId, workspace.tenantId, range.from, range.to, revision]);

  useEffect(() => {
    let active = true;
    loadAuditRegister(workspace, range, () => active).then(value => {
      if (active) setResult({ key, ...value });
    }).catch(error => {
      if (active) {
        console.error("Audit register read failed:", error);
        setResult({ key, error: error.message || "Unable to load the register." });
      }
    });
    return () => { active = false; };
    // The request key includes the user, scope, dates and explicit refresh.
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = result?.key === key ? result : null;
  const rows = current?.rows ?? [];
  const filtered = useMemo(() => filterActivity(rows, { view, area, search }), [rows, view, area, search]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visiblePage = Math.min(page, totalPages - 1);
  const visible = filtered.slice(visiblePage * PAGE_SIZE, (visiblePage + 1) * PAGE_SIZE);
  const selected = filtered.find(row => row.id === selectedId) || null;
  const truncated = Boolean(current?.truncated?.length);
  const ready = Boolean(current?.rows && !current.error);
  const exportable = ready && !truncated && filtered.length > 0;
  const resetPage = () => { setPage(0); setSelectedId(""); };
  const reload = () => { resetPage(); setExportError(""); setRevision(n => n + 1); };
  function applyDates(e) {
    e.preventDefault();
    try {
      rangeBounds(draft.from, draft.to);
      setRangeError(""); setRange({ ...draft }); reload();
    } catch (error) { setRangeError(error.message); }
  }
  function handleExport(kind) {
    setExportError("");
    if (!exportable) return;
    try {
      if (kind === "csv") downloadCsv(workspace, filtered, range);
      else printRegister(workspace, filtered, range, view, area, search.trim());
    } catch (error) { setExportError(error.message); }
  }
  return <div className="emble-audit-register">
    <header className="ar-header"><div><h2 className="page-heading">Audit & Activity Register</h2>
      <p className="page-description mt-2">Review recorded actions and changes across {workspace.organization?.name || "your parish"}.</p></div>
      <div className="ar-actions">
        <button type="button" className="ar-secondary" onClick={reload}><RefreshCw size={16}/>Refresh</button>
        <button type="button" className="ar-secondary" disabled={!exportable} onClick={() => handleExport("csv")}><Download size={16}/>Export CSV</button>
        <button type="button" className="ar-primary" disabled={!exportable} onClick={() => handleExport("pdf")}><FileText size={16}/>Export PDF</button>
      </div>
    </header>
    {exportError && <p className="ar-alert" role="alert">{exportError}</p>}
    <form className="ar-card ar-date-filter" onSubmit={applyDates}>
      <div className="ar-date-heading"><CalendarDays size={18}/><div><strong>Recorded dates</strong>
        <small>When the action was saved, not the transaction date.</small></div></div>
      <div className="ar-date-controls">
        <label>From<input type="date" required max={draft.to} value={draft.from} onChange={e => setDraft(d => ({ ...d, from:e.target.value }))}/></label>
        <label>To<input type="date" required min={draft.from} max={dayKey()} value={draft.to} onChange={e => setDraft(d => ({ ...d, to:e.target.value }))}/></label>
        <button type="submit" className="ar-primary">Apply dates</button>
      </div>
      {rangeError && <p className="ar-alert" role="alert">{rangeError}</p>}
    </form>
    {current?.error ? <div className="ar-card ar-status" role="alert"><strong>Register unavailable</strong>
      <p>{current.error}</p><button type="button" className="ar-secondary" onClick={reload}>Try again</button></div>
      : !ready ? <div className="ar-card ar-status" role="status">Loading confirmed parish activity…</div>
      : <>
        <div className="ar-metrics">
          <div className="ar-card ar-metric"><div><span>Recorded activity</span><History size={19}/></div><strong>{number(rows.length)}{truncated ? "+" : ""}</strong><small>All available events in these dates</small></div>
          <div className="ar-card ar-metric"><div><span>Audit trail entries</span><ShieldCheck size={19}/></div><strong>{number(rows.filter(row => row.evidence === "Audit trail").length)}{truncated ? "+" : ""}</strong><small>Recorded historical changes and revisions</small></div>
          <div className="ar-card ar-metric"><div><span>Corrections & adjustments</span><ClipboardList size={19}/></div><strong>{number(rows.filter(row => row.correction).length)}{truncated ? "+" : ""}</strong><small>Changes to previously recorded amounts or commitments</small></div>
        </div>
        {truncated && <p className="ar-alert" role="alert">Some sources have more than 500 matching records. This is a partial register. Select a shorter date range before exporting.</p>}
        <section className="ar-card ar-register">
          <div className="ar-register-head"><div><h3>Activity register</h3>
            <p>{auditDate(Date.parse(range.from + "T00:00:00Z"))} – {auditDate(Date.parse(range.to + "T00:00:00Z"))} · Ghana time</p></div>
            <span className="ar-count">{number(filtered.length)} {truncated ? "available" : "matching"} {filtered.length === 1 ? "event" : "events"}</span></div>
          <div className="ar-tabs" role="group" aria-label="Register view">
            {[["all","All activity"],["audit","Audit trail"]].map(([value,label]) =>
              <button key={value} type="button" aria-pressed={view === value} onClick={() => { setView(value); resetPage(); }}>{label}</button>)}
          </div>
          <div className="ar-filters">
            <label className="ar-search">Search<div><Search size={17}/><input type="search" aria-label="Search" value={search} placeholder="Name, activity, reason or reference" onChange={e => { setSearch(e.target.value); resetPage(); }}/></div></label>
            <label>Area<select aria-label="Area" value={area} onChange={e => { setArea(e.target.value); resetPage(); }}><option value="all">All areas</option>
              {AUDIT_AREAS.map(value => <option key={value}>{value}</option>)}</select></label>
          </div>
          {!filtered.length ? <div className="ar-status"><History size={27}/><strong>No matching activity</strong><p>Try different dates, a different area or another search.</p></div>
            : <div className="ar-table-wrap"><table className="ar-log-table"><thead><tr>
              <th>Recorded on</th><th>Activity</th><th>Record</th><th>Recorded by</th><th>Details</th>
            </tr></thead><tbody>{visible.map(row => <tr key={row.id}>
              <td className="ar-date-cell"><strong>{auditDate(row.time)}</strong><small>{auditTime(row.time)}</small></td>
              <td><strong>{row.action}</strong><div className="ar-row-meta"><span>{row.area}</span><Evidence row={row}/></div></td>
              <td><strong>{row.record}</strong>{row.context && <small>Current: {row.context}</small>}{row.summary && <small>{row.evidence !== "Audit trail" && row.summary.startsWith("GH₵") ? "Current: " : ""}{row.summary}</small>}{row.effectiveDate && <small>{recordDateLabel(row)}: {displayDate(row.effectiveDate)}</small>}</td>
              <td>{actorLabel(row)}{row.actorUid && row.actor === "Name not recorded" && <small>User ID ending {row.actorUid.slice(-6)}</small>}</td>
              <td><button type="button" className="ar-view" aria-label={"View details: " + row.action + " — " + row.record} onClick={() => setSelectedId(row.id)}>View details <ArrowRight size={14}/></button></td>
            </tr>)}</tbody></table></div>}
          {filtered.length > 0 && <div className="ar-pagination"><span>Showing {number(visiblePage * PAGE_SIZE + 1)}–{number(Math.min((visiblePage+1)*PAGE_SIZE, filtered.length))} of {number(filtered.length)}</span>
            <div><button type="button" className="ar-secondary" disabled={visiblePage === 0} onClick={() => setPage(visiblePage - 1)} aria-label="Previous page"><ChevronLeft size={16}/>Previous</button>
              <span>{visiblePage + 1} of {totalPages}</span>
              <button type="button" className="ar-secondary" disabled={visiblePage + 1 >= totalPages} onClick={() => setPage(visiblePage + 1)} aria-label="Next page">Next<ChevronRight size={16}/></button></div></div>}
        </section>
        <details className="ar-coverage"><summary>What is included in this register?</summary>
          <p><strong>Audit trail:</strong> saved service, income, expense, wallet and outstanding-fund corrections; assessment calculations and configuration revisions.</p>
          <p><strong>Saved activity:</strong> source submissions, payments, receipts, wallet creation, member registrations, latest attendance closures, and available account, budget and configuration updates. These are not complete historical change logs.</p>
          <p>Only records with saved action timestamps are shown. Missing names, earlier edits, deleted records, logins and screen views cannot be reconstructed. A split wallet or ledger posting is not counted as a separate submission.</p>
        </details>
      </>}
    {/* Opening detail is a read-only interaction; no data is changed. */}
    <DetailsDialog row={selected} close={() => setSelectedId("")}/>
  </div>;
}

export default function AuditActivityTab() {
  const workspace = useOrganization();
  const { authUser } = useAuth();
  if (!canReadAuditRegister(workspace)) return null;
  return <RegisterBody key={JSON.stringify([authUser?.uid, workspace.tenantId, workspace.organizationId, workspace.permissions])}
    workspace={workspace} authUser={authUser}/>;
}
