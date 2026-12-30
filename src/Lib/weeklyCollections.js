import { reportingWeek, DEFAULT_REPORTING_PERIODS } from "./reportingPeriods";
// Aggregate existing service records for reporting only. This module never
// creates transactions, posts income, or changes a service or its attendance.
const GROUPS = [
  { id: "sunday", label: "Sunday services", singular: "Sunday service" },
  { id: "midweek", label: "Midweek services", singular: "Midweek service" },
  { id: "special", label: "Special services / events", singular: "Special service / event" },
  { id: "other", label: "Other recorded services", singular: "Other recorded service" },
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

/** Use the parish reporting week, independently of assessment schedules. */
export function weekForDate(value, settings = DEFAULT_REPORTING_PERIODS) {
  return reportingWeek(value, settings);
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

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// The collection form may reuse a field such as "Wednesday Bible studies"
// on Friday. A field name is not the service identity. Display the actual
// weekday and retain the original field/event label for audit, without
// assuming that Friday necessarily means prayer meeting in every parish.
function wrongWeekday(value, weekday) {
  const days = String(value || "").match(/\b(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/gi) || [];
  return days.length > 0 && !days.some(day => day.toLowerCase() === weekday.toLowerCase());
}

function describeService(record, date, group, rows, amount, difference) {
  const weekday = WEEKDAYS[calendarDate(date).getUTCDay()];
  const event = record.eventName || "";
  const named = !!record.collectionScheduleMode && !!event;
  const eventConflict = !named && group.id === "midweek" && wrongWeekday(event, weekday);
  return {
    id: record.id,
    date,
    weekday,
    number: record.serviceNumber || "1",
    title: group.id === "midweek" ? (named ? event : weekday + " midweek service")
      : group.id === "sunday" ? "Sunday service"
      : event || (group.id === "special" ? "Special service / event" : "Service"),
    event: group.id === "midweek" && !named && !eventConflict ? event : "",
    recordedEvent: eventConflict ? event : "",
    total: amount,
    difference,
    rows: rows.map((row, index) => {
      const conflict = !named && group.id === "midweek" && wrongWeekday(row.name, weekday);
      return {
        ...row,
        key: JSON.stringify([record.id, row.fieldId, row.name, index]),
        displayName: conflict ? weekday + " collection" : row.name,
        recordedName: conflict ? row.name : "",
      };
    }),
  };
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

    const difference = amount == null ? 0 : amount - sum;
    group.services.push(describeService(record, date, group, validRows, amount, difference));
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
    // Describe the number actually recorded in this reporting period. Do not
    // assume that a parish permanently has only one service from one week's data.
    if (group.services.length === 1) group.label = group.singular;
    group.services.sort((a, b) => a.date.localeCompare(b.date) ||
      String(a.number).localeCompare(String(b.number), undefined, { numeric: true }));
    group.rows = Array.from(group.rowMap.values());
    delete group.rowMap;
    // Distinguish multiple services on the same date, but do not add a service
    // number to an ordinary single-service Sunday or midweek meeting.
    for (const service of group.services) {
      const multiple = group.services.filter(item => item.date === service.date).length > 1;
      if (multiple) service.title += ` · Service ${service.number}`;
    }
  }
  const serviceCount = groups.reduce((sum, group) => sum + group.services.length, 0);
  // Sunday retains the familiar combined collection table. Midweek/events
  // are ranked by individual service so repeated form fields never merge
  // Wednesday and Friday into one apparent collection.
  const rankedRows = groups.flatMap(group =>
    group.id === "midweek" || group.id === "special"
      ? group.services.flatMap(service => service.rows.map(row => ({
          ...row, name: row.displayName, group: service.title, date: service.date,
        })))
      : group.rows.map(row => ({ ...row, group: group.label }))
  ).filter(row => row.cents > 0)
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));


  return {
    week, groups, total, serviceCount, attendance, invalidDates, invalidAmounts,
    mismatchedRecords, largestCollection: rankedRows[0] || null,
    rankedCollections: rankedRows,
  };
}

/** Compare equivalent seven-day periods using the same source and rules.
 * A missing previous week is not treated as a week of zero collections.
 */
export function buildWeeklyCollections(records, selectedDate, asOf = null, settings = DEFAULT_REPORTING_PERIODS) {
  const week = weekForDate(selectedDate, settings);
  if (!week) return null;
  const currentDate = calendarDate(asOf);
  const partial = currentDate && asOf >= week.start && asOf < week.end;
  // Compare the week start through the same weekday when the selected week is still
  // in progress. Comparing a partial week with seven days would be misleading.
  const current = summarize(records, partial ? { ...week, end: isoDate(currentDate) } : week);
  const previousWeek = weekForDate(shiftWeek(week.start, -1), settings);
  const previous = summarize(records, partial ? { ...previousWeek, end: isoDate(addDays(currentDate, -7)) } : previousWeek);
  const comparison = current.serviceCount > 0 && previous.serviceCount > 0 && !previous.invalidAmounts && !current.invalidAmounts
    ? {
      week: previous.week,
      total: previous.total,
      difference: current.total - previous.total,
      percent: percentOf(current.total - previous.total, previous.total),
      groups: current.groups.filter(group => group.services.length || previous.groups.find(item => item.id === group.id).services.length).map(group => {
        const before = previous.groups.find(item => item.id === group.id);
        return {
          id: group.id, label: group.services.length ? group.label : before.label,
          current: group.services.length ? group.total : null,
          previous: before.services.length ? before.total : null,
          difference: group.services.length && before.services.length ? group.total - before.total : null,
        };
      }),
    }
    : null;
  return { ...current, week, through: current.week.end, partial: Boolean(partial), comparison };
}
