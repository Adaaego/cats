import { formatDisplayDate } from "./displayFormats";
/** Shared parish export names. Keep the selected reporting period separate from the download date. */
export function exportTitle(workspace, report, period = "") {
  return [workspace?.organization?.name || "Parish", report, period]
    .filter(Boolean).join(" - ").replace(/[\x00-\x1f<>:"/\\|?*]/g, "-")
    .replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
}
export function exportFilename(workspace, report, period, extension = "csv") {
  return `${exportTitle(workspace, report, period)}.${extension}`;
}
// Export labels use the same calendar-date format as the register.
export const periodDate = value => formatDisplayDate(value, "");
// Browsers use the document title as the suggested PDF name; restore it after printing.
export function printWithTitle(title) {
  const previous = document.title;
  document.title = title;
  try { window.print(); } finally { document.title = previous; }
}
