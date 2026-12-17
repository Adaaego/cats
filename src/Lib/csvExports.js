import { formatBirthday } from "./birthday";

export function downloadCSV(data, filename) {
  const blob = new Blob([data], { type: "text/csv;charset=utf-8;" });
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

const formatHeaderDate = (dateValue) => {
  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) return "";

  const day = String(date.getDate()).padStart(2, "0");
  const month = date.toLocaleString("en-US", { month: "long" });

  return `${day}-${month}`;
};

// Group before pagination so service labels remain consistent across pages.
export function createServiceLabeler(records) {
  const counts = new Map();
  const key = (record) => JSON.stringify([record.date, record.serviceType]);
  for (const record of records) {
    counts.set(key(record), (counts.get(key(record)) || 0) + 1);
  }
  return (record) => {
    const label = record.serviceType === "special"
      ? (record.eventName || "Special Event")
      : record.serviceType === "sunday" ? "Sunday" : "Midweek";
    return counts.get(key(record)) > 1
      ? `${label} · Service ${record.serviceNumber || 1}`
      : label;
  };
}

export function sortServiceRecords(records) {
  return [...records].sort((a, b) =>
    String(b.date || "").localeCompare(String(a.date || ""))
    || String(a.serviceType || "").localeCompare(String(b.serviceType || ""))
    || Number(a.serviceNumber || 1) - Number(b.serviceNumber || 1)
  );
}

export function exportRecordsToCSV(
  records,
  filename = "service-records.csv"
) {
  if (!records || records.length === 0) {
    alert("No records to export");
    return;
  }

  const headers = [
    "Date",
    "Service Type",
    "Service Number",
    "Event Name",
    "Offering",
    "Children's Offering",
    "Contributions",
    "Tithe",
    "Children",
    "Adults",
    "Total Attendance",
    "Total Money",
  ];

  const serviceLabel = createServiceLabeler(records);
  const rows = sortServiceRecords(records).map((record) => [
    new Date(record.date).toLocaleDateString("en-US"),
    serviceLabel(record),
    record.serviceNumber || 1,
    record.eventName || "",
    record.offering || 0,
    record.childrenOffering || 0,
    record.contributions || 0,
    record.tithe || 0,
    record.numberChildren ?? "",
    record.numberAdults ?? "",
    record.totalAttendance ?? "",
    record.totalAmount ?? ((record.offering || 0) + (record.childrenOffering || 0) + (record.contributions || 0) + (record.tithe || 0)),
  ]);

  const csvContent = [headers, ...rows]
    .map((row) =>
      row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")
    )
    .join("\n");

  downloadCSV(csvContent, filename);
}

export function exportMembersToCSV(members, filename = "church-members.csv") {
  if (!members || members.length === 0) {
    alert("No members to export");
    return;
  }

  const headers = ["Full Name", "Phone Number", "Birthdate", "Status"];

  const rows = members.map((member) => [
    member.fullName || "",
    member.phoneNumber || "",
    formatBirthday(member.birthday),
    member.status || "active",
  ]);

  const csvContent = [headers, ...rows]
    .map((row) =>
      row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")
    )
    .join("\n");

  downloadCSV(csvContent, filename);
}

export function exportAttendanceToCSV(
  members,
  weekPresence,
  weekDates,
  filename = "weekly-attendance-stMonica-baatsona.csv"
) {
  if (!members || members.length === 0) {
    alert("No attendance data to export");
    return;
  }

  const dayNames = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];

  const headers = [
    "Member Name",
    ...dayNames.map(
      (day, idx) => `${day} (${formatHeaderDate(weekDates[idx])})`
    ),
  ];

  const rows = members.map((member) => [
    member.fullName || "",
    ...weekDates.map((dateStr) => {
      const dayRecord = weekPresence?.[dateStr];
      const hasAttendanceRecord = !!dayRecord?.hasRecord;
      const isPresent = dayRecord?.members?.[member.id] === true;
      const isAbsent =
        hasAttendanceRecord && dayRecord?.members?.[member.id] === false;

      if (isPresent) return "Present";
      if (isAbsent) return "Absent";
      return "No Record";
    }),
  ]);

  const csvContent = [headers, ...rows]
    .map((row) =>
      row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")
    )
    .join("\n");

  downloadCSV(csvContent, filename);
}