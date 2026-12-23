import { dateKey, localDate } from "./reportingPeriods";
import { memberSexLabel } from "./attendanceFields";
import {
  defaultOptions,
  historyHeaders,
  collectionValue,
} from "./serviceHistoryColumns";
import { formatBirthday } from "./birthday";

/**
 * Build export filenames using the active organisation's name.
 * Remove unsupported filename characters so downloads work across
 * operating systems without losing the organisation's identity.
 */
export function buildCSVFilename(organizationName, reportName) {
  const name =
    String(organizationName || "")
      .trim()
      .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-")
      .replace(/[. ]+$/, "") || "Church";

  return `${name} - ${reportName}.csv`;
}

export function downloadCSV(data, filename) {
  const blob = new Blob([data], {
    type: "text/csv;charset=utf-8;",
  });

  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);

  link.setAttribute("href", url);
  link.setAttribute("download", filename);
  link.style.visibility = "hidden";

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
}

/**
 * Escape CSV values consistently across all exports.
 * Protect text beginning with formula characters from being
 * interpreted as executable formulas by spreadsheet applications.
 */
function serializeCSV(rows) {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          let value = String(cell ?? "");

          if (
            typeof cell === "string" &&
            /^[\s]*[=+@-]/.test(value)
          ) {
            value = `'${value}`;
          }

          return `"${value.replace(/"/g, '""')}"`;
        })
        .join(",")
    )
    .join("\n");
}

// Reports pass a complete period-aware filename. Older callers may still
// pass only a parish name; support both without appending a second suffix.
const csvFilename = (name, report) => typeof name === "string" && /\.csv$/i.test(name)
  ? name.replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-")
  : buildCSVFilename(name, report);

const formatHeaderDate = value => {
  const key = dateKey(value);
  return key ? localDate(key).toLocaleDateString("en-GB",{
    weekday:"long",day:"numeric",month:"short",year:"numeric"
  }) : "Date unavailable";
};

/**
 * Group records before pagination so service labels remain consistent
 * across the register and its exports.
 *
 * Service numbers are only displayed when multiple services of the
 * same type were recorded on the same date.
 */
export function createServiceLabeler(records) {
  const counts = new Map();

  const key = (record) =>
    JSON.stringify([record.date, record.serviceType]);

  for (const record of records) {
    counts.set(
      key(record),
      (counts.get(key(record)) || 0) + 1
    );
  }

  return (record) => {
    const label =
      record.serviceType === "special"
        ? record.eventName || "Special Event"
        : record.serviceType === "sunday"
          ? "Sunday"
          : "Midweek";

    return counts.get(key(record)) > 1
      ? `${label} · Service ${record.serviceNumber || 1}`
      : label;
  };
}

export function sortServiceRecords(records) {
  return [...records].sort(
    (a, b) =>
      String(b.date || "").localeCompare(
        String(a.date || "")
      ) ||
      String(a.serviceType || "").localeCompare(
        String(b.serviceType || "")
      ) ||
      Number(a.serviceNumber || 1) -
        Number(b.serviceNumber || 1)
  );
}

/**
 * Export service records using the parish's configured history columns.
 *
 * Collection values are resolved by permanent field IDs so renamed
 * collections remain connected to their historical records.
 *
 * The financial total comes from the complete service record rather
 * than the visible columns, ensuring hidden collections are included.
 */
export function exportRecordsToCSV(
  records,
  organizationName,
  columns = defaultOptions,
  serviceLabel = createServiceLabeler(records || [])
) {
  if (!records || records.length === 0) {
    alert("No records to export");
    return;
  }

  const headers = historyHeaders(columns);

  const rows = sortServiceRecords(records).map((record) => [
    dateKey(record.date) ? localDate(dateKey(record.date)).toLocaleDateString("en-US") : "",
    serviceLabel(record),
    record.numberAdults ?? "",
    record.numberChildren ?? "",
    collectionValue(record, "offering") ?? "—",

    ...columns.map(
      (column) => collectionValue(record, column.id) ?? "—"
    ),

    record.totalAttendance ?? "",

    // Older records may not have a stored totalAmount.
    // Retain the original collection calculation for those records.
    record.totalAmount ??
      (
        (record.offering || 0) +
        (record.childrenOffering || 0) +
        (record.contributions || 0) +
        (record.tithe || 0)
      ),
  ]);

  const csvContent = serializeCSV([headers, ...rows]);

  downloadCSV(
    csvContent,
    csvFilename(organizationName, "Service Records")
  );
}

/**
 * Export the members register using the active organisation's name.
 * Birthdates use the shared formatter because some members may have
 * provided only their birth month and day.
 */
export function exportMembersToCSV(
  members,
  organizationName
) {
  if (!members || members.length === 0) {
    alert("No members to export");
    return;
  }

  const headers = [
    "Full Name",
    "Phone Number",
    "Sex",
    "Birthdate",
    "Status",
  ];

  const rows = members.map((member) => [
    member.fullName || "",
    member.phoneNumber || "",
    memberSexLabel(member.sex),
    formatBirthday(member.birthday),
    member.status || "active",
  ]);

  const csvContent = serializeCSV([headers, ...rows]);

  downloadCSV(
    csvContent,
    csvFilename(organizationName, "Members Register")
  );
}

/**
 * Export attendance for the selected reporting period.
 *
 * Missing attendance records must not be treated as absences.
 * An absence is only recorded when attendance exists for that date
 * and the member was explicitly marked absent.
 */
export function exportAttendanceToCSV(
  members,
  weekPresence,
  weekDates,
  organizationName
) {
  if (!members || members.length === 0) {
    alert("No attendance data to export");
    return;
  }

  // Use exactly the dates in the visible register, including short
  // reporting weeks and months containing five Sundays.
  const headers = ["Member Name", ...weekDates.map(formatHeaderDate)];

  const rows = members.map((member) => [
    member.fullName || "",

    ...weekDates.map((dateStr) => {
      const dayRecord = weekPresence?.[dateStr];

      const hasAttendanceRecord = !!dayRecord?.hasRecord;

      const isPresent =
        dayRecord?.members?.[member.id] === true;

      const isAbsent =
        hasAttendanceRecord &&
        dayRecord?.members?.[member.id] === false;

      if (isPresent) return "Present";
      if (isAbsent) return "Absent";

      return "No Record";
    }),
  ]);

  const csvContent = serializeCSV([headers, ...rows]);

  downloadCSV(
    csvContent,
    csvFilename(organizationName, "Attendance Register")
  );
}