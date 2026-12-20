import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { exportTitle, periodDate } from "../Lib/exportNaming";
import {
  buildWeeklyCollections, formatCents, percentOf, shiftWeek, todayDate,
} from "../Lib/weeklyCollections";

const money = cents => `GH₵ ${formatCents(cents)}`;
const percent = value => value == null ? "—" : `${value.toFixed(1)}%`;
const periodLabel = week => `${periodDate(week.start)} – ${periodDate(week.end)}`;
const signedMoney = cents => `${cents < 0 ? "−" : cents > 0 ? "+" : ""}${money(Math.abs(cents))}`;
const control = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40";

function GroupReport({ group, total }) {
  // Include service dates in the heading so two Sunday services or two
  // midweek meetings are identifiable even though their collections are summed.
  const services = group.services.map(service => {
    const multiple = group.services.filter(item => item.date === service.date).length > 1;
    return [
      periodDate(service.date),
      multiple ? `Service ${service.number}` : "",
      service.event,
    ].filter(Boolean).join(" · ");
  });

  return (
    <section className="report-section space-y-2">
      <h3 className="text-base font-semibold">{group.label}</h3>
      {!group.services.length ? (
        <p className="text-sm text-muted-foreground">No service records for this period.</p>
      ) : (
        <>
          <p className="service-dates text-xs text-muted-foreground">{services.join(" / ")}</p>
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full table-fixed text-sm">
              <colgroup><col style={{ width: "52%" }} /><col style={{ width: "31%" }} /><col style={{ width: "17%" }} /></colgroup>
              <thead className="bg-secondary/60">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left text-xs font-medium">Collection</th>
                  <th scope="col" className="px-3 py-2 text-right text-xs font-medium">Amount (GHS)</th>
                  <th scope="col" className="px-3 py-2 text-right text-xs font-medium">Weekly %</th>
                </tr>
              </thead>
              <tbody>
                {group.rows.map(row => (
                  <tr key={row.key} className="border-t border-border">
                    <td className="break-words px-3 py-2.5 font-medium">
                      {row.name}
                      {(row.account && row.account !== row.name || group.rows.filter(item => item.name === row.name).length > 1) && (
                        <span className="account-name block text-xs font-normal text-muted-foreground">{row.account || "Income account not recorded"}</span>
                      )}
                    </td>
                    <td className="break-words px-3 py-2.5 text-right tabular-nums">{formatCents(row.cents)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{percent(percentOf(row.cents, total))}</td>
                  </tr>
                ))}
                {!!group.difference && (
                  <tr className="border-t border-border">
                    <td className="px-3 py-2.5 text-sm">Unallocated difference</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatCents(group.difference)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{percent(percentOf(group.difference, total))}</td>
                  </tr>
                )}
              </tbody>
              <tfoot className="border-t border-border bg-primary/5 font-semibold">
                <tr>
                  <th scope="row" className="px-3 py-3 text-left">Subtotal</th>
                  <td className="px-3 py-3 text-right tabular-nums">{formatCents(group.total)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{percent(percentOf(group.total, total))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function AttendanceSummary({ report }) {
  const { attendance: a, serviceCount } = report;
  return (
    <section className="report-section space-y-3">
      <h3 className="text-base font-semibold">Attendance summary</h3>
      <dl className="summary-grid grid grid-cols-3 gap-2">
        {[
          ["Adults", a.adults, a.adultsKnown],
          ["Children", a.children, a.childrenKnown],
          ["Total attendance", a.total, a.known],
        ].map(([label, value, known]) => (
          <div key={label} className="summary-cell rounded-lg border border-border p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">{known ? value.toLocaleString("en-GH") : "—"}</dd>
            <p className="text-xs text-muted-foreground">{known}/{serviceCount} services</p>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">Attendance is summed across recorded services, not unique people. Missing counts are excluded.{a.provisional > 0 ? ` Includes ${a.provisional} provisional attendance record(s).` : ""}</p>
    </section>
  );
}

const PRINT_CSS = `
  @page { size: A4; margin: 15mm; }
  * { box-sizing: border-box; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  body { font: 10.5pt Arial, sans-serif; color: #263b3b; margin: 0; overflow-wrap: anywhere; }
  header { display: flex; align-items: center; gap: 14px; border-bottom: 1px solid #dce5e3; padding-bottom: 13px; margin-bottom: 18px; }
  header img { width: 56px; height: 56px; object-fit: contain; }
  h1, h2, h3, p, dl, dd { margin: 0; }
  h1 { font-size: 15pt; color: #17585b; margin-bottom: 4px; }
  h2 { font-size: 13pt; margin-bottom: 4px; }
  h3 { font-size: 12pt; color: #17585b; margin-bottom: 8px; break-after: avoid; }
  p { line-height: 1.45; }
  .report-section { margin-top: 18px; }
  .service-dates { font-size: 9pt; color: #526562; margin-bottom: 8px; break-after: avoid; }
  .account-name { display: block; font-size: 8.5pt; color: #526562; margin-top: 3px; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { padding: 7px 8px; border-bottom: 1px solid #dce5e3; text-align: right; }
  th:first-child, td:first-child { text-align: left; }
  thead { display: table-header-group; background: #e4efeb; }
  tfoot { display: table-row-group; background: #edf5f3; font-weight: bold; }
  tr { break-inside: avoid; }
  .grand-total { margin: 16px 0; padding: 13px 15px; border: 1px solid #dce5e3; background: #edf5f3; display: flex; align-items: center; justify-content: space-between; gap: 12px; break-inside: avoid; }
  .grand-total strong { color: #17585b; font-size: 18pt; }
  .summary-grid { display: flex; gap: 10px; margin-bottom: 8px; }
  .summary-cell { flex: 1; min-width: 0; padding: 10px; border: 1px solid #dce5e3; break-inside: avoid; }
  dt { font-size: 9pt; color: #526562; }
  dd { margin: 5px 0; font-weight: bold; }
  .analysis p { margin-top: 6px; }
  .report-note { margin-top: 9px; font-size: 9pt; color: #526562; }
  .report-footer { border-top: 1px solid #dce5e3; margin-top: 18px; padding-top: 9px; font-size: 9pt; color: #526562; }
  .print-controls { margin: 0 0 18px; }
  .print-controls button { font: inherit; padding: 8px 14px; cursor: pointer; }
  @media screen { body { max-width: 850px; margin: 24px auto; padding: 0 16px; } }
  @media print { .print-controls { display: none; } }
`;

export default function WeeklyCollectionsReport({ records, workspace, onClose, loadError }) {
  const dialog = useRef(null);
  const content = useRef(null);
  const today = todayDate();
  const [selectedDate, setSelectedDate] = useState(today);
  const [includeAttendance, setIncludeAttendance] = useState(false);
  const [includeComparison, setIncludeComparison] = useState(true);
  const [printError, setPrintError] = useState("");
  const report = useMemo(() => buildWeeklyCollections(records, selectedDate), [records, selectedDate]);
  const incompleteWeek = report && report.week.end > today;
  const printable = report?.serviceCount > 0 && !report.invalidAmounts && !loadError && selectedDate <= today;

  useEffect(() => {
    // Native modal supplies focus trapping, background isolation and Escape.
    // The parent unmounts it on close, restoring focus to the report button.
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  function changeDate(date) {
    setSelectedDate(date);
    setPrintError("");
  }

  async function printReport() {
    if (!printable || !content.current) return;
    setPrintError("");
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      setPrintError("Allow pop-ups in your browser to export this report.");
      return;
    }
    // Clone the actual preview, not user-supplied HTML. This keeps the PDF and
    // on-screen totals identical and does not print the dashboard or controls.
    const doc = printWindow.document;
    doc.open();
    doc.write(`<!doctype html><html><head><meta charset="utf-8"><style>${PRINT_CSS}</style></head><body></body></html>`);
    doc.close();
    doc.title = exportTitle(workspace, "Weekly Collections Report", periodLabel(report.week));
    const controls = doc.createElement("div");
    controls.className = "print-controls";
    const button = doc.createElement("button");
    button.textContent = "Print / Save as PDF";
    button.onclick = () => printWindow.print();
    controls.appendChild(button);
    const hint = doc.createElement("p");
    hint.textContent = "Turn off browser headers and footers in the print dialog.";
    controls.appendChild(hint);
    doc.body.append(controls, doc.importNode(content.current, true));

    // The logo may be inherited from the diocese. Wait for it before printing,
    // but don't leave the report stuck if the image cannot be downloaded.
    await Promise.all(Array.from(doc.images, img => new Promise(resolve => {
      if (img.complete && img.naturalWidth) { resolve(); return; }
      const finish = () => {
        clearTimeout(timer);
        if (!img.naturalWidth) img.hidden = true;
        resolve();
      };
      const timer = setTimeout(finish, 4000);
      img.onload = img.onerror = finish;
      if (img.complete) finish();
    })));
    if (!printWindow.closed) { printWindow.focus(); printWindow.print(); }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="weekly-report-heading"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      className="fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%_-_1rem)] max-w-3xl overflow-y-auto rounded-2xl border border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/40"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-card px-4 py-4 sm:px-6">
        <h2 id="weekly-report-heading" className="text-lg font-semibold">Weekly collections report</h2>
        <button type="button" aria-label="Close weekly report" onClick={onClose} className={control}><X size={18} /></button>
      </div>

      <div className="space-y-5 p-4 sm:p-6">
        <div className="space-y-3 rounded-xl border border-border bg-secondary/30 p-3 sm:p-4">
          <label htmlFor="weekly-report-date" className="block text-sm font-medium">Select any date in the week</label>
          <div className="flex min-w-0 items-center gap-2">
            <button type="button" aria-label="Previous week" disabled={!report} onClick={() => changeDate(shiftWeek(selectedDate, -1))} className={control}><ChevronLeft size={17} /></button>
            <input id="weekly-report-date" type="date" value={selectedDate} max={today} onChange={event => changeDate(event.target.value)} className="block h-10 min-w-0 flex-1 w-full max-w-full appearance-none rounded-lg border border-border bg-card px-2 text-sm" />
            <button type="button" aria-label="Next week" disabled={!report || report.week.end >= today} onClick={() => changeDate([shiftWeek(selectedDate, 1), today].sort()[0])} className={control}><ChevronRight size={17} /></button>
          </div>
          {report && <p className="flex items-center gap-2 text-sm font-medium text-primary"><CalendarDays size={15} className="shrink-0" /> {periodLabel(report.week)}</p>}
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={includeComparison} onChange={event => setIncludeComparison(event.target.checked)} /> Previous week comparison</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={includeAttendance} onChange={event => setIncludeAttendance(event.target.checked)} /> Attendance summary</label>
          </div>
        </div>

        {(loadError || printError) && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{loadError || printError}</p>}

        {!report || selectedDate > today ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Select a valid date to preview the report.</p>
        ) : !report.serviceCount ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No service records were recorded for this week.</p>
        ) : (
          <article ref={content} className="space-y-5 rounded-xl border border-border bg-card p-4 sm:p-6">
            <header className="flex items-center gap-3 border-b border-border pb-4">
              {workspace.logoUrl && <img src={workspace.logoUrl} alt="Parish logo" className="h-12 w-12 shrink-0 object-contain sm:h-14 sm:w-14" />}
              <div className="min-w-0">
                <h1 className="break-words text-base font-semibold">{workspace.organization?.name || "Parish"}</h1>
                <h2 className="text-sm font-medium">Weekly Collections Report</h2>
                <p className="mt-1 text-xs text-muted-foreground">{periodLabel(report.week)}</p>
              </div>
            </header>
            <div className="grand-total flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-primary/5 p-4">
              <div><p className="text-sm font-medium">Total recorded collections</p><p className="text-xs text-muted-foreground">{report.serviceCount} service{report.serviceCount === 1 ? "" : "s"} recorded</p></div>
              <strong className="break-all text-xl font-semibold tabular-nums text-primary sm:text-2xl">{money(report.total)}</strong>
            </div>
            {incompleteWeek && <p className="report-note text-xs text-muted-foreground">Week in progress — includes records available as of {periodDate(today)}.</p>}
            {report.invalidAmounts > 0 && <p role="alert" className="report-note text-sm text-red-700">Some collection amounts or totals are missing or invalid. The figures below are incomplete. Correct the affected service records before exporting.</p>}
            {report.invalidDates > 0 && <p className="report-note text-xs text-muted-foreground">{report.invalidDates} record(s) in the register have an invalid or missing date and could not be assigned to a week.</p>}
            {report.groups.filter(group => group.id !== "other" || group.services.length > 0).map(group => <GroupReport key={group.id} group={group} total={report.total} />)}
            <section className="report-section space-y-3 rounded-lg border border-border p-4">
              <h3 className="text-base font-semibold">Weekly analysis</h3>
              <dl className="summary-grid grid grid-cols-1 gap-2 sm:grid-cols-3">
                {report.groups.filter(group => group.services.length).map(group => (
                  <div key={group.id} className="summary-cell rounded-lg bg-secondary/50 p-3">
                    <dt className="text-xs text-muted-foreground">{group.label}</dt>
                    <dd className="mt-1 text-lg font-semibold tabular-nums">{percent(percentOf(group.total, report.total))}</dd>
                    <p className="text-xs tabular-nums">{money(group.total)}</p>
                  </div>
                ))}
              </dl>
              <div className="analysis space-y-2 text-sm">
                {report.largestCollection && (
                  <p><strong>Largest collection:</strong> {report.largestCollection.name} ({report.largestCollection.group.toLowerCase()}) — {money(report.largestCollection.cents)} ({percent(percentOf(report.largestCollection.cents, report.total))} of the week).</p>
                )}
                {includeComparison && (
                  report.comparison ? (
                    <>
                      <p><strong>Previous week:</strong> {money(report.comparison.total)} <span className="text-muted-foreground">({periodLabel(report.comparison.week)})</span></p>
                      <p><strong>Change:</strong> {signedMoney(report.comparison.difference)}{report.comparison.percent != null && ` (${report.comparison.percent > 0 ? "+" : ""}${percent(report.comparison.percent)})`}. {incompleteWeek && "Current week is incomplete; the previous week covers seven days."}</p>
                    </>
                  ) : <p className="text-muted-foreground">Previous week comparison unavailable: no comparable recorded figures.</p>
                )}
              </div>
            </section>
            {includeAttendance && <AttendanceSummary report={report} />}
            <footer className="report-footer space-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
              {report.mismatchedRecords > 0 && <p>{report.mismatchedRecords} service record(s) have totals that differ from their stored collection breakdowns. Any net difference is shown separately; recorded totals are retained.</p>}
              <p>Figures are based on recorded services, not bank deposits or other income entries. Percentages are shares of the weekly total and may differ slightly due to rounding.</p>
              <p>Generated on {periodDate(today)}</p>
            </footer>
          </article>
        )}
      </div>
      <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-border bg-card px-4 py-3 sm:px-6">
        <button type="button" className={control} onClick={onClose}>Close</button>
        <button type="button" onClick={printReport} disabled={!printable} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"><Download size={16} /> Export PDF</button>
      </div>
    </dialog>
  );
}
