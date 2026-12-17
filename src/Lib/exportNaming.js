/** Shared parish export names. Keep the selected reporting period separate from the download date. */
export function exportTitle(workspace, report, period = "") {
  return [workspace?.organization?.name || "Parish", report, period]
    .filter(Boolean).join(" - ").replace(/[\x00-\x1f<>:"/\\|?*]/g, "-")
    .replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
}
export function exportFilename(workspace, report, period, extension = "csv") {
  return `${exportTitle(workspace, report, period)}.${extension}`;
}
// ISO date strings are formatted without UTC conversion, avoiding a day shift in other time zones.
export function periodDate(value) {
  const date = typeof value === "string" ? new Date(`${value.slice(0, 10)}T00:00:00`) : value;
  return date instanceof Date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
}
// Browsers use the document title as the suggested PDF name; restore it after printing.
export function printWithTitle(title) {
  const previous = document.title;
  document.title = title;
  try { window.print(); } finally { document.title = previous; }
}
