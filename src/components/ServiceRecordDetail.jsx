import { useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, Download } from "lucide-react";
import { exportTitle, periodDate } from "../Lib/exportNaming";

const COLLECTION_COLORS = [
  "#236c68",
  "#82b5aa",
  "#d2ae68",
  "#527c9e",
  "#b4a2c8",
  "#c48b78",
  "#829b65",
  "#8b94a7",
];

const money = (value) =>
  Number(value).toLocaleString("en-GH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const show = (value) =>
  value == null || value === "" ? "—" : value;

/**
 * Use recorded snapshots rather than the current collection configuration.
 * Renamed or archived fields must retain their historical labels and account
 * classifications. Older records may only contain scalar collection values,
 * so account mappings must not be inferred for those records.
 */
function collectionRows(record) {
  if (Array.isArray(record.collections)) {
    return record.collections.map((collection) => ({
      id: collection.fieldId,
      name: collection.collectionName,
      account: collection.accountName,
      amount: collection.amount,
    }));
  }

  return [
    ["offering", "Offering"],
    ["childrenOffering", "Children's Offering"],
    ["contributions", "Contributions"],
    ["tithe", "Tithe"],
  ]
    .filter(([key]) => record[key] != null)
    .map(([key, name]) => ({
      id: key,
      name,
      amount: record[key],
    }));
}

/**
 * Calculate each collection's contribution against the recorded service total.
 * Missing amounts remain unavailable rather than being treated as zero.
 * A zero-value service has no meaningful percentage distribution.
 *
 * Percentages are calculated for presentation only and are never persisted
 * or used to modify financial records.
 */
function collectionPercentage(amount, total) {
  if (amount == null || amount === "") return null;

  const value = Number(amount);
  const denominator = Number(total);

  if (
    !Number.isFinite(value) ||
    !Number.isFinite(denominator) ||
    denominator <= 0
  ) {
    return null;
  }

  return (value / denominator) * 100;
}

function formatPercentage(value) {
  if (value == null || !Number.isFinite(value)) return "—";

  return `${value.toLocaleString("en-GH", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  })}%`;
}

function recordedDate(value) {
  const date = value?.toDate
    ? value.toDate()
    : value
      ? new Date(value)
      : null;

  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleString("en-GB")
    : "—";
}

/**
 * Present the relative contribution of each collection using a stacked bar.
 * Inline colours are intentional because the PDF export clones the rendered
 * report into a separate document without the application's Tailwind styles.
 *
 * Historical records with inconsistent totals or invalid amounts retain their
 * recorded figures, but the chart is omitted to avoid misleading proportions.
 */
function CollectionBreakdown({ rows, total }) {
  const recordedTotal = Number(total);

  const validAmounts = rows.every(
    (row) =>
      row.amount != null &&
      row.amount !== "" &&
      Number.isFinite(Number(row.amount)) &&
      Number(row.amount) >= 0
  );

  const collectionTotal = rows.reduce(
    (sum, row) => sum + Number(row.amount || 0),
    0
  );

  // Allow insignificant floating-point differences in currency calculations.
  const totalsMatch =
    Math.abs(collectionTotal - recordedTotal) < 0.005;

  if (
    !Number.isFinite(recordedTotal) ||
    recordedTotal <= 0 ||
    !validAmounts ||
    !totalsMatch
  ) {
    return null;
  }

  const segments = rows.filter((row) => row.percentage > 0);

  if (!segments.length) return null;

  return (
    <div className="collection-breakdown mb-5 space-y-3">
      <p className="text-xs font-medium text-muted-foreground">
        Contribution to total collections
      </p>

      <div
        role="img"
        aria-label={segments
          .map(
            (row) =>
              `${row.name}: ${formatPercentage(row.percentage)}`
          )
          .join(", ")}
        className="collection-bar flex h-3 overflow-hidden rounded-full bg-secondary"
        style={{
          display: "flex",
          height: "12px",
          borderRadius: "999px",
          overflow: "hidden",
        }}
      >
        {segments.map((row) => (
          <div
            key={row.id}
            title={`${row.name}: ${formatPercentage(row.percentage)}`}
            style={{
              width: `${row.percentage}%`,
              backgroundColor: row.color,
              flexShrink: 0,
            }}
          />
        ))}
      </div>

      <div className="collection-legend flex flex-wrap gap-x-5 gap-y-2">
        {segments.map((row) => (
          <div
            key={row.id}
            className="collection-legend-item flex items-center gap-1.5 text-xs"
          >
            <span
              aria-hidden="true"
              className="collection-dot inline-block h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: row.color }}
            />

            <span className="text-muted-foreground">
              {show(row.name)}
            </span>

            <span className="font-semibold tabular-nums">
              {formatPercentage(row.percentage)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ServiceRecordDetail({
  record,
  workspace,
  onBack,
  label,
}) {
  const content = useRef(null);
  const reduce = useReducedMotion();

  const rows = collectionRows(record);

  const total =
    record.totalAmount ??
    rows.reduce(
      (sum, row) => sum + Number(row.amount || 0),
      0
    );

  // Keep the recorded service total as the denominator so the contribution
  // figures agree with the total displayed in the service summary.
  const financialRows = rows.map((row, index) => ({
    ...row,
    percentage: collectionPercentage(row.amount, total),
    color: COLLECTION_COLORS[index % COLLECTION_COLORS.length],
  }));

  const hasCompleteAmounts = financialRows.every(
    (row) =>
      row.amount != null &&
      row.amount !== "" &&
      Number.isFinite(Number(row.amount)) &&
      Number(row.amount) >= 0
  );

  const collectionTotal = financialRows.reduce(
    (sum, row) => sum + Number(row.amount || 0),
    0
  );

  const totalsMatch =
    hasCompleteAmounts &&
    Number.isFinite(Number(total)) &&
    Math.abs(collectionTotal - Number(total)) < 0.005;

  const date = periodDate(record.date);

  const title = `${label}${
    record.serviceNumber && !/Service \d/i.test(label)
      ? ` · Service ${record.serviceNumber}`
      : ""
  }`;

  const info = [
    ["Service date", date],
    ["Service number", record.serviceNumber],
    ["Recorded by", record.recordedBy || record.approvedBy],
    ["Destination wallet", record.sourceWalletName],
    ["Recorded on", recordedDate(record.timestamp)],
    ["Attendance status", record.attendanceStatus],
  ];

  if (record.eventName) {
    info.push(["Event name", record.eventName]);
  }

  /**
   * Print only the individual report rather than the dashboard shell.
   * Clone the rendered DOM so user-supplied labels remain text rather than
   * executable HTML. The standalone print stylesheet also preserves the
   * financial breakdown without depending on application styles.
   */
  async function printRecord() {
    const report = window.open("", "_blank");

    if (!report) {
      window.alert("Allow pop-ups to print this service record.");
      return;
    }

    const doc = report.document;

    doc.open();

    doc.write(`
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8">
          <style>
            @page {
              size: A4;
              margin: 15mm;
            }

            body {
              font: 12px Arial, sans-serif;
              color: #263b3b;
            }

            h1, h2, h3 {
              color: #17585b;
            }

            h1 {
              font-size: 22px;
            }

            h2 {
              font-size: 18px;
            }

            h3 {
              font-size: 14px;
              margin-top: 22px;
            }

            img {
              max-width: 64px;
              max-height: 64px;
            }

            table {
              width: 100%;
              border-collapse: collapse;
            }

            th, td {
              padding: 9px;
              border-bottom: 1px solid #dce5e3;
              text-align: left;
            }

            th {
              background: #edf5f3;
            }

            .financial-amount,
            .financial-percentage {
              text-align: right;
              white-space: nowrap;
              font-variant-numeric: tabular-nums;
            }

            tfoot {
              font-weight: bold;
              background: #edf5f3;
            }

            thead {
              display: table-header-group;
            }

            tr {
              break-inside: avoid;
            }

            dl {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 12px;
            }

            dt {
              color: #52615f;
            }

            dd {
              margin: 4px 0;
              font-weight: bold;
            }

            .summary {
              display: flex;
              gap: 16px;
            }

            .summary > div {
              flex: 1;
              padding: 12px;
              background: #edf5f3;
              border: 1px solid #dce5e3;
            }

            header {
              border-bottom: 1px solid #dce5e3;
              padding-bottom: 12px;
            }

            .collection-breakdown {
              margin: 12px 0 18px;
              break-inside: avoid;
            }

            .collection-breakdown > p {
              color: #52615f;
              font-size: 11px;
              margin-bottom: 8px;
            }

            .collection-bar {
              margin-bottom: 10px;
            }

            .collection-legend {
              display: flex;
              flex-wrap: wrap;
              gap: 8px 16px;
            }

            .collection-legend-item {
              display: inline-flex;
              align-items: center;
              gap: 5px;
              font-size: 10px;
            }

            .collection-dot {
              display: inline-block;
              width: 8px;
              height: 8px;
              border-radius: 50%;
              flex-shrink: 0;
            }

            .collection-name {
              display: flex;
              align-items: center;
              gap: 8px;
            }

            .financial-note {
              font-size: 10px;
              color: #52615f;
              margin-top: 8px;
            }

            * {
              print-color-adjust: exact;
              -webkit-print-color-adjust: exact;
            }
          </style>
        </head>
        <body></body>
      </html>
    `);

    doc.close();

    doc.title = exportTitle(workspace, title, date);

    doc.body.appendChild(
      doc.importNode(content.current, true)
    );

    await Promise.all(
      Array.from(doc.images, (img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((resolve) => {
              const timer = setTimeout(resolve, 3000);

              img.onload = img.onerror = () => {
                clearTimeout(timer);
                resolve();
              };
            })
      )
    );

    if (!report.closed) {
      report.focus();
      report.print();
    }
  }

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2"
        >
          <ArrowLeft size={16} />
          Back to Service Records
        </button>

        <button
          type="button"
          onClick={printRecord}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground shadow-sm shadow-black/10 ring-1 ring-inset ring-black/10 transition hover:opacity-90 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2"
        >
          <Download size={15} />
          Export PDF
        </button>
      </div>

      <article
        ref={content}
        className="space-y-8 rounded-xl border border-border bg-card p-6 shadow-[0_1px_1px_rgba(16,24,40,0.04),0_12px_32px_-12px_rgba(16,24,40,0.12)] sm:p-10"
      >
        <header className="flex items-center gap-4 border-b border-border pb-6">
          {workspace.logoUrl && (
            <img
              src={workspace.logoUrl}
              alt="Parish logo"
              className="h-14 w-14 rounded-md object-contain"
            />
          )}

          <div>
            <h1 className="text-base font-semibold tracking-tight">
              {workspace.organization?.name || "Parish"}
            </h1>

            <p className="text-sm text-muted-foreground">
              Service record
            </p>
          </div>
        </header>

        <div>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {title}
          </h2>

          <p className="mt-1 text-sm text-muted-foreground">
            {show(date)}
          </p>
        </div>

        <div className="summary grid grid-cols-2 gap-4">
          <div className="rounded-lg border border-border bg-primary/5 p-5">
            <p className="text-sm text-muted-foreground">
              Total collections
            </p>

            <strong className="mt-1 block text-2xl font-semibold tracking-tight tabular-nums text-primary">
              GH₵ {money(total)}
            </strong>
          </div>

          <div className="rounded-lg border border-border bg-secondary/50 p-5">
            <p className="text-sm text-muted-foreground">
              Total attendance
            </p>

            <strong className="mt-1 block text-2xl font-semibold tracking-tight tabular-nums">
              {show(record.totalAttendance)}
            </strong>
          </div>
        </div>

        <section>
          <h3 className="mb-4 text-sm font-semibold">
            Service information
          </h3>

          <dl className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
            {info.map(([name, value]) => (
              <div
                key={name}
                className="border-b border-border/60 pb-3"
              >
                <dt className="text-xs font-medium text-muted-foreground">
                  {name}
                </dt>

                <dd className="mt-1 text-sm font-medium">
                  {show(value)}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section>
          <h3 className="mb-4 text-sm font-semibold">
            Attendance breakdown
          </h3>

          <dl className="grid grid-cols-3 gap-4">
            {[
              ["Adults", record.numberAdults],
              ["Children", record.numberChildren],
              ["Total", record.totalAttendance],
            ].map(([name, value]) => (
              <div
                key={name}
                className="rounded-lg border border-border p-4"
              >
                <dt className="text-xs font-medium text-muted-foreground">
                  {name}
                </dt>

                <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums">
                  {show(value)}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section>
          <h3 className="mb-4 text-sm font-semibold">
            Financial collections
          </h3>

          <CollectionBreakdown
            rows={financialRows}
            total={total}
          />

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-secondary/60 text-left">
                  <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
                    Collection
                  </th>

                  <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
                    Income account
                  </th>

                  <th className="financial-amount px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">
                    GHS
                  </th>

                  <th className="financial-percentage whitespace-nowrap px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">
                    Contribution (%)
                  </th>
                </tr>
              </thead>

              <tbody>
                {financialRows.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-border last:border-0"
                  >
                    <td className="px-4 py-3 font-medium">
                      <div className="collection-name flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="collection-dot h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: row.color,
                          }}
                        />

                        <span>{show(row.name)}</span>
                      </div>
                    </td>

                    <td className="px-4 py-3 text-muted-foreground">
                      {show(row.account)}
                    </td>

                    <td className="financial-amount whitespace-nowrap px-4 py-3 text-right tabular-nums">
                      {row.amount == null ||
                      row.amount === "" ||
                      !Number.isFinite(Number(row.amount))
                        ? "—"
                        : money(row.amount)}
                    </td>

                    <td className="financial-percentage whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums">
                      {formatPercentage(row.percentage)}
                    </td>
                  </tr>
                ))}
              </tbody>

              <tfoot>
                <tr className="border-t border-border bg-secondary/40 font-semibold">
                  <td colSpan={2} className="px-4 py-3">
                    Total collections
                  </td>

                  <td className="financial-amount whitespace-nowrap px-4 py-3 text-right tabular-nums">
                    {money(total)}
                  </td>

                  <td className="financial-percentage px-4 py-3 text-right tabular-nums">
                    {totalsMatch && Number(total) > 0
                      ? "100%"
                      : "—"}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {!totalsMatch && (
            <p className="financial-note mt-3 text-xs text-muted-foreground">
              The available collection amounts do not reconcile
              with the recorded total. Original financial values
              have been preserved.
            </p>
          )}

          {totalsMatch && Number(total) > 0 && (
            <p className="financial-note mt-3 text-xs text-muted-foreground">
              Percentages represent each collection's contribution
              to the total service collections. Individual
              percentages may not add up to exactly 100% due to
              rounding.
            </p>
          )}
        </section>

        {!!record.additionalInformation?.length && (
          <section>
            <h3 className="mb-4 text-sm font-semibold">
              Additional information
            </h3>

            <dl className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
              {record.additionalInformation.map((field, i) => (
                <div
                  key={i}
                  className="border-b border-border/60 pb-3"
                >
                  <dt className="text-xs font-medium text-muted-foreground">
                    {field.name}
                  </dt>

                  <dd className="mt-1 text-sm font-medium">
                    {show(field.value)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        <p className="border-t border-border pt-5 text-xs text-muted-foreground">
          A dash indicates information not recorded or unavailable
          in the original record, or a percentage that cannot be
          calculated.
        </p>
      </article>
    </motion.div>
  );
}