import { useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, Download } from "lucide-react";
import { exportTitle, periodDate } from "../Lib/exportNaming";

const money = value => Number(value).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const show = value => value == null || value === "" ? "—" : value;

/** Use recorded snapshots, not today's configuration: renamed or archived fields
 * must retain their historical labels and account classifications. Older records
 * have only scalar collection values; do not invent an account for those rows. */
function collectionRows(record) {
  if (Array.isArray(record.collections)) return record.collections.map(c => ({
    id: c.fieldId, name: c.collectionName, account: c.accountName, amount: c.amount,
  }));
  return [["offering", "Offering"], ["childrenOffering", "Children's Offering"],
    ["contributions", "Contributions"], ["tithe", "Tithe"]]
    .filter(([key]) => record[key] != null)
    .map(([key, name]) => ({ id: key, name, amount: record[key] }));
}

function recordedDate(value) {
  const date = value?.toDate ? value.toDate() : value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString("en-GB") : "—";
}

export default function ServiceRecordDetail({ record, workspace, onBack, label }) {
  const content = useRef(null);
  const reduce = useReducedMotion();
  const rows = collectionRows(record);
  const total = record.totalAmount ?? rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const date = periodDate(record.date);
  const title = `${label}${record.serviceNumber && !/Service \d/i.test(label) ? ` · Service ${record.serviceNumber}` : ""}`;
  const info = [["Service date", date], ["Service number", record.serviceNumber], ["Recorded by", record.recordedBy || record.approvedBy], ["Destination wallet", record.sourceWalletName], ["Recorded on", recordedDate(record.timestamp)], ["Attendance status", record.attendanceStatus]];
  if (record.eventName) info.push(["Event name", record.eventName]);

  // Print only this report, not the dashboard shell. Clone rendered DOM so user
  // supplied labels remain text rather than executable HTML in the print window.
  async function printRecord() {
    const report = window.open("", "_blank");
    if (!report) { window.alert("Allow pop-ups to print this service record."); return; }
    const doc = report.document;
    doc.open();
    doc.write('<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:15mm}body{font:12px Arial,sans-serif;color:#263b3b}h1,h2,h3{color:#17585b}h1{font-size:22px}h2{font-size:18px}h3{font-size:14px;margin-top:22px}img{max-width:64px;max-height:64px}table{width:100%;border-collapse:collapse}th,td{padding:9px;border-bottom:1px solid #dce5e3;text-align:left}th:last-child,td:last-child{text-align:right}thead{display:table-header-group}tr{break-inside:avoid}dl{display:grid;grid-template-columns:1fr 1fr;gap:12px}dt{color:#52615f}dd{margin:4px 0;font-weight:bold}.summary{display:flex;gap:16px}.summary>div{flex:1;padding:12px;background:#edf5f3;border:1px solid #dce5e3}header{border-bottom:1px solid #dce5e3;padding-bottom:12px}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}</style></head><body></body></html>');
    doc.close();
    doc.title = exportTitle(workspace, title, date);
    doc.body.appendChild(doc.importNode(content.current, true));
    await Promise.all(Array.from(doc.images, img => img.complete ? Promise.resolve() : new Promise(resolve => { const timer = setTimeout(resolve, 3000); img.onload = img.onerror = () => { clearTimeout(timer); resolve(); }; })));
    if (!report.closed) { report.focus(); report.print(); }
  }

  return <motion.div initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5 min-w-0">
    <div className="flex flex-wrap justify-between gap-3">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-sm text-primary"><ArrowLeft size={18}/> Back to Service Records</button>
      <button type="button" onClick={printRecord} className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm"><Download size={16}/> Export PDF</button>
    </div>
    <article ref={content} className="rounded-2xl border border-border bg-card p-5 sm:p-8 space-y-6">
      <header className="flex items-center gap-4 border-b border-border pb-5">
        {workspace.logoUrl && <img src={workspace.logoUrl} alt="Parish logo" className="w-16 h-16 object-contain"/>}
        <div><h1 className="text-xl font-semibold">{workspace.organization?.name || "Parish"}</h1><p className="text-sm text-muted-foreground">Service record</p></div>
      </header>
      <div><h2 className="text-2xl font-semibold">{title}</h2><p className="text-muted-foreground">{show(date)}</p></div>
      <div className="summary grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-primary/10 p-4"><p className="text-sm">Total collections</p><strong className="text-xl text-primary">GH₵ {money(total)}</strong></div>
        <div className="rounded-xl bg-secondary p-4"><p className="text-sm">Total attendance</p><strong className="text-xl">{show(record.totalAttendance)}</strong></div>
      </div>
      <section><h3 className="font-semibold mb-3">Service information</h3><dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">{info.map(([name,value]) => <div key={name}><dt className="text-sm text-muted-foreground">{name}</dt><dd className="font-medium">{show(value)}</dd></div>)}</dl></section>
      <section><h3 className="font-semibold mb-3">Attendance breakdown</h3><dl className="grid grid-cols-3 gap-3">{[["Adults",record.numberAdults],["Children",record.numberChildren],["Total",record.totalAttendance]].map(([name,value]) => <div key={name}><dt className="text-sm text-muted-foreground">{name}</dt><dd className="text-lg font-semibold">{show(value)}</dd></div>)}</dl></section>
      <section><h3 className="font-semibold mb-3">Financial collections</h3><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="bg-secondary text-left"><th className="p-3">Collection</th><th className="p-3">Income account</th><th className="p-3 text-right">GHS</th></tr></thead><tbody>{rows.map(row => <tr key={row.id} className="border-b border-border"><td className="p-3">{show(row.name)}</td><td className="p-3">{show(row.account)}</td><td className="p-3 text-right tabular-nums">{row.amount == null ? "—" : money(row.amount)}</td></tr>)}</tbody><tfoot><tr className="font-semibold"><td colSpan={2} className="p-3">Total collections</td><td className="p-3 text-right">{money(total)}</td></tr></tfoot></table></div></section>
      {!!record.additionalInformation?.length && <section><h3 className="font-semibold mb-3">Additional information</h3><dl>{record.additionalInformation.map((field,i) => <div key={i}><dt>{field.name}</dt><dd>{show(field.value)}</dd></div>)}</dl></section>}
      <p className="text-xs text-muted-foreground">A dash indicates information not recorded or unavailable in the original record.</p>
    </article>
  </motion.div>;
}
