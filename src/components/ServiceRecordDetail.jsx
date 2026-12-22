import { useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, Download } from "lucide-react";
import { exportTitle, periodDate } from "../Lib/exportNaming";
import { ServiceCorrectionAction, ServiceRecordAudit } from "./ServiceRecordCorrections";
import { serviceWalletName } from "../Lib/serviceWallets";

const money = value => Number(value).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const show = value => value == null || value === "" ? "—" : value;
const palette = ["#216b68", "#82b2a3", "#cba85d", "#537c9a", "#b2a2c6", "#c48f7c", "#819c69"];
const share = (amount, total) => total > 0 ? Number(amount || 0) / total * 100 : 0;

/** Use recorded snapshots, not today's configuration: renamed or archived fields
 * must retain their historical labels and account classifications. */
function collectionRows(record) {
  if (Array.isArray(record.collections)) return record.collections.map((c, index) => ({
    id: c.collectionFieldId || c.fieldId || index, name: c.collectionName, account: c.accountName, amount: c.amount,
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

/**
 * The attendance panel is a read-only summary of the service's saved counts.
 * Adult subgroups belong to the adult figure; other configured counts (e.g.
 * communion) are observations, not extra people. Keep the same markup and
 * scoped styles in the PDF, which clones this report into a print window.
 */
function AttendanceSummary({ record }) {
  const breakdown = record.adultBreakdown;
  const additional = Array.isArray(record.additionalAttendance)
    ? record.additionalAttendance : [];
  const adultGroups = breakdown ? [
    ["Male adults", breakdown.male],
    ["Female adults", breakdown.female],
    // Avoid an unnecessary zero-only tile. Unknown and nonzero values
    // remain visible, and an explicitly entered zero elsewhere is preserved.
    ...(breakdown.unclassified !== 0 ? [["Sex not recorded", breakdown.unclassified]] : []),
  ] : [];

  return <section aria-labelledby="service-attendance-heading">
    <h3 id="service-attendance-heading" className="mb-4 text-sm font-semibold">Attendance breakdown</h3>
    {/* Scoped CSS travels with the cloned report. Theme tokens follow the
        active dashboard theme; fallbacks match the light PDF palette.
        Grid dividers distinguish adjacent counts without adding separate
        cards; row-start borders reset as configured fields wrap on mobile. */}
    <style>{`
      .attendance-panel {
        --ap-border: var(--border, #dce5e3);
        --ap-muted: var(--muted-foreground, #52615f);
        --ap-divider: color-mix(in srgb, var(--ap-border) 82%, var(--ap-muted));
        --ap-text: var(--foreground, #263b3b);
        --ap-tint: color-mix(in srgb, var(--secondary, #e3eeeb) 48%, var(--card, #fff));
        --ap-accent: var(--primary, #17585b);
        border: 1px solid var(--ap-border);
        border-radius: 10px;
        color: var(--ap-text);
      }
      .attendance-panel dl { display: block; margin: 0; padding: 0; }
      .attendance-panel dt { color: var(--ap-muted); font-size: 12px; font-weight: 400; line-height: 1.45; overflow-wrap: anywhere; }
      .attendance-panel dd { margin: 5px 0 0; color: inherit; font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
      .attendance-main { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .attendance-main.has-breakdown { grid-template-columns: minmax(0, 2fr) repeat(2, minmax(0, 1fr)); }
      .attendance-main > div { min-width: 0; padding: 17px 20px; }
      .attendance-main > div + div { border-left: 1px solid var(--ap-divider); }
      .attendance-main > div > dl > dd { font-size: 25px; line-height: 1.25; letter-spacing: -.035em; }
      .attendance-main .attendance-total { background: var(--ap-tint); border-radius: 0 9px 9px 0; }
      .attendance-main .attendance-total dd { color: var(--ap-accent); }
      .attendance-panel.has-extras .attendance-total { border-bottom-right-radius: 0; }
      .attendance-panel .attendance-adult-groups {
        display: grid; grid-template-columns: repeat(var(--ap-adult-cols), minmax(0, 1fr));
        gap: 0; margin-top: 13px; padding-top: 11px;
        border-top: 1px solid var(--ap-border);
      }
      .attendance-adult-groups > div { min-width: 0; padding-inline: 14px; }
      .attendance-adult-groups > div:first-child { padding-left: 0; }
      .attendance-adult-groups > div + div { border-left: 1px solid var(--ap-divider); }
      .attendance-adult-groups > div:last-child { padding-right: 0; }
      .attendance-adult-groups dd { font-size: 16px; line-height: 1.3; }
      .attendance-panel .attendance-extras { border-top: 1px solid var(--ap-border); padding: 15px 20px 17px; }
      .attendance-panel .attendance-extras-title { margin: 0 0 12px; font-size: 12px; font-weight: 600; }
      .attendance-extras-title span { display: block; color: var(--ap-muted); font-size: 11px; font-weight: 400; margin-top: 2px; }
      .attendance-panel .attendance-extra-grid { display: grid; grid-template-columns: repeat(var(--ap-extra-cols), minmax(0, 1fr)); gap: 0; }
      .attendance-extra-grid > div {
        min-width: 0; border-top: 1px solid var(--ap-divider);
        padding: 10px 14px; border-left: 1px solid var(--ap-divider);
      }
      .attendance-extra-grid > div:nth-child(4n + 1) { border-left: 0; padding-left: 0; }
      .attendance-extra-grid dd { font-size: 18px; line-height: 1.3; }
      @media screen {
        .attendance-panel { container-type: inline-size; }
        @container (max-width: 560px) {
          .attendance-main.has-breakdown { grid-template-columns: repeat(2,minmax(0,1fr)); }
          .attendance-main.has-breakdown .attendance-adults { grid-column: 1 / -1; border-bottom: 1px solid var(--ap-border); }
          .attendance-main.has-breakdown .attendance-children { border-left: 0; }
          .attendance-main > div { padding: 14px 12px; }
          .attendance-main .attendance-total { border-radius: 0 9px 0 0; }
          .attendance-main.has-breakdown .attendance-total { border-radius: 0 0 9px 0; }
          .attendance-panel.has-extras .attendance-main.has-breakdown .attendance-total { border-radius: 0; }
          .attendance-main > div > dl > dd { font-size: 22px; }
          .attendance-panel .attendance-extras { padding: 13px 12px; }
          .attendance-panel .attendance-extra-grid { grid-template-columns: repeat(var(--ap-extra-cols-mobile), minmax(0, 1fr)); gap: 0; }
          .attendance-extra-grid > div:nth-child(even) { border-left: 1px solid var(--ap-divider); padding-left: 12px; }
          .attendance-extra-grid > div:nth-child(odd) { border-left: 0; padding-left: 0; }
          .attendance-extra-grid > div:nth-child(odd):last-child { grid-column: 1 / -1; }
        }
        @container (max-width: 400px) {
          .attendance-adult-groups.has-three { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .attendance-adult-groups.has-three > div:last-child {
            grid-column: 1 / -1; border-left: 0; border-top: 1px solid var(--ap-divider);
            padding: 10px 0 0; margin-top: 10px;
          }
        }
        @container (max-width: 360px) {
          .attendance-main:not(.has-breakdown) { grid-template-columns: repeat(2,minmax(0,1fr)); }
          .attendance-main:not(.has-breakdown) .attendance-total {
            grid-column: 1 / -1; border-left: 0; border-top: 1px solid var(--ap-border);
            border-radius: 0 0 9px 9px;
          }
          .attendance-panel.has-extras .attendance-main:not(.has-breakdown) .attendance-total { border-radius: 0; }
        }
      }
      @media print {
        .attendance-panel { break-inside: auto; }
        .attendance-main { break-inside: avoid; page-break-inside: avoid; }
        .attendance-main > div { padding: 9px 12px; }
        .attendance-main > div > dl > dd { font-size: 20px; }
        .attendance-panel .attendance-adult-groups { margin-top: 8px; padding-top: 7px; }
        .attendance-panel .attendance-extras { padding: 9px 12px; }
        .attendance-panel .attendance-extras-title { margin-bottom: 7px; break-after: avoid; }
        .attendance-panel .attendance-extra-grid { gap: 0; }
        .attendance-extra-grid > div { padding-top: 5px; padding-bottom: 5px; break-inside: avoid; }
        .attendance-extra-grid dd { font-size: 14px; }
        .attendance-panel dt { font-size: 10px; }
      }
    `}</style>
    <div className={`attendance-panel${additional.length ? " has-extras" : ""}`}>
      <div className={`attendance-main${adultGroups.length ? " has-breakdown" : ""}`}>
        <div className="attendance-adults">
          <dl><dt>Adults</dt><dd>{show(record.numberAdults)}</dd></dl>
          {adultGroups.length > 0 && <dl
            className={`attendance-adult-groups${adultGroups.length === 3 ? " has-three" : ""}`}
            style={{ "--ap-adult-cols": adultGroups.length }}
            aria-label="Included in adults"
          >
            {adultGroups.map(([name, value]) => <div key={name}>
              <dt>{name}</dt><dd>{show(value)}</dd>
            </div>)}
          </dl>}
        </div>
        <div className="attendance-children"><dl><dt>Children</dt><dd>{show(record.numberChildren)}</dd></dl></div>
        <div className="attendance-total"><dl><dt>Total attendance</dt><dd>{show(record.totalAttendance)}</dd></dl></div>
      </div>
      {additional.length > 0 && <div className="attendance-extras">
        <p className="attendance-extras-title">Additional counts<span>Not added to total attendance.</span></p>
        {/* Read field names and values from the session snapshot so a parish
            can add, rename or archive fields without changing older reports.
            Unknown values remain dashes, and are never converted to zero. */}
        <dl className="attendance-extra-grid" style={{
          "--ap-extra-cols": Math.min(4, additional.length),
          "--ap-extra-cols-mobile": Math.min(2, additional.length),
        }}>
          {additional.map((row, i) => <div key={row.id ?? i}><dt>{show(row.name)}</dt><dd>{show(row.value)}</dd></div>)}
        </dl>
      </div>}
    </div>
  </section>;
}

export default function ServiceRecordDetail({ record, workspace, onBack, label }) {
  const content = useRef(null);
  const reduce = useReducedMotion();
  const rows = collectionRows(record).map((row, index) => ({...row, color: palette[index % palette.length]}));
  const total = Number(record.recordedTotalAmount ?? record.totalAmount ?? rows.reduce((sum, row) => sum + Number(row.amount || 0), 0));
  const date = periodDate(record.date);
  const title = label || "Service record";
  const split = record.walletAllocationVersion === 1 && Array.isArray(record.walletAllocations);
  // Collections explain what was received; the saved service-level wallet
  // allocations explain where it went. Keep these separate in the report.
  const allocatedTotal = split ? record.walletAllocations.reduce((sum, wallet) => sum + Math.round(Number(wallet.amount || 0) * 100), 0) / 100 : total;
  const info = [["Service date", date], ["Service number", record.serviceNumber], ["Recorded by", record.recordedBy || record.approvedBy], [split ? "Destination wallets" : "Destination wallet", serviceWalletName(record)], ["Recorded on", recordedDate(record.timestamp)], ["Attendance status", record.attendanceStatus]];
  if (record.eventName) info.push(["Event name", record.eventName]);

  // Print the service report, not the dashboard shell or interactive correction form.
  // Cloning rendered DOM keeps parish names and user-supplied labels as safe text.
  async function printRecord() {
    const report = window.open("", "_blank");
    if (!report) { window.alert("Allow pop-ups to print this service record."); return; }
    const doc = report.document;
    doc.open();
    doc.write('<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:15mm}body{font:12px Arial,sans-serif;color:#263b3b}h1,h2,h3{color:#17585b}h1{font-size:20px;margin:0}h2{font-size:19px;margin-bottom:4px}h3{font-size:14px;margin-top:20px;break-after:avoid}p{margin:4px 0}img{max-width:55px;max-height:55px}table{width:100%;border-collapse:collapse}th,td{padding:8px;border-bottom:1px solid #dce5e3;text-align:left}th:nth-last-child(-n+2),td:nth-last-child(-n+2){text-align:right}table.wallet-allocation-table th:first-child,table.wallet-allocation-table td:first-child{text-align:left}th,tfoot{background:#edf3f1}.collection-table{table-layout:fixed}.collection-table th,.collection-table td{overflow-wrap:anywhere;vertical-align:top}.collection-table .amount-cell,.collection-table .percent-cell{text-align:right}.collection-table td.amount-cell,.collection-table td.percent-cell{white-space:nowrap}.wallet-allocation-table td,.wallet-allocation-table th{vertical-align:middle}.wallet-allocation-table td:first-child{overflow-wrap:anywhere}.wallet-mark{display:inline-block;width:7px;height:7px;border-radius:50%;background:#217a80;margin-right:5px}.wallet-share{font-size:10px;color:#52615f}thead{display:table-header-group}tr{break-inside:avoid}dl{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0}dt{color:#52615f}dd{margin:4px 0;font-weight:bold}.summary{display:flex;gap:12px;margin:14px 0}.summary>div{flex:1;padding:12px;background:#edf5f3;border:1px solid #dce5e3;border-radius:6px}.report-header{display:flex;gap:12px;align-items:center;border-bottom:1px solid #dce5e3;padding-bottom:12px}.collection-bar{display:flex;height:9px;border-radius:5px;overflow:hidden;margin:8px 0}.collection-legend{display:flex;flex-wrap:wrap;gap:8px;font-size:10px;margin-bottom:10px}.collection-dot{display:inline-block;height:7px;width:7px;border-radius:50%;margin-right:4px}.report-note{border-top:1px solid #dce5e3;padding-top:8px;margin-top:14px;font-size:10px;color:#52615f}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}</style></head><body></body></html>');
    doc.close();
    doc.title = exportTitle(workspace, title, date);
    doc.body.appendChild(doc.importNode(content.current, true));
    await Promise.all(Array.from(doc.images, img => img.complete ? Promise.resolve() : new Promise(resolve => {
      const timer = setTimeout(resolve, 3000); img.onload = img.onerror = () => { clearTimeout(timer); resolve(); };
    })));
    if (!report.closed) { report.focus(); report.print(); }
  }

  return <motion.div initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5 min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><ArrowLeft size={16}/> Back to Service Records</button>
      <div className="flex flex-wrap items-center gap-2">
        <ServiceCorrectionAction record={record} workspace={workspace}/>
        <button type="button" onClick={printRecord} className="inline-flex items-center gap-2 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground shadow-sm transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><Download size={15}/> Export PDF</button>
      </div>
    </div>
    <article ref={content} className="space-y-8 min-w-0 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-10">
      {/* The same semantic table becomes a stacked collection list on phones.
          Screen-only styles leave the print document as a four-column table. */}
      <style>{`
        @media screen and (max-width: 767px) {
          .collection-table, .collection-table tbody, .collection-table tfoot { display: block; min-width: 0 !important; width: 100%; }
          .collection-table colgroup { display: none; }
          .collection-table thead { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
          .collection-table tbody tr, .collection-table tfoot tr { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 12px; padding: 12px; }
          .collection-table td { padding: 0; min-width: 0; }
          .collection-table .collection-name { grid-area: 1 / 1; }
          .collection-table .collection-account { grid-area: 2 / 1; font-size: 12px; }
          .collection-table .amount-cell { grid-area: 1 / 2; font-weight: 600; }
          .collection-table .amount-cell:not(.missing-amount)::before { content: "GH₵ "; font-size: 11px; font-weight: 400; }
          .collection-table .percent-cell { grid-area: 2 / 2; font-size: 11px; opacity: 0.7; }
          .collection-table tfoot td:first-child { grid-area: 1 / 1 / 3 / 2; align-self: center; }
        }
      `}</style>
      <header className="report-header flex items-center gap-4 border-b border-border pb-6">
        {workspace.logoUrl && <img src={workspace.logoUrl} alt="Parish logo" className="h-14 w-14 rounded-md object-contain"/>}
        <div><h1 className="text-base font-semibold tracking-tight">{workspace.organization?.name || "Parish"}</h1><p className="text-sm text-muted-foreground">Service record</p></div>
      </header>
      <div><h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{show(date)}</p></div>
      <div className="summary grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-primary/5 p-5"><p className="text-sm text-muted-foreground">Total collections</p><strong className="mt-1 block text-2xl font-semibold tracking-tight tabular-nums text-primary">GH₵ {money(total)}</strong></div>
        <div className="rounded-lg border border-border bg-secondary/50 p-5"><p className="text-sm text-muted-foreground">Total attendance</p><strong className="mt-1 block text-2xl font-semibold tracking-tight tabular-nums">{show(record.totalAttendance)}</strong></div>
      </div>
      <section><h3 className="mb-4 text-sm font-semibold">Service information</h3><dl className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">{info.map(([name,value]) => <div key={name} className="border-b border-border/60 pb-3"><dt className="text-xs font-medium text-muted-foreground">{name}</dt><dd className="mt-1 text-sm font-medium">{show(value)}</dd></div>)}</dl></section>
      <AttendanceSummary record={record}/>
      <section>
        <h3 className="mb-4 text-sm font-semibold">Financial collections</h3>
        {total > 0 && rows.some(row => Number(row.amount) > 0) && <div className="mb-4 space-y-2">
          <p className="text-xs text-muted-foreground">Contribution to total collections</p>
          <div className="collection-bar flex h-2.5 w-full overflow-hidden rounded-full bg-secondary" role="img" aria-label="Collection contribution breakdown">{rows.filter(row => Number(row.amount) > 0).map(row => <div key={row.id} style={{width: `${share(row.amount, total)}%`, backgroundColor: row.color}}/>)}</div>
          <div className="collection-legend flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{rows.filter(row => Number(row.amount) > 0).map(row => <span key={row.id}><span className="collection-dot mr-1 inline-block h-2 w-2 rounded-full" style={{backgroundColor: row.color}}/>{row.name} <strong className="text-foreground">{share(row.amount, total).toFixed(1)}%</strong></span>)}</div>
        </div>}
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="collection-table w-full min-w-[460px] text-sm">
            <colgroup>
              <col style={{width: "35%"}}/>
              <col style={{width: "32%"}}/>
              <col style={{width: "18%"}}/>
              <col style={{width: "15%"}}/>
            </colgroup>
            <thead>
              <tr className="border-b border-border bg-secondary/60 text-left">
                <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground">Collection</th>
                <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground">Income account</th>
                <th className="amount-cell px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">GHS</th>
                <th className="percent-cell px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">Contribution (%)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.id} className="border-b border-border align-top last:border-0">
                  <td className="collection-name px-4 py-3 font-medium break-words">
                    <span className="collection-dot mr-2 inline-block h-2 w-2 rounded-full" style={{backgroundColor: row.color}}/>{show(row.name)}
                  </td>
                  <td className="collection-account px-4 py-3 text-muted-foreground break-words">{show(row.account)}</td>
                  <td className={`amount-cell px-4 py-3 text-right font-medium tabular-nums whitespace-nowrap ${row.amount == null ? "missing-amount" : ""}`}>{row.amount == null ? "—" : money(row.amount)}</td>
                  <td className="percent-cell px-4 py-3 text-right tabular-nums whitespace-nowrap">{row.amount == null || total <= 0 ? "—" : `${share(row.amount, total).toFixed(1)}%`}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border bg-secondary/40 font-semibold">
                <td colSpan={2} className="px-4 py-3">Total collections</td>
                <td className="amount-cell px-4 py-3 text-right tabular-nums">{money(total)}</td>
                <td className="percent-cell px-4 py-3 text-right tabular-nums">{total > 0 ? "100.0%" : "—"}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
      {split && <section>
        <h3 className="mb-4 text-sm font-semibold">Destination wallets</h3>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="wallet-allocation-table w-full text-sm">
            <thead><tr className="border-b border-border bg-secondary/60 text-left">
              <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground">Wallet</th>
              <th className="px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">GHS</th>
              <th className="px-2 sm:px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">Share (%)</th>
            </tr></thead>
            <tbody>{record.walletAllocations.map(wallet => <tr key={wallet.walletId} className="border-b border-border">
              <td className="px-4 py-3 font-medium break-words"><span className="wallet-mark mr-2 inline-block h-2 w-2 rounded-full bg-primary/65"/>{wallet.walletName}</td>
              <td className="px-4 py-3 text-right font-medium tabular-nums whitespace-nowrap">{money(wallet.amount)}</td>
              <td className="wallet-share px-4 py-3 text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">{total > 0 ? `${share(wallet.amount, total).toFixed(1)}%` : "—"}</td>
            </tr>)}</tbody>
            <tfoot><tr className="bg-secondary/40 font-semibold">
              <td className="px-4 py-3">Total allocated</td>
              <td className="px-4 py-3 text-right tabular-nums">{money(allocatedTotal)}</td>
              <td className="px-4 py-3 text-right tabular-nums">{total > 0 ? `${share(allocatedTotal, total).toFixed(1)}%` : "—"}</td>
            </tr></tfoot>
          </table>
        </div>
      </section>}
      {!!record.additionalInformation?.length && <section><h3 className="mb-4 text-sm font-semibold">Additional information</h3><dl className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">{record.additionalInformation.map((field,i) => <div key={i} className="border-b border-border/60 pb-3"><dt className="text-xs font-medium text-muted-foreground">{field.name}</dt><dd className="mt-1 text-sm font-medium">{show(field.value)}</dd></div>)}</dl></section>}
      <p className="report-note border-t border-border pt-5 text-xs text-muted-foreground">A dash indicates information not recorded or unavailable. Percentages may vary slightly due to rounding.</p>
    </article>
    <ServiceRecordAudit record={record} workspace={workspace}/>
  </motion.div>;
}
