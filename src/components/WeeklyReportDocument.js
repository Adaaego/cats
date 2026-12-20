import { createElement as h } from "react";
import { periodDate } from "../Lib/exportNaming";
import { formatCents, percentOf } from "../Lib/weeklyCollections";

// Match the collection chart in ServiceRecordDetail. These are chart swatches
// only. The surrounding interface uses the application's own theme tokens.
const COLLECTION_COLORS = [
  "#236c68", "#82b5aa", "#d2ae68", "#527c9e",
  "#b4a2c8", "#c48b78", "#829b65", "#8b94a7",
];

const money = value => value == null ? "—" : `GH₵ ${formatCents(value)}`;
const amount = value => value == null ? "—" : formatCents(value);
const percentage = value => value == null || !Number.isFinite(value)
  ? "—"
  : `${value.toLocaleString("en-GH", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const signed = value => value == null ? "—" : `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatCents(Math.abs(value))}`;
export const periodLabel = week => `${periodDate(week.start)} – ${periodDate(week.end)}`;

// The browser print window does not load Tailwind. Use the same paper colours
// and table styling as ServiceRecordDetail, with semantic class names that
// also identify the rendered report nodes. No screen styles are overridden.
export const REPORT_CSS = `
.weekly-sheet { box-sizing:border-box; color:#263b3b; background:white; font:12px/1.45 Arial,sans-serif; max-width:850px; margin:auto; overflow-wrap:anywhere; }
.weekly-sheet * { box-sizing:border-box; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
.weekly-sheet h1,.weekly-sheet h2,.weekly-sheet h3,.weekly-sheet h4,.weekly-sheet p,.weekly-sheet dl,.weekly-sheet dd { margin:0; }
.weekly-sheet .report-header { display:flex; align-items:center; gap:12px; border-bottom:1px solid #dce5e3; padding-bottom:12px; margin-bottom:18px; }
.weekly-sheet .report-header img { width:56px; height:56px; object-fit:contain; flex-shrink:0; }
.weekly-sheet .parish { font-size:16px; font-weight:bold; color:#17585b; }
.weekly-sheet .report-label,.weekly-sheet .report-period { color:#52615f; font-size:11px; }
.weekly-sheet .report-title { font-size:22px; color:#17585b; margin-bottom:3px; }
.weekly-sheet .summary-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin-top:14px; }
.weekly-sheet .group-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(145px,1fr)); gap:10px; }
.weekly-sheet .summary-card { border:1px solid #dce5e3; border-radius:6px; padding:12px; }
.weekly-sheet .summary-card dt { color:#52615f; font-size:11px; }
.weekly-sheet .summary-card dd { font-size:16px; font-weight:bold; font-variant-numeric:tabular-nums; margin:5px 0 2px; }
.weekly-sheet .summary-card p { color:#52615f; font-size:10px; }
.weekly-sheet .summary-card-primary { background:#edf5f3; }
.weekly-sheet .summary-card-primary dd { font-size:20px; color:#17585b; }
.weekly-sheet .report-section { margin-top:20px; }
.weekly-sheet .section-title { font-size:14px; font-weight:bold; color:#17585b; margin-bottom:10px; break-after:avoid; }
.weekly-sheet .sub-title,.weekly-sheet .analysis-heading { font-size:12px; font-weight:bold; margin-bottom:6px; break-after:avoid; }
.weekly-sheet .sub-meta,.weekly-sheet .report-note { color:#52615f; font-size:11px; margin:5px 0; }
.weekly-sheet .warning { border:1px solid #e1daca; padding:8px 10px; color:#72551f; background:#faf8f3; margin:10px 0; }
.weekly-sheet .collection-breakdown { margin-bottom:12px; break-inside:avoid; }
.weekly-sheet .collection-bar { display:flex; height:12px; border-radius:999px; overflow:hidden; margin:7px 0 10px; }
.weekly-sheet .collection-legend { display:flex; flex-wrap:wrap; gap:6px 14px; }
.weekly-sheet .collection-legend-item { display:inline-flex; align-items:center; gap:5px; font-size:10px; }
.weekly-sheet .collection-dot { display:inline-block; width:8px; height:8px; border-radius:50%; flex-shrink:0; }
.weekly-sheet .collection-name { display:flex; align-items:center; gap:7px; }
.weekly-sheet .row-meta { display:block; color:#52615f; font-size:10px; margin-top:2px; }
.weekly-sheet .comparison-grid { margin:9px 0 12px; }
.weekly-sheet .comparison-section { margin-top:18px; }
.weekly-sheet .service-table-heading th { background:white; color:#263b3b; padding:12px 9px 7px; }
.weekly-sheet .service-heading-content { display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between; gap:3px 12px; }
.weekly-sheet .service-heading-title { color:#17585b; font-size:12px; font-weight:bold; }
.weekly-sheet .service-table-heading .service-date { color:#52615f; font-size:10px; font-weight:normal; }
.weekly-sheet tbody.service-table-block + tbody.service-table-block .service-table-heading th { padding-top:18px; border-top:1px solid #dce5e3; }
.weekly-sheet .service-collection-cell { padding-left:22px; }
.weekly-sheet .service-subtotal { background:#f7faf9; font-weight:bold; }
.weekly-sheet .label-review { margin-top:6px; }
.weekly-sheet .table-wrap { width:100%; border:1px solid #dce5e3; border-radius:6px; }
.weekly-sheet table { width:100%; border-collapse:collapse; table-layout:fixed; font-size:11px; }
.weekly-sheet th,.weekly-sheet td { text-align:left; vertical-align:top; padding:8px 9px; border-bottom:1px solid #dce5e3; }
.weekly-sheet th { font-size:10px; color:#52615f; font-weight:bold; }
.weekly-sheet thead,.weekly-sheet tfoot { background:#edf5f3; }
.weekly-sheet .financial-number { text-align:right; white-space:nowrap; font-variant-numeric:tabular-nums; }
.weekly-sheet .row-name { font-weight:600; }
.weekly-sheet .account-label { color:#52615f; }
.weekly-sheet tfoot { font-weight:bold; display:table-row-group; }
.weekly-sheet tfoot td,.weekly-sheet tfoot th { border-bottom:none; }
.weekly-sheet .group-total,.weekly-sheet .weekly-grand-total { display:flex; align-items:center; justify-content:space-between; gap:8px; border:1px solid #dce5e3; border-radius:6px; padding:8px 10px; margin-top:10px; font-weight:bold; }
.weekly-sheet .weekly-grand-total { background:#edf5f3; color:#17585b; margin-top:14px; padding:10px 12px; font-size:13px; }
.weekly-sheet .report-footer { border-top:1px solid #dce5e3; padding-top:10px; margin-top:18px; color:#52615f; font-size:10px; }
.weekly-sheet .report-footer p + p { margin-top:4px; }
.weekly-sheet thead { display:table-header-group; }
.weekly-sheet tr,.weekly-sheet .summary-card,.weekly-sheet .group-total { break-inside:avoid; }
.weekly-sheet h2,.weekly-sheet h3,.weekly-sheet h4,.weekly-sheet .sub-meta { break-after:avoid; }
@media screen { .weekly-sheet { padding:24px; } }
@media print {
  .weekly-sheet { padding:0; max-width:none; }
  /* Each service category now has one compact table. Keep its heading and
     subtotal with it. A very large table may still split between complete
     rows; repeated column headers then make the continuation readable. */
  .weekly-sheet .table-wrap {
    display:block; overflow:visible !important; border-radius:0;
    break-inside:avoid-page; page-break-inside:avoid;
  }
  .weekly-sheet table { min-width:0 !important; break-inside:avoid-page; page-break-inside:avoid; }
  .weekly-sheet .service-section,
  .weekly-sheet tbody.service-table-block,
  .weekly-sheet .summary-grid,
  .weekly-sheet .group-grid,
  .weekly-sheet .weekly-grand-total {
    break-inside:avoid-page; page-break-inside:avoid;
  }
  /* The chart and comparison have independent blocks, preventing a large
     analysis section from wasting the remaining space on the preceding page. */
  .weekly-sheet .analysis-collections,
  .weekly-sheet .comparison-section {
    break-inside:auto; page-break-inside:auto;
  }
  .weekly-sheet .section-title,.weekly-sheet .sub-title,.weekly-sheet .sub-meta,
  .weekly-sheet .analysis-heading,.weekly-sheet .service-table-heading {
    break-after:avoid-page; page-break-after:avoid;
  }
  .weekly-sheet .weekly-grand-total { break-before:avoid-page; page-break-before:avoid; margin-top:9px; padding:8px 10px; }
  .weekly-sheet .report-section { margin-top:12px; }
  .weekly-sheet .section-title { margin-bottom:7px; }
  .weekly-sheet .comparison-section { margin-top:12px; }
  .weekly-sheet .report-header { padding-bottom:9px; margin-bottom:10px; }
  .weekly-sheet .summary-grid { margin-top:8px; }
  .weekly-sheet .summary-card { padding:8px 10px; }
  .weekly-sheet th,.weekly-sheet td { padding:5px 7px; }
  /* Leave a little space between services, rather than separating them into
     individual tables that can push an entire category to the next page. */
  .weekly-sheet .service-table-heading th { padding:8px 7px 6px; }
  .weekly-sheet tbody.service-table-block + tbody.service-table-block .service-table-heading th { padding-top:13px; }
  .weekly-sheet .service-collection-cell { padding-left:20px; }

}
`;

// React creates the text nodes, including historical collection names.
// The small helpers add Tailwind classes matching ServiceRecordDetail and
// semantic classes for printing the same DOM without Tailwind.
const el = (tag, className, ...children) => h(tag, { className }, ...children);
const note = text => el("p", "report-note mt-3 text-xs text-muted-foreground", text);
const section = (heading, ...children) => el("section", "report-section space-y-3",
  el("h3", "section-title mb-4 text-sm font-semibold", heading), ...children);

function summaryCard(label, value, detail, { primary = false, large = false, key } = {}) {
  return h("div", {
    key,
    className: `summary-card min-w-0 rounded-lg border border-border p-3 sm:p-4 ${primary ? "summary-card-primary bg-primary/5" : "bg-card"}`,
  },
    el("dt", "text-xs font-medium text-muted-foreground", label),
    el("dd", `mt-1 break-words font-semibold tracking-tight tabular-nums ${large ? "text-xl sm:text-2xl" : "text-base sm:text-xl"} ${primary ? "text-primary" : ""}`, value),
    detail && el("p", "mt-1 text-xs text-muted-foreground", detail));
}

const tableClass = "w-full text-sm";
const headerRow = "border-b border-border bg-secondary/60 text-left";
const bodyRow = "border-b border-border last:border-0";
const footerRow = "border-t border-border bg-secondary/40 font-semibold";
const th = "px-3 py-2.5 text-left text-xs font-medium text-muted-foreground sm:px-4";
const cell = "px-3 py-3 sm:px-4";
const number = "financial-number whitespace-nowrap px-3 py-3 text-right tabular-nums sm:px-4";
const numberHead = "financial-number whitespace-nowrap px-3 py-2.5 text-right text-xs font-medium text-muted-foreground sm:px-4";
const tableWrap = "table-wrap overflow-x-auto rounded-lg border border-border";

function dot(color) {
  return h("span", {
    "aria-hidden": "true",
    className: "collection-dot h-2 w-2 shrink-0 rounded-full",
    style: { backgroundColor: color },
  });
}

function collectionColumns() {
  return h("colgroup", null,
    h("col", { style: { width: "38%" } }), h("col", { style: { width: "27%" } }),
    h("col", { style: { width: "19%" } }), h("col", { style: { width: "16%" } }));
}

function collectionHeader() {
  return h("thead", null, h("tr", { className: headerRow },
    h("th", { scope: "col", className: th }, "Collection"),
    h("th", { scope: "col", className: th }, "Income account"),
    h("th", { scope: "col", className: numberHead }, "GHS"),
    h("th", { scope: "col", className: numberHead }, "Share (%)")));
}

function collectionBodyRows(rows, difference, weeklyTotal, grouped = false) {
  // Indent the collection under its service heading without shifting the
  // account, amount or percentage columns shared by the category.
  const nameCell = grouped
    ? "service-collection-cell py-3 pr-3 pl-6 sm:pr-4 sm:pl-8"
    : cell;
  return [
    ...rows.map(row => h("tr", { key: row.key, className: bodyRow },
      el("td", nameCell + " font-medium", el("span", "row-name", row.displayName || row.name)),
      el("td", cell + " account-label text-muted-foreground", row.account || "—"),
      el("td", number, amount(row.cents)),
      el("td", number + " font-medium", percentage(percentOf(row.cents, weeklyTotal))))),
    ...(difference !== 0 ? [h("tr", { key: "unallocated-difference", className: bodyRow },
      h("td", { colSpan: 2, className: nameCell }, "Unallocated difference"),
      el("td", number, amount(difference)),
      el("td", number, percentage(percentOf(difference, weeklyTotal))))] : []),
  ];
}

function collectionSubtotal(label, total, weeklyTotal, className = footerRow) {
  return h("tr", { className },
    h("th", { colSpan: 2, scope: "row", className: cell + " text-left" }, label),
    el("td", number, amount(total)),
    el("td", number, percentage(total == null ? null : percentOf(total, weeklyTotal))));
}

function CollectionTable({ rows, total, difference, weeklyTotal, subtotal = "Subtotal" }) {
  return el("div", tableWrap,
    h("table", { className: tableClass + " min-w-[440px]" },
      collectionColumns(), collectionHeader(),
      h("tbody", null, ...collectionBodyRows(rows, difference, weeklyTotal)),
      h("tfoot", null, collectionSubtotal(subtotal, total, weeklyTotal))));
}

/**
 * One table per midweek/event group, with the actual service identity on each
 * row-group heading. This eliminates repeated table headers and duplicate
 * subtotals for one-collection services. A service with multiple amounts still
 * gets its own subtotal, and the final footer reconciles the whole category.
 */
function GroupedServiceTable({ group, weeklyTotal }) {
  return el("div", tableWrap,
    h("table", { className: tableClass + " min-w-[440px]" },
      collectionColumns(), collectionHeader(),
      ...group.services.map((service, index) => h("tbody", {
        key: service.id || service.date + service.number + index,
        className: "service-table-block",
      },
        h("tr", { className: "service-table-heading border-b border-border" },
          h("th", { colSpan: 4, scope: "rowgroup", className: `px-3 pb-2 text-left sm:px-4 ${index > 0 ? "border-t border-border pt-5" : "pt-3"}` },
            el("div", "service-heading-content flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1",
              el("span", "service-heading-title text-sm font-semibold text-primary", service.title),
              el("span", "service-date text-xs font-normal text-muted-foreground",
                [periodDate(service.date), service.event].filter(Boolean).join(" · "))))),
        ...collectionBodyRows(service.rows, service.difference, weeklyTotal, true),
        group.services.length > 1 &&
          (service.rows.length !== 1 || service.difference !== 0) &&
          collectionSubtotal("Service subtotal", service.total, weeklyTotal,
            "service-subtotal border-b border-border bg-secondary/20 font-semibold"))),
      h("tfoot", null, collectionSubtotal(group.label + " total", group.total, weeklyTotal))));
}

function GroupReport({ group, weeklyTotal, lastGroup }) {
  const split = group.id === "midweek" || group.id === "special";
  return el("section", "report-section service-section space-y-3",
    el("h3", "section-title mb-4 text-sm font-semibold", group.label),
    ...(split
      ? [h(GroupedServiceTable, { key: "grouped", group, weeklyTotal })]
      : [
          el("p", "sub-meta text-xs text-muted-foreground", group.services.map(service =>
            group.services.length === 1 ? periodDate(service.date) :
              [periodDate(service.date), service.title, money(service.total)].join(" · ")).join(" / ")),
          h(CollectionTable, { key: "combined", rows: group.rows, total: group.total, difference: group.difference, weeklyTotal }),
        ]),
    // Keep the grand total with the final collection table so it cannot be
    // left at the top of the analysis page on its own.
    lastGroup && el("div", "weekly-grand-total flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-primary/5 px-4 py-3 text-sm font-semibold",
      h("span", null, "Total for the week"), el("strong", "tabular-nums text-primary", money(weeklyTotal))));
}

/**
 * Historical field and event names are immutable snapshots. The main table
 * identifies the collection by the actual service date, and the review note
 * retains the conflicting source label without implying it was corrected.
 * No record, account association or posted ledger amount changes here.
 */
function CollectionLabelReview({ groups }) {
  const conflicts = groups.flatMap(group => group.services.flatMap(service => [
    ...service.rows.filter(row => row.recordedName).map(row => ({
      key: row.key,
      text: `${periodDate(service.date)} · ${service.title}: ${money(row.cents)} was recorded using the field “${row.recordedName}”.`,
    })),
    ...(service.recordedEvent && !service.rows.some(row => row.recordedName === service.recordedEvent)
      ? [{ key: service.id + "-event", text: `${periodDate(service.date)} · ${service.title}: the saved event name was “${service.recordedEvent}”.` }]
      : []),
  ]));
  if (!conflicts.length) return null;
  return el("div", "label-review space-y-1",
    el("p", "font-semibold", "Historical collection label review"),
    ...conflicts.map(conflict => h("p", { key: conflict.key }, conflict.text)),
    h("p", null, "The report uses the service date for display. Original collection labels, linked income accounts and amounts are unchanged."));
}

/**
 * Match the service detail stacked contribution chart. Show a complete
 * distribution only when the amounts reconcile to the saved weekly total.
 * Other collections remain in the denominator and have their own segment.
 */
function CollectionBreakdown({ report, ranked }) {
  const sum = report.rankedCollections.reduce((value, row) => value + row.cents, 0);
  if (report.total <= 0 || report.invalidAmounts || report.mismatchedRecords || sum !== report.total) return null;
  const topTotal = ranked.reduce((value, row) => value + row.cents, 0);
  const segments = ranked.map(row => ({ name: row.name, cents: row.cents }));
  if (report.total > topTotal) segments.push({ name: "Other collections", cents: report.total - topTotal });
  return el("div", "collection-breakdown mb-5 space-y-3",
    el("p", "text-xs font-medium text-muted-foreground", "Contribution to total collections"),
    h("div", {
      role: "img",
      "aria-label": segments.map(row => `${row.name}: ${percentage(percentOf(row.cents, report.total))}`).join(", "),
      className: "collection-bar flex h-3 overflow-hidden rounded-full bg-secondary",
      style: { display: "flex", height: "12px", borderRadius: "999px", overflow: "hidden" },
    }, ...segments.map((row, index) => h("div", {
      key: index,
      title: `${row.name}: ${percentage(percentOf(row.cents, report.total))}`,
      style: { width: `${percentOf(row.cents, report.total)}%`, backgroundColor: COLLECTION_COLORS[index], flexShrink: 0 },
    }))),
    el("div", "collection-legend flex flex-wrap gap-x-5 gap-y-2",
      ...segments.map((row, index) => h("div", {
        key: index,
        className: "collection-legend-item flex items-center gap-1.5 text-xs",
      }, dot(COLLECTION_COLORS[index]),
      el("span", "text-muted-foreground", row.name),
      el("span", "font-semibold tabular-nums", percentage(percentOf(row.cents, report.total)))))));
}

function WeeklyAnalysis({ report, includeComparison }) {
  const ranked = report.rankedCollections.slice(0, 5);
  const change = report.comparison;
  return section("Weekly collection analysis",
    el("div", "analysis-collections space-y-3",
      ranked.length > 0 && el("p", "report-note text-sm text-muted-foreground",
        `${ranked[0].name} was the largest recorded collection, contributing ${money(ranked[0].cents)}${percentOf(ranked[0].cents, report.total) == null ? "" : " (" + percentage(percentOf(ranked[0].cents, report.total)) + " of the weekly total)"}.`),
    ranked.length > 0
      ? h(CollectionBreakdown, { report, ranked })
      : note("No positive recorded collection amounts to rank."),
    ranked.length > 0 && el("div", "space-y-2",
      el("h4", "analysis-heading text-xs font-medium text-muted-foreground", "Largest collections"),
      el("div", tableWrap,
        h("table", { className: tableClass },
          h("colgroup", null, h("col", { style: { width: "51%" } }), h("col", { style: { width: "31%" } }), h("col", { style: { width: "18%" } })),
          h("thead", null, h("tr", { className: headerRow },
            h("th", { scope: "col", className: th }, "Collection"),
            h("th", { scope: "col", className: numberHead }, "GHS"),
            h("th", { scope: "col", className: numberHead }, "Share (%)"))),
          h("tbody", null, ...ranked.map((row, index) => h("tr", { key: index + row.key, className: bodyRow },
            el("td", cell + " font-medium",
              el("div", "collection-name flex items-center gap-2.5", dot(COLLECTION_COLORS[index]), h("span", null, row.name)),
              el("span", "row-meta mt-1 block text-xs font-normal text-muted-foreground",
                [row.group, row.date ? periodDate(row.date) : ""].filter(Boolean).join(" · "))),
            el("td", number, amount(row.cents)),
            el("td", number + " font-medium", percentage(percentOf(row.cents, report.total)))))))),
      report.rankedCollections.length > ranked.length &&
        note(`Showing the ${ranked.length} largest collections.`))),
    includeComparison && el("div", "comparison-section space-y-3 pt-2",
      el("h4", "analysis-heading text-sm font-semibold", "Previous week comparison"),
      ...(change ? [
        el("p", "sub-meta text-xs text-muted-foreground",
          periodLabel(change.week) + (report.partial ? " · Same weekdays" : "")),
        el("dl", "summary-grid comparison-grid grid grid-cols-2 gap-3",
          summaryCard("Previous collections", money(change.total), null),
          summaryCard("Change in collections", signed(change.difference) + " GHS",
            change.difference === 0 ? "No change" :
              (change.difference > 0 ? "Increase" : "Decrease") +
              (change.percent == null ? "" : " of " + percentage(Math.abs(change.percent))))),
        el("div", tableWrap,
          h("table", { className: tableClass + " min-w-[420px]" },
            h("colgroup", null,
              h("col", { style: { width: "37%" } }),
              ...[1, 2, 3].map(i => h("col", { key: i, style: { width: "21%" } }))),
            h("thead", null, h("tr", { className: headerRow },
              ...["Service type", "Previous", "Current", "Change"].map((label, index) =>
                h("th", { key: label, scope: "col", className: index ? numberHead : th }, label)))),
            h("tbody", null, ...change.groups.map(group => h("tr", { key: group.id, className: bodyRow },
              el("td", cell + " font-medium", group.label),
              el("td", number, amount(group.previous)), el("td", number, amount(group.current)),
              el("td", number, signed(group.difference))))))),
        note("Amounts in GHS. A dash means no comparable service record, not zero collections."),
      ] : [note("No comparable figures are available for the previous week.")])));

}

function AttendanceSummary({ report }) {
  const a = report.attendance;
  return section("Attendance breakdown",
    el("dl", "group-grid grid grid-cols-2 gap-3 sm:grid-cols-3",
      summaryCard("Adults", a.adultsKnown ? a.adults.toLocaleString("en-GH") : "—", `${a.adultsKnown}/${report.serviceCount} services`),
      summaryCard("Children", a.childrenKnown ? a.children.toLocaleString("en-GH") : "—", `${a.childrenKnown}/${report.serviceCount} services`),
      summaryCard("Total", a.known ? a.total.toLocaleString("en-GH") : "—", `${a.known}/${report.serviceCount} services`)),
    note("Attendance is summed across recorded services, not unique people. Missing counts are excluded." +
      (a.provisional ? ` Includes ${a.provisional} provisional record(s).` : "")));
}

/**
 * Weekly report document. The screen uses the same Tailwind theme classes
 * as ServiceRecordDetail. The PDF clones this document, not the date picker
 * or dashboard, using the standalone report stylesheet above.
 */
export default function WeeklyReportDocument({ report, workspace, today, includeComparison, includeAttendance }) {
  const activeGroups = report.groups.filter(group => group.services.length);
  return h("article", {
    className: "weekly-sheet min-w-0 space-y-7 rounded-xl border border-border bg-card p-4 text-foreground shadow-[0_1px_1px_rgba(16,24,40,0.04),0_12px_32px_-12px_rgba(16,24,40,0.12)] sm:space-y-8 sm:p-10",
  },
    el("header", "report-header flex items-center gap-4 border-b border-border pb-6",
      workspace.logoUrl && h("img", { src: workspace.logoUrl, alt: "Parish logo", className: "h-12 w-12 shrink-0 rounded-md object-contain sm:h-14 sm:w-14" }),
      el("div", "min-w-0",
        el("h1", "parish break-words text-base font-semibold tracking-tight", workspace.organization?.name || "Parish"),
        el("p", "report-label text-sm text-muted-foreground", "Service records"))),
    el("div", "",
      el("h2", "report-title text-2xl font-semibold tracking-tight sm:text-3xl", "Weekly Collections Report"),
      el("p", "report-period mt-1 text-sm text-muted-foreground", periodLabel(report.week)),
      report.partial && note(`Week in progress · Records through ${periodDate(report.through)}.`)),
    el("dl", "summary-grid grid grid-cols-2 gap-3 sm:gap-4",
      summaryCard("Total collections", money(report.total), null, { primary: true, large: true }),
      summaryCard("Number of services", report.serviceCount, null, { large: true })),
    report.invalidAmounts > 0 && el("p", "warning rounded-md border border-border p-3 text-sm text-destructive",
      "Some amounts are missing or invalid. Correct the affected records before exporting."),
    report.invalidDates > 0 && el("p", "warning rounded-md border border-border p-3 text-xs text-muted-foreground",
      `${report.invalidDates} register record(s) with a missing or invalid date could not be assigned to a week.`),
    section("Collections by service",
      el("dl", "group-grid grid grid-cols-2 gap-3 sm:grid-cols-3",
        ...activeGroups.map(group => summaryCard(group.label, money(group.total),
          `${percentage(percentOf(group.total, report.total))} of total · ${group.services.length} service${group.services.length === 1 ? "" : "s"}`,
          { key: group.id })))),
    // Present the actual collection register first; the analysis follows the
    // reconciled total instead of interrupting the financial breakdown.
    ...activeGroups.map((group, index) => h(GroupReport, {
      key: group.id, group, weeklyTotal: report.total, lastGroup: index === activeGroups.length - 1,
    })),
    h(WeeklyAnalysis, { report, includeComparison }),
    includeAttendance && h(AttendanceSummary, { report }),
    el("footer", "report-footer space-y-1 border-t border-border pt-5 text-xs text-muted-foreground",
      report.mismatchedRecords > 0 && h("p", null,
        `${report.mismatchedRecords} record(s) have a difference between their saved total and named collections. Differences are displayed separately; saved totals are retained.`),
      h(CollectionLabelReview, { groups: activeGroups }),
      h("p", null, "This report shows service collections, not bank deposits or other income. Share (%) is each amount's percentage of the entire week's collections. Percentages may vary slightly due to rounding."),
      h("p", null, `Generated on ${periodDate(today)}`)));
}
