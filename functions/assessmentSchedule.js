/* eslint-disable require-jsdoc, max-len, object-curly-spacing, indent, operator-linebreak */
/*
 * Canonical assessment calendar. Ghana is UTC throughout the year. An
 * assessment closes at 21:00 on the inclusive final day, irrespective of
 * when the scheduler actually runs. The same cutoff applies to editing.
 */
const CLOSE_HOUR = 21;
const DEFAULT_CALENDAR = {weekStartsOn: 1, monthStartsOn: 1};

function day(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("Invalid assessment date.");
  }
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error("Invalid assessment date.");
  }
  return date;
}
const label = (date) => date.toISOString().slice(0, 10);
function shift(value, count) {
  const date = day(value);
  date.setUTCDate(date.getUTCDate() + count);
  return label(date);
}

/**
 * Resolve the accounting date and most recent day whose cutoff has passed.
 * A date-only string represents midnight, useful for deterministic tests.
 * @param {Date|string} value Instant in Ghana time (UTC).
 * @return {Object} Today, last closed day, and first open day.
 */
function clock(value) {
  const instant = typeof value === "string" && value.length === 10 ? day(value) : new Date(value);
  if (!Number.isFinite(instant.getTime())) throw new Error("Invalid assessment time.");
  const today = label(instant);
  const closedThrough = instant.getUTCHours() >= CLOSE_HOUR ? today : shift(today, -1);
  return {today, closedThrough, openDate: shift(closedThrough, 1)};
}

// Only an absent reporting configuration gets default values. Invalid
// stored settings must not silently change the calculation calendar.
function readCalendar(data) {
  if (data == null) return {...DEFAULT_CALENDAR, reportingRevision: 0};
  if (data.schemaVersion !== 1 || !Number.isInteger(data.revision) || data.revision < 1 ||
      !Number.isInteger(data.weekStartsOn) || data.weekStartsOn < 0 || data.weekStartsOn > 6 ||
      !Number.isInteger(data.monthStartsOn) || data.monthStartsOn < 1 || data.monthStartsOn > 28) {
    throw new Error("Reporting periods are invalid. Review Configuration > Reporting Periods.");
  }
  return {...data, reportingRevision: data.revision};
}

/**
 * Period boundaries follow the reporting calendar's closing month. For a
 * 26th–25th month, December 2026 is Nov 26–Dec 25; Q4 ends Dec 25 too.
 * Weekly and monthly family frequencies remain independent choices.
 * @param {string} value Date within the assessment period.
 * @param {string} frequency Assessment frequency.
 * @param {?number} weekStartsOn First weekday (0 is Sunday).
 * @param {number} monthStartsOn First day of the reporting month.
 * @return {Object} Inclusive start and end dates.
 */
function periodBounds(value, frequency, weekStartsOn, monthStartsOn = 1) {
  const d = day(value);
  if (frequency === "weekly") {
    if (!Number.isInteger(weekStartsOn) || weekStartsOn < 0 || weekStartsOn > 6) throw new Error("Invalid assessment week.");
    const start = shift(value, -((d.getUTCDay() - weekStartsOn + 7) % 7));
    return {start, end: shift(start, 6)};
  }
  if (!Number.isInteger(monthStartsOn) || monthStartsOn < 1 || monthStartsOn > 28) throw new Error("Invalid assessment month.");
  const span = {monthly: 1, quarterly: 3, annually: 12}[frequency];
  if (!span) throw new Error("Invalid assessment frequency.");
  // Work in an absolute month index so December/January transitions work.
  const month = d.getUTCFullYear() * 12 + d.getUTCMonth();
  const closingMonth = month + (monthStartsOn > 1 && d.getUTCDate() >= monthStartsOn ? 1 : 0);
  const firstClosingMonth = Math.floor(closingMonth / span) * span;
  const firstMonth = firstClosingMonth - (monthStartsOn === 1 ? 0 : 1);
  const monthDate = (index) => label(new Date(Date.UTC(Math.floor(index / 12), index % 12, monthStartsOn)));
  return {start: monthDate(firstMonth), end: shift(monthDate(firstMonth + span), -1)};
}

// Older revisions without a month boundary were calendar-month assessments.
const boundsFor = (date, settings) => periodBounds(date, settings.frequency,
    settings.weekStartsOn, settings.monthStartsOn ?? 1);

function settingsForCalendar(frequency, calendar) {
  return {weekStartsOn: frequency === "weekly" ? calendar.weekStartsOn : null,
    monthStartsOn: frequency === "weekly" ? null : calendar.monthStartsOn,
    reportingRevision: calendar.reportingRevision};
}

/*
 * Later edits can explicitly replace an unstarted/pending revision. The
 * displaced revision stays in immutable history, but cannot charge receipts.
 * Existing legacy revisions keep their original same-date precedence.
 */
function effectiveRevisions(revisions) {
  const dates = new Map();
  const numbers = new Set();
  for (const r of [...revisions].sort((a, b) => a.revision - b.revision)) {
    day(r.effectiveFrom);
    if (!Number.isSafeInteger(r.revision) || r.revision < 1 || numbers.has(r.revision)) throw new Error("Invalid assessment revision.");
    numbers.add(r.revision);
    if (r.supersedesFuture === true) {
      const floor = r.supersedesFrom ?? r.effectiveFrom;
      day(floor);
      if (floor > r.effectiveFrom) throw new Error("Invalid assessment supersession date.");
      for (const date of dates.keys()) if (date >= floor) dates.delete(date);
    }
    dates.set(r.effectiveFrom, r);
  }
  return [...dates.values()].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
}
const revisionAt = (timeline, date) => [...timeline].reverse().find((r) => r.effectiveFrom <= date);
const maxDate = (...dates) => dates.filter(Boolean).sort().at(-1);

/**
 * Derive the first day a revised rate/basis/calendar can affect. Never
 * reach before the current configuration began or a posted charge ended.
 * Cadence changes may close a short transition segment using the old rule.
 * @param {Array<Object>} timeline Effective assessment revisions.
 * @param {Object} settings Desired assessment and calendar settings.
 * @param {Date|string} asOf Calculation instant.
 * @param {Array<Object>} charges Existing posted assessment charges.
 * @return {string} Earliest permissible effective date.
 */
function earliestOpenStart(timeline, settings, asOf, charges = []) {
  const {openDate} = clock(asOf);
  const current = revisionAt(timeline, openDate);
  const previousStart = current ? maxDate(current.effectiveFrom, boundsFor(openDate, current).start) : null;
  const lastPosted = charges.map((r) => r.periodEnd).sort().at(-1);
  const firstEver = timeline[0]?.effectiveFrom;
  // A future-only scheduled rule can be brought forward deliberately;
  // no previously active period exists in that case.
  const floor = firstEver && firstEver <= openDate ? firstEver : null;
  return maxDate(boundsFor(openDate, settings).start, previousStart, floor, lastPosted && shift(lastPosted, 1));
}

/*
 * New rules and edits use the open period unless the user explicitly
 * chooses next period or a future date. Old clients can still send a
 * specific date; past/closed dates are rejected, never coerced silently.
 */
function resolveEffectiveDate({timeline, settings, asOf, charges, timing, requestedDate}) {
  const {today, openDate} = clock(asOf);
  const earliest = earliestOpenStart(timeline, settings, asOf, charges);
  if (timing === "current_period") return earliest;
  if (timing === "next_period") return maxDate(earliest, shift(boundsFor(openDate, settings).end, 1));
  if (timing !== "specific_date") throw new Error("Choose when the assessment should take effect.");
  day(requestedDate);
  if (requestedDate < today || requestedDate < earliest) {
    throw new Error("That date is in a closed assessment period. Choose the current open period or a future date.");
  }
  return requestedDate;
}

const calendarMatches = (revision, calendar) => revision.frequency === "weekly" ?
  revision.weekStartsOn === calendar.weekStartsOn :
  (revision.monthStartsOn ?? 1) === calendar.monthStartsOn;

/**
 * Build a self-contained calendar rollover plan. Keep every completed charge
 * and reproduce future scheduled user rates/bases instead of cancelling them.
 * The first new calendar segment starts no earlier than the open old segment.
 * @param {Array<Object>} revisions Immutable assessment settings history.
 * @param {Object} calendar Confirmed parish reporting settings.
 * @param {Date|string} asOf Calculation instant.
 * @param {Array<Object>} charges Previously generated charges.
 * @return {Array<Object>} New revisions, if alignment is necessary.
 */
function calendarRevisions(revisions, calendar, asOf, charges = []) {
  const timeline = effectiveRevisions(revisions);
  if (!timeline.length) return [];
  const {openDate} = clock(asOf);
  const current = revisionAt(timeline, openDate);
  let number = Math.max(...revisions.map((r) => r.revision));
  const additions = [];
  const make = (source, effectiveFrom) => {
    const prior = revisionAt(effectiveRevisions([...revisions, ...additions]), openDate);
    const original = {...source};
    for (const key of ["operationId", "fingerprint", "changedAt", "createdAt", "supersedesFrom"]) delete original[key];
    const next = {...original, ...settingsForCalendar(source.frequency, calendar),
      revision: ++number, effectiveFrom, supersedesFuture: true,
      supersedesFrom: effectiveFrom,
      previousEffectiveRevision: prior?.revision ?? null,
      reason: "Updated to match parish reporting periods.",
      changedBy: "Automatic assessment calendar", changedByUid: "system"};
    additions.push(next);
  };
  if (current && current.status === "active" && !calendarMatches(current, calendar)) {
    const settings = {...current, ...settingsForCalendar(current.frequency, calendar)};
    make(current, earliestOpenStart(timeline, settings, asOf, charges));
  }
  // A current rollover supersedes future dates in the effective timeline.
  // Recreate those pending settings, preserving the administrator's date
  // and financial terms, but inheriting the latest calendar.
  for (const future of timeline.filter((r) => r.effectiveFrom > openDate)) {
    if (additions.length || (future.status === "active" && !calendarMatches(future, calendar))) {
      make(future, future.effectiveFrom);
    }
  }
  return additions;
}

module.exports = {CLOSE_HOUR, day, shift, clock, readCalendar, periodBounds, boundsFor,
  settingsForCalendar, effectiveRevisions, revisionAt, resolveEffectiveDate, calendarRevisions};
