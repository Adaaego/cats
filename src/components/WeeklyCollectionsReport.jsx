import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { exportTitle } from "../Lib/exportNaming";
import {
  buildWeeklyCollections, shiftWeek, todayDate,
} from "../Lib/weeklyCollections";

import WeeklyReportDocument, { REPORT_CSS, periodLabel } from "./WeeklyReportDocument";

const control = "inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-foreground shadow-sm shadow-black/5 transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40";

// Screen and exported pages use the same report CSS; only print controls
// and the page margins belong to the separate browser print window.
const PRINT_CSS = `
  ${REPORT_CSS}
  @page { size:A4; margin:13mm; }
  html, body { margin:0; padding:0; background:#fff; }
  .print-controls { max-width:850px; margin:16px auto; padding:0 16px; font:12px Arial,sans-serif; }
  .print-controls button { font:inherit; padding:8px 14px; cursor:pointer; }
  @media screen { .weekly-sheet { max-width:850px; margin:16px auto; } }
  @media print { .print-controls { display:none; } }
`;

export default function WeeklyCollectionsReport({ records, workspace, onClose, loadError, reportingPeriods }) {
  const dialog = useRef(null);
  const content = useRef(null);
  const today = todayDate();
  const [selectedDate, setSelectedDate] = useState(today);
  const [includeAttendance, setIncludeAttendance] = useState(false);
  const [includeComparison, setIncludeComparison] = useState(true);
  const [printError, setPrintError] = useState("");
  const report = useMemo(() => buildWeeklyCollections(records, selectedDate, today, reportingPeriods), [records, selectedDate, today, reportingPeriods]);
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
    doc.title = exportTitle(workspace, "Weekly Collections Report", periodLabel({...report.week, end: report.through}));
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
      className="fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%_-_1rem)] max-w-4xl overflow-y-auto rounded-xl border border-border bg-card p-0 text-foreground shadow-[0_1px_1px_rgba(16,24,40,0.04),0_24px_64px_-16px_rgba(16,24,40,0.35)] backdrop:bg-slate-900/40 backdrop:backdrop-blur-[2px]"
    >
      <style>{REPORT_CSS}</style>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-card px-4 py-4 sm:px-6">
        <h2 id="weekly-report-heading" className="text-base font-semibold tracking-tight">Weekly collections report</h2>
        <button type="button" aria-label="Close weekly report" onClick={onClose} className={control}><X size={17} /></button>
      </div>

      <div className="space-y-6 p-4 sm:p-6">
        <div className="space-y-4 rounded-lg border border-border bg-secondary/40 p-4 sm:p-5">
          <label htmlFor="weekly-report-date" className="block text-sm font-medium">Select any date in the week</label>
          <div className="flex min-w-0 items-center gap-2">
            <button type="button" aria-label="Previous week" disabled={!report} onClick={() => changeDate(shiftWeek(selectedDate, -1))} className={control}><ChevronLeft size={17} /></button>
            <input id="weekly-report-date" type="date" value={selectedDate} max={today} onChange={event => changeDate(event.target.value)} className="block h-10 min-w-0 flex-1 w-full max-w-full appearance-none rounded-md border border-border bg-card px-3 text-sm shadow-sm shadow-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40" />
            <button type="button" aria-label="Next week" disabled={!report || report.week.end >= today} onClick={() => changeDate([shiftWeek(selectedDate, 1), today].sort()[0])} className={control}><ChevronRight size={17} /></button>
          </div>
          {report && <p className="flex w-fit items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary"><CalendarDays size={15} className="shrink-0" /> {periodLabel(report.week)}</p>}
          <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-border pt-4 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 rounded accent-primary" checked={includeComparison} onChange={event => setIncludeComparison(event.target.checked)} /> Previous week comparison</label>
            <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 rounded accent-primary" checked={includeAttendance} onChange={event => setIncludeAttendance(event.target.checked)} /> Attendance summary</label>
          </div>
        </div>

        {(loadError || printError) && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">{loadError || printError}</p>}

        {!report || selectedDate > today ? (
          <p className="rounded-lg border border-dashed border-border py-12 text-center text-sm text-muted-foreground">Select a valid date to preview the report.</p>
        ) : !report.serviceCount ? (
          <p className="rounded-lg border border-dashed border-border py-12 text-center text-sm text-muted-foreground">No service records were recorded for this week.</p>
        ) : (
          <div ref={content}>
            <WeeklyReportDocument
              report={report}
              workspace={workspace}
              today={today}
              includeComparison={includeComparison}
              includeAttendance={includeAttendance}
            />
          </div>
        )}
      </div>
      <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-border bg-card px-4 py-3 sm:px-6">
        <button type="button" className={control} onClick={onClose}>Close</button>
        <button type="button" onClick={printReport} disabled={!printable} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm shadow-black/10 ring-1 ring-inset ring-black/10 transition hover:opacity-90 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"><Download size={16} /> Export PDF</button>
      </div>
    </dialog>
  );
}