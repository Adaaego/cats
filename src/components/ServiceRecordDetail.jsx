import { reportSections } from "../Lib/attendanceStructure";
import { formatMoneyNumber as money, formatDisplayTimestamp as recordedDate } from "../Lib/displayFormats";
import { useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, Download } from "lucide-react";
import { exportTitle, periodDate } from "../Lib/exportNaming";
import { ServiceCorrectionAction, ServiceRecordAudit } from "./ServiceRecordCorrections";
import { AttendanceCorrectionAction } from "./AttendanceCorrection";
import { serviceWalletName } from "../Lib/serviceWallets";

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


/**
 * The attendance panel is a read-only summary of the service's saved counts.
 * Adult subgroups belong to the adult figure; other configured counts (e.g.
 * communion) are observations, not extra people. Keep the same markup and
 * scoped styles in the PDF, which clones this report into a print window.
 */
function AttendanceSummary({ record }) {
  const breakdown = record.adultBreakdown;
  const structured = !!record.attendanceSession?.attendancePlan;
  const sections = reportSections(record.attendanceSession);
  const additional = !structured && Array.isArray(record.additionalAttendance)
    ? record.additionalAttendance : [];
  const validCount = value => Number.isSafeInteger(value) && value >= 0;
  const adultTotal = record.numberAdults;
  const children = record.numberChildren;
  const total = record.totalAttendance;
  const maleColor = "#246e78";
  const femaleColor = "#8d6b9f";
  const childrenColor = "#b58b40";
  const unknownColor = "#969ca4";
  const adultGroups = breakdown ? [
    { name: "Male adults", value: breakdown.male, color: maleColor },
    { name: "Female adults", value: breakdown.female, color: femaleColor },
    // Do not hide unknown counts or invent a zero for an older record.
    ...(breakdown.unclassified > 0 ? [{ name: "Sex not recorded (adults)", value: breakdown.unclassified, color: unknownColor }] : []),
  ] : [];

  // Compare every percentage to the same saved attendance total. Subgroups
  // replace the adult segment, not add to it. An incomplete or inconsistent
  // snapshot still displays its recorded counts, but never an invented chart.
  const totalsReconcile = [adultTotal, children, total].every(validCount) &&
    adultTotal + children === total;
  const adultsReconcile = adultGroups.length > 0 &&
    adultGroups.every(group => validCount(group.value)) &&
    adultGroups.reduce((sum, group) => sum + group.value, 0) === adultTotal;
  const showComposition = totalsReconcile && total > 0 &&
    (!breakdown || adultsReconcile);
  const groups = [
    ...(breakdown ? adultGroups : [{ name: "Adults", value: adultTotal, color: maleColor }]),
    { name: "Children", value: children, color: childrenColor },
  ];
  const headcount = value => value == null || value === "" ? "—" : Number.isFinite(Number(value))
    ? Number(value).toLocaleString("en-GH") : show(value);
  // Additional fields are configured headcounts. They may overlap each other
  // or the main groups. Only valid subsets get a share, and none change total.
  const percent = value => totalsReconcile && total > 0 &&
    validCount(value) && value <= total
    ? (value / total * 100).toFixed(1) + "%" : null;
  const countWithShare = (value, showShare = true, inlineLabel = false) => <dd className="attendance-count">
    <span>{headcount(value)}</span>
    {showShare && percent(value) !== null &&
      <span className="attendance-share">{percent(value)}<span className={inlineLabel ? "attendance-share-label" : "sr-only"}> of total attendance</span></span>}
  </dd>;

  // Use the saved section/row identities for every configuration. Simple
  // counts share one grid; age and sex breakdowns keep their own visual group.
  const coreSections = sections.filter(section => section.core);
  const plainSections = sections.filter(section =>
    !section.core && !section.sex && section.rows.length === 1 &&
    section.rows[0].label === section.name);
  const detailedSections = sections.filter(section =>
    !section.core && !plainSections.includes(section));
  const simpleCounts = [...plainSections.map(section => ({
    id: section.id, name: section.name, value: section.total,
  })), ...additional];

  // Percentages always refer to total attendance, while a split bar compares
  // males and females within its own age group or additional count.
  const sexGroups = row => [
    { name: "Male", value: row.values[0], color: maleColor },
    { name: "Female", value: row.values[1], color: femaleColor },
    ...(row.values[2] > 0 ? [{ name: "Sex not recorded", value: row.values[2], color: unknownColor }] : []),
  ];
  const shareBar = value => percent(value) !== null && <div className="attendance-mini-bar" aria-hidden="true">
    <span style={{ width: percent(value), backgroundColor: maleColor }}/>
  </div>;

  /** Render one recorded count, with an optional within-group sex split. */
  const metricCard = (key, label, value, sex = [], compact = false) => {
    const splitComplete = sex.length > 0 && validCount(value) && value > 0 &&
      sex.every(item => validCount(item.value)) &&
      sex.reduce((sum, item) => sum + item.value, 0) === value;
    return <div key={key} className={`attendance-metric${compact ? " attendance-metric-compact" : ""}`}>
      <dl>
        <dt>{label}</dt>
        {countWithShare(value, true, true)}
      </dl>
      {sex.length > 0 ? <>
        {splitComplete && <div className="attendance-mini-bar" aria-hidden="true">
          {sex.map(item => <span key={item.name} style={{
            width: `${item.value / value * 100}%`, backgroundColor: item.color,
          }}/>)}
        </div>}
        <dl className="attendance-sex-grid">
          {sex.map(item => <div key={item.name}>
            <dt className="attendance-group-label">
              <span className="attendance-group-dot" aria-hidden="true" style={{backgroundColor: item.color}}/>
              <span>{item.name}</span>
            </dt>
            <dd>{headcount(item.value)}</dd>
          </div>)}
        </dl>
      </> : shareBar(value)}
    </div>;
  };

  /** Retain the aggregate sex counts from the old table without another row
   * of totals. Only combine recorded, complete splits into aggregate figures. */
  const renderGroup = section => {
    const rowGroups = section.sex ? section.rows.map(sexGroups) : [];
    const complete = rowGroups.length > 1 && rowGroups.every((items, index) =>
      validCount(section.rows[index].total) &&
      items.every(item => validCount(item.value)) &&
      items.reduce((sum, item) => sum + item.value, 0) === section.rows[index].total);
    const aggregate = complete ? ["Male", "Female", "Sex not recorded"].map(name => ({
      name,
      value: rowGroups.reduce((sum, items) =>
        sum + (items.find(item => item.name === name)?.value || 0), 0),
    })).filter(item => item.name !== "Sex not recorded" || item.value > 0) : [];
    const single = section.rows.length === 1;
    return <div key={section.id} className="attendance-detail-group">
      <div className="attendance-detail-header">
        <p className="attendance-subtitle">{section.name}</p>
        {!single && <div className="attendance-group-total">
          {!section.core && <strong>{headcount(section.total)}{percent(section.total) !== null && <small> · {percent(section.total)} of attendance</small>}</strong>}
          {aggregate.length > 0 && <span>{aggregate.map(item =>
            <span key={item.name}>{item.name}: <b>{headcount(item.value)}</b></span>)}</span>}
        </div>}
      </div>
      <div className="attendance-metric-grid">
        {section.rows.map(row => metricCard(
          row.id, single && (row.label === section.name || section.id === "children")
            ? "Total" : `${row.label}${row.child ? " (children)" : ""}`,
          row.total, section.sex ? sexGroups(row) : [],
        ))}
      </div>
    </div>;
  };

  return <section aria-labelledby="service-attendance-heading">
    <h3 id="service-attendance-heading" className="mb-4 text-sm font-semibold">Attendance breakdown</h3>
    {/* These styles are scoped to the attendance section, and travel with
        the report when its DOM is cloned into the PDF print window. */}
    <style>{`
      .attendance-panel {
        --ap-border: var(--border, #dce5e3);
        --ap-muted: var(--muted-foreground, #52615f);
        --ap-text: var(--foreground, #263b3b);
        --ap-card: var(--card, #fff);
        --ap-tint: color-mix(in srgb, var(--secondary, #e3eeeb) 58%, var(--ap-card));
        --ap-accent: var(--primary, #17585b);
        --ap-divider: color-mix(in srgb, var(--ap-border) 83%, var(--ap-muted));
        border: 1px solid var(--ap-border);
        border-radius: 12px;
        overflow: hidden;
        color: var(--ap-text);
      }
      .attendance-panel * { box-sizing: border-box; }
      .attendance-panel dl { display: block; margin: 0; padding: 0; }
      .attendance-panel dt { color: var(--ap-muted); font-size: 13px; font-weight: 500; line-height: 1.5; overflow-wrap: anywhere; }
      .attendance-panel dd { margin: 5px 0 0; font-weight: 650; font-variant-numeric: tabular-nums; line-height: 1.2; overflow-wrap: anywhere; }
      .attendance-main { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .attendance-main > div { min-width: 0; padding: 17px 22px 20px; }
      .attendance-main > div + div { border-left: 1px solid var(--ap-border); }
      .attendance-main > div > dl > dd { font-size: 30px; letter-spacing: -.04em; }
      .attendance-panel .attendance-count { display: flex; align-items: baseline; flex-wrap: wrap; column-gap: 12px; row-gap: 4px; }
      .attendance-panel .attendance-share { font-size: 13px; font-weight: 600; letter-spacing: 0; color: var(--ap-muted); }
      .attendance-panel .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
      .attendance-main .attendance-total { background: var(--ap-tint); }
      .attendance-main .attendance-total dt { color: var(--ap-text); font-weight: 600; }
      .attendance-main .attendance-total dd { color: var(--ap-accent); }
      .attendance-panel .attendance-subsection { padding: 16px 22px 19px; border-top: 1px solid var(--ap-border); }
      .attendance-panel .attendance-subtitle { margin: 0 0 10px; font-size: 13px; font-weight: 650; line-height: 1.45; }
      .attendance-subtitle span { display: block; color: var(--ap-muted); font-size: 12px; font-weight: 400; margin-top: 2px; }
      .attendance-composition { display: flex; width: 100%; height: 9px; overflow: hidden; border-radius: 999px; margin-bottom: 16px; background: var(--ap-tint); }
      .attendance-composition span { flex-shrink: 0; }
      .attendance-panel .attendance-groups {
        display: grid; grid-template-columns: repeat(var(--ap-group-cols), minmax(0, 1fr));
        gap: 0;
      }
      .attendance-groups > div { min-width: 0; padding: 2px 18px; }
      .attendance-groups > div:first-child { padding-left: 0; }
      .attendance-groups > div + div { border-left: 1px solid var(--ap-divider); }
      .attendance-groups dd { font-size: 23px; }
      .attendance-group-label { display: flex; align-items: baseline; gap: 6px; }
      .attendance-group-dot { display: inline-block; flex-shrink: 0; width: 8px; height: 8px; border-radius: 50%; }
      .attendance-panel .attendance-share-label { font-weight: 400; font-size: 11px; }
      .attendance-detail-group + .attendance-detail-group { margin-top: 17px; }
      .attendance-detail-header {
        display: flex; align-items: baseline; justify-content: space-between;
        gap: 8px 18px; flex-wrap: wrap; margin-bottom: 10px;
      }
      .attendance-detail-header .attendance-subtitle { margin: 0; }
      .attendance-group-total { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 14px; font-size: 12px; color: var(--ap-muted); }
      .attendance-group-total > strong { color: var(--ap-accent); font-size: 16px; font-variant-numeric: tabular-nums; }
      .attendance-group-total small { font-size: 11px; font-weight: 500; }
      .attendance-group-total > span { display: flex; gap: 6px 15px; flex-wrap: wrap; }
      .attendance-group-total b { color: var(--ap-text); font-variant-numeric: tabular-nums; }
      .attendance-metric-grid {
        display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 215px), 1fr));
        gap: 12px;
      }
      .attendance-metric {
        min-width: 0; padding: 15px 17px; border: 1px solid var(--ap-border);
        background: color-mix(in srgb, var(--ap-tint) 28%, var(--ap-card));
        border-radius: 9px;
      }
      .attendance-metric > dl > dd { font-size: 27px; letter-spacing: -.035em; }
      .attendance-mini-bar {
        display: flex; height: 6px; width: 100%; border-radius: 99px;
        background: var(--ap-tint); overflow: hidden; margin-top: 13px;
      }
      .attendance-mini-bar > span { display: block; flex-shrink: 0; height: 100%; }
      .attendance-panel .attendance-sex-grid {
        display: flex; flex-wrap: wrap; gap: 10px 0; margin-top: 13px;
      }
      .attendance-sex-grid > div {
        flex: 1 1 74px; min-width: 0; padding: 0 11px;
      }
      .attendance-sex-grid > div:first-child { padding-left: 0; }
      .attendance-sex-grid > div + div { border-left: 1px solid var(--ap-divider); }
      .attendance-sex-grid > div:last-child { padding-right: 0; }
      .attendance-sex-grid dt { font-size: 12px; }
      .attendance-sex-grid dd { font-size: 19px; }
      .attendance-extra-counts {
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
      }
      .attendance-panel .attendance-metric-compact > dl {
        display: flex; justify-content: space-between; align-items: baseline;
        flex-wrap: wrap; gap: 6px 14px;
      }
      .attendance-metric-compact > dl > dd { margin-top: 0; }
      .attendance-extra-counts + .attendance-detail-group { margin-top: 17px; }
      @media screen {
        .attendance-panel { container-type: inline-size; }
        @container (max-width: 580px) {
          .attendance-main > div { padding: 14px 12px; }
          .attendance-main > div > dl > dd { font-size: 25px; }
          .attendance-panel .attendance-subsection { padding: 14px 12px; }
          .attendance-panel .attendance-groups { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .attendance-groups > div { padding: 10px 12px; }
          .attendance-groups > div:nth-child(odd) { padding-left: 0; border-left: 0; }
          .attendance-groups > div:nth-child(n+3) { border-top: 1px solid var(--ap-border); }
          .attendance-groups > div:nth-child(even) { padding-right: 0; }
          .attendance-groups dd { font-size: 21px; }
          .attendance-metric { padding: 12px 14px; }
        }
        @container (max-width: 420px) {
          .attendance-main { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .attendance-main .attendance-total {
            grid-column: 1 / -1; border-left: 0; border-top: 1px solid var(--ap-border);
          }
        }
      }
      @media print {
        .attendance-panel { overflow: visible; break-inside: auto; }
        .attendance-main, .attendance-adults-breakdown { break-inside: avoid; page-break-inside: avoid; }
        .attendance-main > div { padding: 9px 12px; }
        .attendance-main > div > dl > dd { font-size: 23px; }
        .attendance-panel .attendance-subsection { padding: 9px 12px; }
        .attendance-panel .attendance-share { font-size: 10px; }
        .attendance-panel .attendance-subtitle { margin-bottom: 7px; break-after: avoid; font-size: 11px; }
        .attendance-subtitle span, .attendance-panel dt { font-size: 10px; }
        .attendance-composition { height: 6px; margin-bottom: 9px; }
        .attendance-detail-header { break-after: avoid; margin-bottom: 6px; }
        .attendance-detail-group + .attendance-detail-group,
        .attendance-extra-counts + .attendance-detail-group { margin-top: 10px; }
        .attendance-metric-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr)); gap: 6px; }
        .attendance-metric { padding: 8px 10px; break-inside: avoid; page-break-inside: avoid; }
        .attendance-metric > dl > dd { font-size: 21px; }
        .attendance-mini-bar { height: 5px; margin-top: 7px; }
        .attendance-panel .attendance-sex-grid { margin-top: 8px; gap: 6px 0; }
        .attendance-sex-grid > div { padding: 0 6px; flex-basis: 42px; }
        .attendance-sex-grid dt { font-size: 10px; }
        .attendance-sex-grid dd, .attendance-groups dd { font-size: 16px; }
        .attendance-group-total { font-size: 10px; }
        .attendance-group-total > strong { font-size: 13px; }
      }
    `}</style>
    <div className="attendance-panel">
      <div className="attendance-main">
        <div className="attendance-adults"><dl><dt>Adults</dt>{countWithShare(adultTotal, true, true)}</dl></div>
        <div className="attendance-children"><dl><dt>{structured ? `Children (below ${record.attendanceSession.attendancePlan.childAge})` : "Children"}</dt>{countWithShare(children, true, true)}</dl></div>
        <div className="attendance-total"><dl><dt>Total attendance</dt>{countWithShare(total, false)}</dl></div>
      </div>
      {(showComposition || adultGroups.length > 0) && <div className="attendance-subsection attendance-adults-breakdown">
        <p className="attendance-subtitle">Attendance composition<span>Share of total attendance{breakdown && !adultsReconcile ? " · Adult breakdown incomplete" : ""}.</span></p>
        {showComposition && <div className="attendance-composition" aria-hidden="true">
          {groups.map(group => <span key={group.name} style={{ width: `${group.value / total * 100}%`, backgroundColor: group.color }}/>)}
        </div>}
        <dl
          className="attendance-groups"
          style={{ "--ap-group-cols": groups.length }}
          aria-label="Attendance composition"
        >
          {groups.map(group => <div key={group.name}>
            <dt className="attendance-group-label">
              <span className="attendance-group-dot" aria-hidden="true" style={{backgroundColor: group.color}}/>
              <span>{group.name}</span>
            </dt>
            {countWithShare(group.value, !breakdown || adultsReconcile || group.name === "Children")}
          </div>)}
        </dl>
      </div>}
      {coreSections.length > 0 && <div className="attendance-subsection">
        {coreSections.map(renderGroup)}
      </div>}
      {(simpleCounts.length > 0 || detailedSections.length > 0) && <div className="attendance-subsection">
        <p className="attendance-subtitle">Additional counts<span>Not added to total attendance.</span></p>
        {simpleCounts.length > 0 && <div className="attendance-metric-grid attendance-extra-counts">
          {simpleCounts.map((row, index) =>
            metricCard(row.id ?? index, show(row.name), row.value, [], true))}
        </div>}
        {detailedSections.map(renderGroup)}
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
        <AttendanceCorrectionAction key={record.id} record={record} workspace={workspace}/>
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
