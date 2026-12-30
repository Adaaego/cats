import { reportSections } from "./attendanceStructure";
/**
 * Read-only parish analytics. Use reporting dates, source transactions and
 * attendance snapshots; never sum the wallet-split ledger as additional income.
 * Amounts are accumulated in pesewas to avoid rounding drift.
 */
import {
  addDays, containsDate, dateKey, formatReportingRange, reportingMonth,
  reportingMonthForDate, reportingMonths, reportingWeek, splitReportingWeeks,
  throughToday,
} from "./reportingPeriods";
import { assessmentAccounting, assessmentLabel, assessmentPeriodSummary, cashBridge } from "./assessmentReporting";
import { obligationsAtDate, receivablesAtDate } from "./outstandingFundsService";

export const MONTHS = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];
const clean = value => typeof value === "string" &&
  !["", "null", "undefined"].includes(value.trim().toLowerCase()) ? value.trim() : "";
const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0);
const money = n => n / 100;
const headcount = n => n !== null && n !== undefined && n !== "" &&
  Number.isSafeInteger(Number(n)) && Number(n) >= 0 ? Number(n) : null;
const percentage = (n, d) => d > 0 ? n / d * 100 : null;

function cents(value) {
  const n = Number(value);
  if (value == null || value === "" || !Number.isFinite(n) || n < 0 ||
    !Number.isSafeInteger(Math.round(n * 100)) || Math.abs(n * 100 - Math.round(n * 100)) > 0.00001) {
    throw new Error("A financial record contains an invalid amount.");
  }
  return Math.round(n * 100);
}

function dated(record) {
  const date = dateKey(record.date);
  if (!date) throw new Error("A financial record has no valid transaction date.");
  return date;
}

/** Current unfinished periods stop today. Compare the same elapsed days in
 * the previous period, with its own boundary as the upper limit. */
export function analyticsPeriod(selection, settings, today) {
  const { type, year, month, quarter, weekDate } = selection;
  const count = type === "annual" ? 12 : type === "quarterly" ? 3 : 1;
  const first = type === "annual" ? 0 : type === "quarterly" ? quarter * 3 : month;
  const full = type === "weekly" ? reportingWeek(weekDate, settings) : reportingMonths(year, first, count, settings);
  if (!full) return null;
  const range = throughToday(full, today);
  if (range.start > range.end) return null;
  const prior = type === "weekly" ? reportingWeek(addDays(full.start, -7), settings)
    : reportingMonths(year, first - count, count, settings);
  const elapsed = Math.round((Date.parse(range.end) - Date.parse(range.start)) / 86400000);
  const previous = range.end < full.end ? {
    start: prior.start, end: [addDays(prior.start, elapsed), prior.end].sort()[0],
  } : prior;
  const months = [];
  let cursor = range.start;
  while (cursor <= range.end) {
    const identity = reportingMonthForDate(cursor, settings);
    const monthRange = reportingMonth(identity.year, identity.monthIndex, settings);
    const end = monthRange.end < range.end ? monthRange.end : range.end;
    months.push({ ...identity, start: cursor, end, fullEnd: monthRange.end,
      label: MONTHS[identity.monthIndex].slice(0, 3) + " " + identity.year });
    cursor = addDays(end, 1);
  }
  const parts = type === "weekly" ? Array.from({ length: elapsed + 1 }, (_, i) => {
    const day = addDays(range.start, i);
    return { start: day, end: day, label: day.slice(8) + "/" + day.slice(5, 7) };
  }) : type === "monthly" ? splitReportingWeeks(range, settings).map(part => ({
    ...part, label: part.start.slice(8) + "/" + part.start.slice(5, 7) + "–" + part.end.slice(8) + "/" + part.end.slice(5, 7),
  })) : months;
  return { type, range, previous, parts, months, partial: range.end < full.end,
    label: formatReportingRange(range), previousLabel: formatReportingRange(previous) };
}

function serviceKind(row) {
  const type = clean(row.serviceType) || (row.type === "sunday-service" ? "sunday" :
    row.type === "mid-week-service" ? "midweek" : row.type === "special-service" ? "special" : "unknown");
  return ["sunday","midweek","special"].includes(type) ? type : "unknown";
}

// Midweek services on different days are distinct recurring services. Use
// the saved service date (UTC calendar day), not the device's time zone.
const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export function serviceGroup(row) {
  const type = ["sunday", "midweek", "special", "unknown"].includes(row.type) ? row.type : serviceKind(row);
  if (type !== "sunday" && row.serviceFormId && row.serviceFormName) return type + ":form:" + row.serviceFormId;
  const day = new Date(dateKey(row.date) + "T00:00:00Z").getUTCDay();
  return type === "midweek" && Number.isInteger(day) ? "midweek:" + day : type;
}
export function serviceName(group, row) {
  if (group.includes(":form:")) return clean(row?.serviceFormName) || "Named service";
  if (group.startsWith("midweek:")) return weekdays[Number(group.split(":")[1])] + " midweek service";
  return { all: "All services", sunday: "Sunday service", midweek: "All midweek services",
    special: "Special service", unknown: "Other service" }[group] || "Other service";
}
// Pick the latest saved name for a reusable form in filter options. Older
// service rows retain the name they were recorded with.
function latestServiceRows(rows) {
  const latest = new Map();
  for (const row of rows) {
    const key = serviceGroup(row);
    if (!latest.has(key) || row.date >= latest.get(key).date) latest.set(key, row);
  }
  return latest;
}
export function serviceFilterOptions(dataset) {
  const latest = latestServiceRows([...dataset.events, ...dataset.groups]);
  const named = type => [...latest.keys()].filter(key => key.startsWith(type + ":form:"))
    .sort((a,b) => serviceName(a, latest.get(a)).localeCompare(serviceName(b, latest.get(b))));
  return ["all", "sunday", "midweek", ...[1,2,3,4,5,6,0].map(day => "midweek:" + day)
    .filter(key => latest.has(key)), ...named("midweek"), "special", ...named("special"),
    ...(latest.has("unknown") ? ["unknown"] : [])]
    .map(id => ({ id, label: serviceName(id, latest.get(id)) }));
}
function serviceMatches(row, kind) {
  return kind === "all" || row.type === kind || serviceGroup(row) === kind;
}

function serviceLines(record) {
  const date = dated(record);
  // The saved collection snapshot is authoritative even if its account has
  // since been renamed or archived. Ignore its individual wallet allocations.
  if (Array.isArray(record.collections)) return record.collections.map(c => ({
    date, type: "income", label: clean(c.accountName) || clean(c.collectionName) || "Unclassified income",
    key: c.accountItemId ? "account:" + c.accountItemId : "label:" + (clean(c.accountName) || clean(c.collectionName) || "Unclassified income"),
    amount: cents(c.amount ?? 0),
  }));
  const sunday = serviceKind(record) === "sunday";
  return [["offering", sunday ? "Sunday Service Offering" : "Other Services & Events"],
    ["childrenOffering", "Children's Offering"], ["contributions", "Contributions"], ["tithe", "Tithes"]]
    .map(([key, label]) => ({ date, type: "income", label, key: "legacy:" + label, amount: cents(record[key] ?? 0) }));
}

function recordLine(record, type) {
  const label = clean(record[type + "Type"]) || clean(record.description) || "Unclassified";
  return { date: dated(record), type, label,
    key: record.accountItemId ? "account:" + record.accountItemId : "label:" + label, amount: cents(record.amount) };
}

/** Resolve only unlinked historical labels against an unambiguous recorded
 * account identity. Do not merge real account IDs or edit saved collections.
 * Sunday Service Offering is the known legacy Sunday offering label. */
function incomeDisplayRows(rows) {
  const normalize = label => label.trim().toLowerCase().replace(/\s+/g, " ");
  const canonical = label => {
    const name = normalize(label);
    return name === "sunday service offering" ? "sunday service" : name;
  };
  const identities = new Map();
  const latest = new Map();
  for (const row of rows.filter(r => r.type === "income" && r.key.startsWith("account:"))
    .sort((a,b) => a.date.localeCompare(b.date))) {
    const name = canonical(row.label);
    const ids = identities.get(name) || new Set();
    ids.add(row.key);
    identities.set(name, ids);
    latest.set(row.key, row.label);
  }
  return rows.map(row => {
    if (row.type !== "income" || row.key.startsWith("account:")) return row;
    const name = canonical(row.label);
    const ids = identities.get(name);
    if (ids?.size === 1) {
      const key = [...ids][0];
      return { ...row, key, label: latest.get(key) };
    }
    // With no recorded identity, retain the historical source label. With
    // multiple candidates, never guess which configured account was used.
    return row;
  });
}

function summarize(rows) {
  const income = sum(rows.filter(r => r.type === "income"), "amount");
  const expense = sum(rows.filter(r => r.type === "expense"), "amount");
  return { income: money(income), expense: money(expense), surplus: money(income - expense) };
}

function breakdown(rows, type) {
  const groups = new Map();
  for (const row of rows.filter(r => r.type === type && r.amount > 0).sort((a, b) => a.date.localeCompare(b.date))) {
    const group = groups.get(row.key) || { id: row.key, label: row.label, amount: 0 };
    group.label = row.label; // Most recent recorded label within this period.
    group.amount += row.amount;
    groups.set(row.key, group);
  }
  const all = [...groups.values()];
  const total = sum(all, "amount");
  return all.sort((a,b) => b.amount - a.amount || a.label.localeCompare(b.label))
    .map(row => ({ ...row, amount: money(row.amount), share: percentage(row.amount, total) }));
}

/** Build the same expense basis as 09G3 accounts: incurred assessment charges
 * are expenditure; their cash settlements are not a second expense. */
export function financialAnalytics(data, period) {
  const accounting = assessmentAccounting({
    charges: data.assessment_charges, obligations: data.outstanding_obligations,
    payments: data.obligation_payments, expenses: data.expenses, ledger: data.unified_ledger,
  });
  const rows = [
    ...data["service-records"].flatMap(serviceLines),
    ...data.incomes.map(r => recordLine(r, "income")),
    ...accounting.ordinaryExpenses.map(r => recordLine(r, "expense")),
    ...accounting.charges.map(r => ({
      date: r.incurredDate, type: "expense", key: "assessment:" + JSON.stringify([r.assessmentId, r.rateBps, r.name]),
      label: assessmentLabel(r), amount: cents(r.amount), assessment: true,
    })),
  ];
  const current = rows.filter(r => containsDate(period.range, r.date));
  const collectionsByService = ["sunday", "midweek", "special", "unknown"].map(type => {
    const records = data["service-records"].filter(row =>
      serviceKind(row) === type && containsDate(period.range, row.date));
    return { type, amount: money(sum(records.flatMap(serviceLines), "amount")) };
  });
  const byDay = new Map();
  const periodServices = data["service-records"].filter(r => containsDate(period.range, r.date));
  const namesByDay = latestServiceRows(periodServices);
  for (const record of periodServices) {
    const key = serviceGroup({ ...record, type: serviceKind(record) });
    byDay.set(key, (byDay.get(key) || 0) + sum(serviceLines(record), "amount"));
  }
  const collectionTotal = money(collectionsByService.reduce((n,row) => n + Math.round(row.amount*100),0));
  // Wallets are live balances, not the historical surplus or a period-end
  // balance. A missing or invalid balance must not be presented as zero.
  const walletRows = (data.wallets ?? []).map(row => {
    const value = row.currentBalance ?? row.value ?? row.balance;
    const amount = value == null || value === "" ? null : Number(value);
    return { id: row.id, name: clean(row.name) || "Unnamed wallet",
      amount: Number.isFinite(amount) ? amount : null };
  });
  const walletBalance = data.wallets && walletRows.every(row => row.amount !== null)
    ? money(walletRows.reduce((n,row) => n + Math.round(row.amount * 100),0)) : null;
  const previous = summarize(rows.filter(r => containsDate(period.previous, r.date)));
  const assessment = assessmentPeriodSummary(accounting, period.range.start, period.range.end);
  const totals = summarize(current);
  const ordinaryExpense = money(sum(current.filter(r => r.type === "expense" && !r.assessment), "amount"));
  const bridge = cashBridge(totals.income, ordinaryExpense, assessment.charged, assessment.paid);
  const owed = obligationsAtDate(data.outstanding_obligations, data.obligation_payments, period.range.end);
  const expected = receivablesAtDate(data.outstanding_receivables, data.receivable_receipts, period.range.end);
  const receiptTotal = list => money(list.filter(r => containsDate(period.range, r.date)).reduce((n,r) => n + cents(r.amount), 0));
  return {
    ...totals, previous, cashMovement: bridge.cashMovement,
    collectionTotal, collectionsByService: collectionsByService.map(row => ({
      ...row, share: percentage(row.amount, collectionTotal),
    })),
    collectionServiceDays: [...byDay].map(([id,amount]) => ({
      id, label: serviceName(id, namesByDay.get(id)), amount: money(amount), share: percentage(money(amount), collectionTotal),
    })).sort((a,b) => b.amount-a.amount || a.label.localeCompare(b.label)),
    walletRows, walletBalance, expenseShare: percentage(totals.expense, totals.income),
    incomeSources: breakdown(incomeDisplayRows(rows).filter(r => containsDate(period.range, r.date)), "income"), expenseSources: breakdown(current, "expense"),
    trend: period.parts.map(part => ({ ...part, ...summarize(current.filter(r => containsDate(part, r.date))) })),
    assessment,
    obligations: owed === null ? null : { count: owed.length, balance: money(owed.reduce((n,r) => n + cents(r.balance), 0)),
      settled: receiptTotal(data.obligation_payments) },
    pledges: expected === null ? null : { count: expected.length, balance: money(expected.reduce((n,r) => n + cents(r.balance), 0)),
      settled: receiptTotal(data.receivable_receipts) },
    budget: budgetComparison(data["budget-items"], period, totals),
  };
}

// Match Budget Management's month-based projections, including per-account
// overrides (replace the annual projection for that month, not add to it).
// Compare against *all* financial actuals so unbudgeted costs remain visible.
function monthlyBudget(rows, year, monthIndex) {
  const month = MONTHS[monthIndex];
  const yearRows = rows.filter(r => String(r.year) === String(year));
  const planned = new Map();
  const key = r => JSON.stringify([r.categoryType || "expense", r.itemKey || r.id]);
  for (const r of yearRows.filter(r => (r.budgetFor || "year") === "year")) {
    const dateMonth = dateKey(r.specificDate).slice(5,7);
    const occurs = r.occurrenceMonths?.length ? r.occurrenceMonths.includes(month)
      : r.whenType === "full-year" || (r.whenType === "single-month" && r.singleMonth === month)
        || (r.whenType === "multiple-months" && r.multipleMonths?.includes(month))
        || (r.whenType === "specific-date" && Number(dateMonth) === monthIndex + 1);
    if (!occurs) continue;
    const annual = Number(r.annualAmount) || Number(r.budgetAmount) || Number(r.proposedAmount) || 0;
    const amount = r.monthlyProjectionMap && Object.hasOwn(r.monthlyProjectionMap, month)
      ? Number(r.monthlyProjectionMap[month]) || 0
      : r.whenType === "full-year" ? annual / 12
      : r.whenType === "single-month" ? (r.singleMonth === month ? annual : 0)
      : r.whenType === "specific-date" ? (Number(dateMonth) === monthIndex + 1 ? annual : 0)
      : r.whenType === "multiple-months" && r.multipleMonths?.includes(month) ? annual / r.multipleMonths.length : 0;
    planned.set(key(r), { type: r.categoryType || "expense", amount });
  }
  for (const r of yearRows.filter(r => r.budgetFor === "month" && r.month === month)) {
    planned.set(key(r), { type: r.categoryType || "expense",
      amount: Number(r.monthlyOverrideValue) || Number(r.monthlyAmount) || Number(r.budgetAmount) || 0 });
  }
  return [...planned.values()];
}

export function budgetComparison(rows, period, actuals) {
  if (period.type === "weekly") return null; // No weekly budgets are configured.
  const monthPlans = period.months.map(m => monthlyBudget(rows, m.year, m.monthIndex));
  const planned = monthPlans.flat();
  if (!planned.length) return null;
  const totals = {};
  for (const type of ["income", "expense"]) {
    const entries = planned.filter(r => r.type === type);
    // Round only after aggregating the month-based projections, e.g. annual/12.
    const budget = entries.length ? Math.round(sum(entries, "amount") * 100) / 100 : null;
    totals[type] = { budget, actual: actuals[type], monthsBudgeted: monthPlans.filter(p => p.some(r => r.type === type)).length, months: monthPlans.length,
      used: budget !== null ? percentage(actuals[type], budget) : null,
      variance: budget === null ? null : Math.round((type === "income" ? actuals[type] - budget : budget - actuals[type]) * 100) / 100 };
  }
  return totals;
}

const sessionId = (date, type, number) => "session_" + date + "_" + type + "_" + number;
function serviceIdentity(record, sessions) {
  const date = dateKey(record.date);
  const number = String(record.serviceNumber || "1");
  let type = serviceKind(record);
  // Match the existing service register's historical weekday correction.
  const weekday = new Date(date + "T00:00:00Z").getUTCDay();
  if (type === "sunday" && weekday >= 1 && weekday <= 5 &&
      sessions.has(sessionId(date, "midweek", number)) && !sessions.has(sessionId(date, "sunday", number))) type = "midweek";
  return { date, type, number, id: sessionId(date, type, number) };
}

function finalizedSession(session) {
  if (session.schema !== 2 || session.status !== "closed") return null;
  const date = dateKey(session.date), type = session.type, number = String(session.number);
  if (!date || !["sunday", "midweek", "special"].includes(type) ||
      !["1", "2", "3", "4", "5"].includes(number) || session.id !== sessionId(date, type, number) ||
      !Array.isArray(session.presentMemberIds) || !Array.isArray(session.rosterIds)) return null;
  const present = new Set(session.presentMemberIds), roster = new Set(session.rosterIds);
  const visitors = headcount(session.adultVisitorCount), children = headcount(session.childrenCount);
  if (visitors === null || children === null || present.size !== session.presentMemberIds.length ||
      [...present].some(id => !roster.has(id))) return null;
  const adults = present.size + visitors, total = adults + children;
  const b = session.adultSexBreakdown;
  let sex = null;
  if (b && Array.isArray(b.maleMemberIds) && Array.isArray(b.femaleMemberIds)) {
    const maleVisitors = headcount(b.maleVisitors), femaleVisitors = headcount(b.femaleVisitors), unknownVisitors = headcount(b.unclassifiedVisitors);
    const classified = [...b.maleMemberIds, ...b.femaleMemberIds];
    if (!([maleVisitors, femaleVisitors, unknownVisitors].includes(null)) &&
        maleVisitors + femaleVisitors + unknownVisitors === visitors &&
        new Set(classified).size === classified.length && classified.every(id => present.has(id))) {
      const male = b.maleMemberIds.length + maleVisitors, female = b.femaleMemberIds.length + femaleVisitors;
      sex = { male, female, unknown: adults - male - female };
    }
  }
  const extras = Array.isArray(session.attendanceFields) && Array.isArray(session.attendanceCounts)
    ? session.attendanceFields.filter(f => f && clean(f.id) && clean(f.name)).map(f => {
      const index = session.attendanceFields.findIndex(field => field?.id === f.id);
      return { id: f.id, name: f.name, value: headcount(session.attendanceCounts[index]),
        // Preserve historic nonzero counts without adding empty legacy cells.
        legacySex: !!session.attendancePlan && f.id.endsWith("_unclassified") && f.name.endsWith(" · Sex not recorded") };
    }) : [];
  if (session.attendancePlan) {
    for (const section of reportSections(session)) {
      if (!section.core && (section.sex || section.rows.length > 1 || section.rows[0]?.id !== section.id)) {
        extras.push({ id: section.id, name: section.name, value: section.total });
      }
      if (section.rows.length > 1 && section.sex) {
        for (const row of section.rows) extras.push({
          id: row.id, name: `${section.core ? "Attendance" : section.name} · ${row.label}`, value: row.total,
        });
      }
    }
  }
  return { id: session.id, date, type, number, adults, children, total, sex, extras,
    visitors: session.manualHeadcount ? null : visitors,
    // Manual headcounts are not roster participation or unique members.
    marked: session.manualHeadcount ? null : { present, roster }, legacy: false };
}

/**
 * One service identity = one headcount. A service may have several
 * financial submissions, but its attendance must never be counted twice.
 * Open sessions and ambiguous old entries are excluded from finalized figures.
 */
export function attendanceDataset(sessions, records) {
  const allSessions = new Map(sessions.filter(s => s.schema === 2).map(s => [s.id, s]));
  const events = new Map();
  const excluded = [];
  for (const s of allSessions.values()) {
    const event = finalizedSession(s);
    if (event) events.set(event.id, event);
    else excluded.push({ date: dateKey(s.date), type: s.type, number: s.number, reason: s.status === "open" ? "provisional" : "invalid" });
  }
  const groups = new Map();
  for (const record of records) {
    const identity = serviceIdentity(record, allSessions);
    if (!identity.date) continue;
    const expected = identity.id;
    // Never attach a financial entry to an unrelated session, even if an
    // explicit legacy link accidentally points to another date or service.
    const linked = record.attendanceSessionId;
    const id = linked && linked !== expected ? "unmatched:" + expected : expected;
    const group = groups.get(id) || { id, ...identity, records: [], mismatched: id !== expected };
    group.id = id;
    group.records.push(record);
    groups.set(id, group);
  }
  for (const group of groups.values()) {
    if (allSessions.has(group.id) && !group.mismatched) continue;
    if (group.mismatched || group.records.some(r => r.attendanceSessionId)) {
      excluded.push({ date: group.date, type: group.type, number: group.number, reason: "missing" });
      continue;
    }
    // Pre-session records may carry complete recorded counts. Retain those
    // only when all copies agree; never infer a missing total from zero.
    const counts = group.records.map(r => {
      if (String(r.attendanceStatus || "").toLowerCase() === "provisional") return null;
      const adults = headcount(r.numberAdults), children = headcount(r.numberChildren);
      const total = headcount(r.totalAttendance);
      return adults === null || children === null || (total !== null && total !== adults + children)
        ? null : { adults, children, total: adults + children };
    });
    if (counts[0] && counts.every(c => c && c.adults === counts[0].adults && c.children === counts[0].children)) {
      events.set(group.id, { id: group.id, date: group.date, type: group.type, number: group.number,
        ...counts[0], sex: historicalSex(group.records, counts[0].adults), extras: [], marked: null, legacy: true });
    } else excluded.push({ date: group.date, type: group.type, number: group.number, reason: "missing" });
  }
  // A financial record names the service; the attendance register continues
  // to use the existing date/type/number identity. Never infer a name from
  // a conflicting or mismatched historical link.
  for (const group of groups.values()) {
    if (group.mismatched) continue;
    const named = group.records.filter(r => r.serviceFormId && r.serviceFormName);
    if (!named.length || !named.every(r => r.serviceFormId === named[0].serviceFormId)) continue;
    const snapshot = named[0];
    const metadata = { serviceFormId: snapshot.serviceFormId, serviceFormName: snapshot.serviceFormName };
    if (named.every(r => r.eventName === snapshot.eventName)) metadata.eventName = snapshot.eventName || "";
    Object.assign(group, metadata);
    if (events.has(group.id)) Object.assign(events.get(group.id), metadata);
  }
  return { events: [...events.values()], groups: [...groups.values()], excluded };
}

/**
 * An older service may have its own saved adult breakdown. All copies must
 * agree and reconcile to the recorded adults; a missing or conflicting
 * snapshot is unclassified, never reconstructed from today's member list.
 */
function historicalSex(records, adults) {
  const values = records.map(record => {
    const b = record.adultBreakdown;
    if (!b) return null;
    const male = headcount(b.male), female = headcount(b.female);
    const unknown = headcount(b.unclassified);
    return [male, female, unknown].includes(null) || male + female + unknown !== adults
      ? null : { male, female, unknown };
  });
  const first = values[0];
  return first && values.every(v => v && v.male === first.male &&
    v.female === first.female && v.unknown === first.unknown) ? first : null;
}

const chronological = (a,b) => a.date.localeCompare(b.date) ||
  a.type.localeCompare(b.type) || Number(a.number) - Number(b.number) ||
  a.id.localeCompare(b.id);

/**
 * Compare recurring services within the selected period: same weekday,
 * service type and number. Count distinct service numbers from all known
 * records, even if another service on that day has no finalized attendance.
 */
export function serviceComparisons(events, knownServices = events) {
  const previousByKind = new Map();
  const dateTypes = new Map();
  for (const event of knownServices) {
    if (!event.date || !event.type || event.number == null) continue;
    const dayKey = JSON.stringify([event.date,event.type]);
    const numbers = dateTypes.get(dayKey) || new Set();
    numbers.add(String(event.number));
    dateTypes.set(dayKey,numbers);
  }
  return [...events].sort(chronological).map(event => {
    const key = JSON.stringify([serviceGroup(event), String(event.number)]);
    const previous = previousByKind.get(key) || null;
    const showServiceNumber = (dateTypes.get(JSON.stringify([event.date,event.type]))?.size || 0) > 1;
    const current = { ...event, extras: event.extras?.filter(f => !f.legacySex || f.value > 0) ?? [], previous, showServiceNumber,
      attendanceChange: previous ? event.total - previous.total : null,
      collectionsChange: previous && event.collections != null && previous.collections != null
        ? money(cents(event.collections) - cents(previous.collections)) : null };
    previousByKind.set(key, {
      date: event.date, type: event.type, number: event.number, showServiceNumber, total: event.total,
      serviceFormId: event.serviceFormId, serviceFormName: event.serviceFormName, eventName: event.eventName,
      adults: event.adults, children: event.children, sex: event.sex,
      collections: event.collections ?? null,
    });
    return current;
  });
}

function knownServiceIdentities(dataset) {
  return [...dataset.events, ...dataset.groups, ...dataset.excluded];
}

/** Use an ordinal calendar date in comparison headings, without timezone drift. */
export function ordinalServiceDate(key) {
  const date = dateKey(key);
  if (!date) return "";
  const day = Number(date.slice(8));
  const suffix = day >= 11 && day <= 13 ? "th" : ({1:"st",2:"nd",3:"rd"}[day % 10] || "th");
  return day + suffix + " " + MONTHS[Number(date.slice(5,7))-1] + " " + date.slice(0,4);
}

// Collection names are distinct from linked income accounts. Keep the
// original field identity so carded and non-carded tithe remain separate
// even when they post to the same account. A single service may have
// multiple financial submissions; amounts are summed once per field.
function collectionLines(records) {
  return records.flatMap(record => Array.isArray(record.collections)
    ? record.collections.filter(c=>c.amount!=null&&c.amount!=="").map(c => ({
      date: dated(record), type: "income", label: clean(c.collectionName) || clean(c.accountName) || "Unclassified collection",
      key: c.fieldId ? "field:" + c.fieldId : "label:" + (clean(c.collectionName) || clean(c.accountName) || "Unclassified collection"),
      amount: cents(c.amount ?? 0),
    }))
    : serviceLines(record).filter(line => {
      // A historical field absent from the record is not an observed zero.
      const keys = ["offering", "childrenOffering", "contributions", "tithe"];
      return keys.some(key => {
        const label = key === "offering" ? (serviceKind(record) === "sunday" ? "Sunday Service Offering" : "Other Services & Events") :
          key === "childrenOffering" ? "Children's Offering" : key === "tithe" ? "Tithes" : "Contributions";
        return line.key === "legacy:" + label && record[key] != null && record[key] !== "";
      });
    }));
}

/** Available saved collection fields in the selected period, including
 * explicitly recorded zeros. Archived or renamed fields keep their identity. */
export function givingCollectionOptions(dataset, period, kind) {
  const labels = new Map();
  for (const group of dataset.groups.filter(eventFilter(period,kind)).sort((a,b)=>a.date.localeCompare(b.date))) {
    for (const line of collectionLines(group.records)) labels.set(line.key,line.label);
  }
  return [...labels].map(([id,label])=>({id,label})).sort((a,b)=>a.label.localeCompare(b.label));
}

const eventFilter = (period, kind) => row => containsDate(period.range, row.date) && serviceMatches(row, kind);
function attendanceTotals(events) {
  return { total: sum(events, "total"), adults: sum(events, "adults"), children: sum(events, "children"),
    services: events.length, average: events.length ? sum(events, "total") / events.length : null };
}

export function congregationAnalytics(dataset, members, period, kind = "all") {
  const events = dataset.events.filter(eventFilter(period, kind));
  const totals = attendanceTotals(events);
  const previous = attendanceTotals(dataset.events.filter(eventFilter({ range: period.previous }, kind)));
  const male = events.reduce((n,e) => n + (e.sex?.male ?? 0), 0);
  const female = events.reduce((n,e) => n + (e.sex?.female ?? 0), 0);
  const extras = new Map();
  for (const e of [...events].sort((a,b) => a.date.localeCompare(b.date))) {
    const seen = new Set();
    for (const field of e.extras) {
      if (seen.has(field.id)) continue;
      seen.add(field.id);
      const r = extras.get(field.id) || { id: field.id, name: field.name, count: 0, captured: 0, configured: 0, denominator: 0, withinAttendance: true };
      r.name = field.name;
      r.legacySex = field.legacySex;
      r.configured++;
      if (field.value !== null) {
        r.count += field.value; r.captured++; r.denominator += e.total;
        if (field.value > e.total) r.withinAttendance = false;
      }
      extras.set(field.id, r);
    }
  }
  const markedSessions = events.filter(e => e.marked && e.marked.roster.size > 0);
  const marked = new Set(markedSessions.flatMap(e => [...e.marked.present]));
  const rosterMarks = markedSessions.reduce((n,e) => n + e.marked.roster.size,0);
  const presentMarks = markedSessions.reduce((n,e) => n + e.marked.present.size,0);
  const active = members.filter(m => (m.status || "active") === "active");
  const registered = members.filter(m => containsDate(period.range, m.createdAt));
  return {
    ...totals, previous,
    visitors: events.some(e=>e.visitors!=null) ? events.reduce((n,e)=>n+(e.visitors??0),0) : null,
    visitorServices: events.filter(e=>e.visitors!=null).length,
    serviceDetails: serviceComparisons(events, knownServiceIdentities(dataset)), male, female, unknownAdults: totals.adults - male - female,
    sexServices: events.filter(e => e.sex).length, legacy: events.filter(e => e.legacy).length,
    excluded: dataset.excluded.filter(eventFilter(period, kind)),
    membership: { active: active.length, inactive: members.length - active.length, registered: registered.length,
      male: active.filter(m => m.sex === "male").length, female: active.filter(m => m.sex === "female").length,
      unknown: active.filter(m => !["male", "female"].includes(m.sex)).length,
      withoutDate: members.filter(m => !dateKey(m.createdAt)).length },
    participation: { unique: marked.size, sessions: markedSessions.length, rate: percentage(presentMarks, rosterMarks),
      presentMarks, rosterMarks },
    extras: [...extras.values()].filter(r => !r.legacySex || r.count > 0).map(r => ({ ...r,
      share: r.withinAttendance ? percentage(r.count, r.denominator) : null })),
    trend: period.parts.map(part => ({ ...part, ...attendanceTotals(events.filter(e => containsDate(part, e.date))),
      registered: registered.filter(m => containsDate(part,m.createdAt)).length })),
    serviceTypes: [...new Set(events.map(serviceGroup))].sort().map(id => ({
      id, type: id.split(":")[0], label: serviceName(id, latestServiceRows(events).get(id)),
      ...attendanceTotals(events.filter(e => serviceGroup(e) === id)),
    })),
  };
}

function matchedGiving(dataset, range, kind, collection = "all") {
  const events = new Map(dataset.events.map(e => [e.id, e]));
  const groups = dataset.groups.filter(eventFilter({range}, kind));
  const paired = [];
  let unpairedCollections = 0, totalCollections = 0, applicable = 0;
  for (const group of groups) {
    const allLines = collectionLines(group.records);
    const selected = collection === "all" ? allLines : allLines.filter(line=>line.key===collection);
    if (!selected.length) continue;
    applicable++;
    const amount = collection === "all" ? sum(group.records.flatMap(serviceLines),"amount") : sum(selected,"amount");
    totalCollections += amount;
    const event = events.get(group.id);
    if (!event || group.mismatched) { unpairedCollections += amount; continue; }
    paired.push({ ...event, collections: amount, collectionSources: breakdown(selected, "income") });
  }
  const totals = attendanceTotals(paired);
  const collected = sum(paired, "collections");
  // Ratio of sums, not the mean of service ratios. A zero headcount
  // cannot provide a meaningful per-person denominator.
  const positive = paired.filter(e => e.total > 0);
  const denominator = sum(positive, "total");
  return { ...totals, paired, collections: money(collected), totalCollections: money(totalCollections),
    perAttendee: denominator > 0 ? money(sum(positive, "collections")) / denominator : null,
    averageCollections: paired.length ? money(collected) / paired.length : null,
    unpairedCollections: money(unpairedCollections), unpairedServices: applicable - paired.length, collectionRecordedServices: applicable,
    attendanceOnly: dataset.events.filter(eventFilter({range},kind)).filter(e => !paired.some(p => p.id === e.id)).length };
}

export function givingAnalytics(dataset, period, kind = "all", collection = "all") {
  const current = matchedGiving(dataset, period.range, kind, collection);
  const previous = matchedGiving(dataset, period.previous, kind, collection);
  const paired = serviceComparisons(current.paired.map(e => ({
    ...e, collections: money(e.collections), perAttendee: e.total > 0 ? money(e.collections)/e.total : null,
  })), knownServiceIdentities(dataset));
  return { ...current, previous, serviceDetails: paired,
    trend: period.parts.map(part => {
      const group = current.paired.filter(e=>containsDate(part,e.date));
      return { ...part, ...attendanceTotals(group), collections: money(sum(group,"collections")) };
    }),
    paired: [...paired].sort((a,b) => b.date.localeCompare(a.date) || a.number.localeCompare(b.number) || a.type.localeCompare(b.type)),
  };
}


/**
 * Overview is the current reporting month's summary, using the same
 * accounting and confirmed attendance calculations as Analytics. Wallets
 * are live balances; recent services may predate the reporting month.
 */
export function parishOverview(data, period) {
  const finance = financialAnalytics(data, period);
  const dataset = attendanceDataset(data.attendanceRecords, data["service-records"]);
  const attendance = congregationAnalytics(dataset, data.members, period);
  const recent = dataset.events.filter(event => event.date <= period.range.end)
    .sort((a,b) => chronological(b,a)).slice(0,5);
  const paired = recent.length ? matchedGiving(dataset, {
    start: recent.at(-1).date, end: period.range.end,
  }, "all").paired : [];
  const amounts = new Map(paired.map(event => [event.id,money(event.collections)]));
  const recentServices = serviceComparisons(recent.map(event => ({
    ...event, collections: amounts.get(event.id) ?? null,
  })), knownServiceIdentities(dataset)).reverse();
  return { finance, attendance, recentServices };
}
