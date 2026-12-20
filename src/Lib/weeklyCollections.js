// Aggregate existing service records for reporting only. This module never
// creates transactions, posts income, or changes a service or its attendance.
const GROUPS = [
  { id: "sunday", label: "Sunday services" },
  { id: "midweek", label: "Midweek services" },
  { id: "special", label: "Special services / events" },
  { id: "other", label: "Other recorded services" },
];

const LEGACY_COLLECTIONS = [
  ["offering", "Offering"],
  ["tithe", "Tithe"],
  ["childrenOffering", "Children's Offering"],
  ["contributions", "Contributions"],
];

// Use calendar dates, not the local interpretation of a UTC timestamp.
// UTC here is only a convenient way to do calendar arithmetic across months.
function calendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value)) return null;
  const iso = value.slice(0, 10);
  const date = new Date(iso + "T00:00:00Z");
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso ? null : date;
}

const isoDate = date => date.toISOString().slice(0, 10);

function addDays(date, days) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function todayDate(now = new Date()) {
  // Match the dashboard's local calendar date without using toISOString(),
  // which can return yesterday or tomorrow for users in other time zones.
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

/** Every chosen date belongs to exactly one Monday–Sunday reporting period. */
export function weekForDate(value) {
  const date = calendarDate(value);
  if (!date) return null;
  const start = addDays(date, -((date.getUTCDay() + 6) % 7));
  return { start: isoDate(start), end: isoDate(addDays(start, 6)) };
}

export function shiftWeek(value, weeks) {
  const date = calendarDate(value);
  return date ? isoDate(addDays(date, weeks * 7)) : "";
}

// Sum money as integer pesewas to avoid floating-point drift in totals.
function toCents(value) {
  if ((typeof value !== "number" && typeof value !== "string") ||
      (typeof value === "string" && !value.trim())) return null;
  const amount = Number(value);
  const cents = Math.round((Math.abs(amount) + Number.EPSILON) * 100) * Math.sign(amount);
  return Number.isSafeInteger(cents) ? cents : null;
}

export function formatCents(cents) {
  return (cents / 100).toLocaleString("en-GH", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
}

export function percentOf(part, total) {
  return total > 0 ? part / total * 100 : null;
}

function collectionRows(record) {
  // Snapshot labels and linked accounts survive renames and archived fields.
  // Never also add scalar fields when snapshots exist: they mirror some of
  // the same collections, and would count the money twice.
  if (Array.isArray(record.collections)) {
    return record.collections.map((row, index) => ({
      fieldId: row?.collectionFieldId || row?.fieldId || "",
      name: row?.collectionName || `Collection ${index + 1}`,
      accountId: row?.accountItemId || "",
      account: row?.accountName || "",
      cents: toCents(row?.amount),
    }));
  }
  return LEGACY_COLLECTIONS.filter(([field]) => record[field] != null)
    .map(([field, name]) => ({
      fieldId: field, name, accountId: "", account: "", cents: toCents(record[field]),
    }));
}

function groupId(record) {
  // The register can infer a service type from attendance for legacy records.
  // Financial reports must use the type originally recorded, not an inference
  // from a field name, weekday, account name or linked attendance session.
  const type = record.storedServiceType ?? record.serviceType;
  if (GROUPS.some(group => group.id === type)) return type;
  return record.type === "sunday-service" ? "sunday"
    : record.type === "mid-week-service" ? "midweek" : "other";
}

function count(value) {
  return value != null && value !== "" && Number.isSafeInteger(Number(value)) && Number(value) >= 0
    ? Number(value) : null;
}

function summarize(records, week) {
  const groups = GROUPS.map(group => ({
    ...group, services: [], rows: [], total: 0, difference: 0, rowMap: new Map(),
  }));
  let invalidDates = 0;
  let invalidAmounts = 0;
  let mismatchedRecords = 0;
  let total = 0;
  const attendance = { adults: 0, children: 0, total: 0, known: 0, adultsKnown: 0, childrenKnown: 0, provisional: 0 };
  const seen = new Set();

  for (const record of records) {
    // Document IDs are unique in a parish. This only guards repeat copies of
    // the same document, not different services that happen to share a date.
    if (record.id && seen.has(record.id)) continue;
    if (record.id) seen.add(record.id);
    const day = calendarDate(record.date);
    if (!day) { invalidDates++; continue; }
    const date = isoDate(day);
    if (date < week.start || date > week.end) continue;

    const group = groups.find(item => item.id === groupId(record));
    const rows = collectionRows(record);
    const recordedTotal = Object.hasOwn(record, "recordedTotalAmount")
      ? record.recordedTotalAmount : record.totalAmount;
    const validRows = rows.filter(row => row.cents !== null);
    const sum = validRows.reduce((value, row) => value + row.cents, 0);
    const amount = recordedTotal == null
      ? (rows.length && validRows.length === rows.length ? sum : null)
      : toCents(recordedTotal);
    if (amount === null || validRows.length !== rows.length) invalidAmounts++;

    group.services.push({ id: record.id, date, number: record.serviceNumber || "1", event: record.eventName || "" });
    for (const row of validRows) {
      // Keep distinct collection fields separate even when they link to the
      // same income account. Historical name/account changes remain visible.
      const key = JSON.stringify([row.fieldId, row.name, row.accountId, row.account]);
      if (!group.rowMap.has(key)) group.rowMap.set(key, { ...row, key, cents: 0 });
      group.rowMap.get(key).cents += row.cents;
    }
    if (amount !== null) {
      total += amount;
      group.total += amount;
      // An imported/older record may not have a complete breakdown. Keep its
      // recorded total and expose the difference rather than invent a category.
      const difference = amount - sum;
      group.difference += difference;
      if (difference !== 0) mismatchedRecords++;
    }

    const adults = count(record.numberAdults);
    const children = count(record.numberChildren);
    const headcount = count(record.totalAttendance);
    if (adults !== null) { attendance.adults += adults; attendance.adultsKnown++; }
    if (children !== null) { attendance.children += children; attendance.childrenKnown++; }
    if (headcount !== null) { attendance.total += headcount; attendance.known++; }
    else if (adults !== null && children !== null) {
      attendance.total += adults + children;
      attendance.known++;
    }
    if (record.attendanceStatus === "Provisional") attendance.provisional++;
  }

  for (const group of groups) {
    group.services.sort((a, b) => a.date.localeCompare(b.date) ||
      String(a.number).localeCompare(String(b.number), undefined, { numeric: true }));
    group.rows = Array.from(group.rowMap.values());
    delete group.rowMap;
  }
  const serviceCount = groups.reduce((sum, group) => sum + group.services.length, 0);
  const rankedRows = groups.flatMap(group => group.rows.map(row => ({ ...row, group: group.label })))
    .filter(row => row.cents > 0).sort((a, b) => b.cents - a.cents);

  return {
    week, groups, total, serviceCount, attendance, invalidDates, invalidAmounts,
    mismatchedRecords, largestCollection: rankedRows[0] || null,
  };
}

/** Compare equivalent seven-day periods using the same source and rules.
 * A missing previous week is not treated as a week of zero collections.
 */
export function buildWeeklyCollections(records, selectedDate) {
  const week = weekForDate(selectedDate);
  if (!week) return null;
  const current = summarize(records, week);
  const previous = summarize(records, weekForDate(shiftWeek(week.start, -1)));
  const comparison = current.serviceCount > 0 && previous.serviceCount > 0 && !previous.invalidAmounts && !current.invalidAmounts
    ? {
      week: previous.week,
      total: previous.total,
      difference: current.total - previous.total,
      percent: percentOf(current.total - previous.total, previous.total),
    }
    : null;
  return { ...current, comparison };
}
