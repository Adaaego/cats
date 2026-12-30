import { formatDisplayDate, formatCurrency } from "./displayFormats";
/**
 * Normalize significant, recorded audit events and member registrations.
 * Historical audit values come only from the original event; linked records
 * are contextual information, never a substitute for historical amounts.
 */
export const AUDIT_AREAS = [
  "Service records", "Income & expenses", "Wallets", "Outstanding funds",
  "Assessments", "Attendance", "Members", "Configuration", "Other",
];

const DAY = 86400000;
const zone = "Africa/Accra";
const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: zone, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
});
export const text = value => typeof value === "string" ? value.trim() : "";
const first = (...values) => values.map(text).find(Boolean) || "";
const valueOrDash = value => value == null || value === "" ? "—" : String(value);
const title = value => text(value).replace(/[_-]/g, " ").replace(/^./, c => c.toUpperCase());
const numeric = value => typeof value === "number" && Number.isFinite(value);
export const money = value => numeric(value) ? formatCurrency(value) : "—";

// Ghana calendar days use UTC. Use the recorded timestamp of the action,
// not the accounting date, for the register's range and sort order.
export function dayKey(value = new Date()) {
  return value.toISOString().slice(0, 10);
}

export function rangeBounds(from, to) {
  const day = value => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
    const millis = Date.parse(value + "T00:00:00Z");
    return Number.isFinite(millis) && dayKey(new Date(millis)) === value ? millis : NaN;
  };
  const start = day(from), last = day(to);
  if (!Number.isFinite(start) || !Number.isFinite(last) || start > last ||
      last > day(dayKey()) || last - start >= 366 * DAY) {
    throw new Error("Choose a valid date range of up to 366 days, ending today or earlier.");
  }
  return { start, end: last + DAY };
}

export function defaultAuditRange(now = new Date()) {
  return { from: dayKey(new Date(now.getTime() - 29 * DAY)), to: dayKey(now) };
}

/** Firestore timestamps are the authoritative action time. Accept Date and
 * numeric milliseconds for tests, not a transaction-date string. */
export function actionMillis(value) {
  try {
    const millis = typeof value?.toMillis === "function" ? value.toMillis()
      : value instanceof Date ? value.getTime() : typeof value === "number" ? value : NaN;
    return Number.isFinite(millis) && Math.abs(millis) <= 8640000000000000 ? millis : null;
  } catch { return null; }
}

export const auditDate = millis => formatDisplayDate(millis, "Date not recorded");
export const auditTime = millis => millis == null ? "" : timeFormatter.format(millis);
const eventTime = (...values) => values.map(actionMillis).find(value => value !== null) ?? null;

// An actor name is only a saved name associated with that action. UID-only
// records remain searchable and identifiable without looking up other users.
function actor(name, uid) {
  const id = text(uid), saved = text(name);
  return {
    actor: saved && saved !== id ? saved : id === "system" ? "Automatic assessment"
      : id ? "Name not recorded" : "Not recorded",
    actorUid: id,
  };
}

function serviceName(record) {
  const kind = first(record.serviceType, record.type).toLowerCase();
  const date = first(record.date, record.serviceDate);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))
    ? new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", timeZone: zone }) : "";
  const label = first(record.eventName, record.serviceFormName) || (kind === "sunday" || kind === "sunday-service" ? "Sunday service"
    : kind === "midweek" || kind === "mid-week-service" || kind === "midweek-service"
      ? (record.serviceDay || day ? (record.serviceDay || day) + " midweek service" : "Midweek service")
      : first(record.eventName, kind === "special" || kind === "special-service" ? "Special service" : "", "Service"));
  const number = record.serviceNumber ?? record.number;
  return label + (number != null && String(number) !== "1" ? " " + number : "");
}

function entry({ id, source, time, area, action, record, who, evidence, reason, effectiveDate,
  changes = [], details = [], reference, summary, correction = false }) {
  return {
    id: source + ":" + id, source, time, area, action,
    record: text(record) || "Record", ...who, evidence, reason: text(reason),
    effectiveDate: text(effectiveDate), reference: text(reference) || String(id),
    summary: text(summary), changes, details, correction,
  };
}

const detail = (label, value) => ({ label, value: valueOrDash(value) });
const change = (label, before, after, format = valueOrDash) => ({
  label, before: format(before), after: format(after),
});
const moneyChange = (label, before, after) => change(label, before, after, money);
const validChanges = rows => rows.filter(row => row.before !== row.after);
const fundFields = [["Commitment", "amount"], ["Settled", "settled"], ["Waived", "waived"],
  ["Outstanding", "remaining"], ["Overpaid", "overpaid"]];
const fundChanges = (before, after) => validChanges(fundFields.map(([label,key]) =>
  moneyChange(label, before?.[key], after?.[key]))).concat(
  before?.status || after?.status ? [change("Status", title(before?.status), title(after?.status))] : []);

function walletChanges(rows = []) {
  return Array.isArray(rows) ? rows.flatMap(w => {
    const name = first(w.walletName, w.walletId, "Wallet");
    return validChanges([
      moneyChange(name + " · allocated amount", w.previousAllocation ?? w.amountBefore, w.newAllocation ?? w.amountAfter),
      moneyChange(name + " · balance", w.previousWalletBalance ?? w.before, w.newWalletBalance ?? w.after),
    ]);
  }) : [];
}

const correctionNames = {
  amend_commitment: "Commitment corrected",
  correct_settlement: "Settlement corrected",
  waive_remaining: "Outstanding balance waived",
  restore_waiver: "Waiver reinstated",
  assessment_generated: "Assessment generated",
  assessment_recalculated: "Assessment recalculated",
};

function normalizeAudit(row) {
  const common = {
    id: row.id, source: "audit_logs", time: eventTime(row.editedAt, row.timestamp, row.createdAt),
    who: actor(first(row.editedByName, row.editedBy, row.correctedBy), first(row.editedByUid, row.correctedByUid)),
    evidence: "Audit trail", reason: row.reason,
    details: numeric(row.revision) ? [detail("Revision", row.revision)] : [],
    correction: true,
  };
  if (row.action === "to-date-balances-saved") {
    const before = row.before || {};
    const after = row.after || {};
    const changes = [
      change("To-date reporting", before.enabled ? "Enabled" : "Disabled", after.enabled ? "Enabled" : "Disabled"),
      change("Historical start", before.startDate, after.startDate, formatDisplayDate),
      change("Last date included", before.throughDate, after.throughDate, formatDisplayDate),
      moneyChange("Historical income", (before.incomeCents || 0) / 100, (after.incomeCents || 0) / 100),
      moneyChange("Historical expenditure", (before.expenseCents || 0) / 100, (after.expenseCents || 0) / 100),
      ...(Array.isArray(row.changes) ? row.changes.map(r => moneyChange(
        first(r.name, r.accountItemId, "Account") + (r.type === "income" ? " · Income" : " · Expense"),
        r.beforeCents / 100, r.afterCents / 100)) : []),
    ].filter(r => r.before !== r.after);
    return entry({ ...common, area: "Configuration",
      action: after.enabled ? "To-date balances saved" : "To-date balances disabled",
      record: "To-date balances", reference: row.configurationId,
      effectiveDate: after.throughDate, correction: Boolean(before.startDate),
      changes, details: [...common.details, detail("Financial adjustment", "None")] });
  }
  if (row.action === "attendance-correction") {
    const changes = Array.isArray(row.changes) ? row.changes.map(c =>
      change(c.label, c.before, c.after)) : [];
    const marks = Array.isArray(row.memberChanges) ? row.memberChanges.map(c =>
      change("Member · " + first(c.name, "Name not recorded"),
        c.before ? "Present" : "Absent", c.after ? "Present" : "Absent")) : [];
    return entry({ ...common, area: "Attendance", action: "Attendance corrected",
      record: serviceName(row), reference: row.attendanceSessionId, effectiveDate: row.serviceDate,
      changes: validChanges([...changes, ...marks]),
      summary: valueOrDash(row.before?.total) + " → " + valueOrDash(row.after?.total) + " attending",
      details: [...common.details,
        ...(row.serviceRecordId ? [detail("Service record reference", row.serviceRecordId)] : []),
        detail("Financial adjustment", "None")] });
  }
  if (row.action === "service-record-correction") {
    const changes = [
      moneyChange("Total collections", row.previousTotal, row.newTotal),
      ...(Array.isArray(row.changes) ? row.changes.map(c => moneyChange(
        first(c.collectionName, c.accountName, "Collection") + (c.walletName ? " · " + c.walletName : ""),
        c.oldAmount, c.newAmount)) : []),
      ...walletChanges(row.walletAdjustments),
    ];
    if (!row.walletAdjustments) changes.push(moneyChange(
      first(row.walletName, "Wallet") + " · balance", row.previousWalletBalance, row.newWalletBalance));
    return entry({ ...common, area: "Service records", action: "Service record corrected",
      record: serviceName(row), reference: row.serviceRecordId, effectiveDate: row.serviceDate,
      changes: validChanges(changes), summary: money(row.previousTotal) + " → " + money(row.newTotal) });
  }
  if (row.action === "financial-transaction-correction") {
    const before = row.before || {}, after = row.after || {};
    const kind = row.kind === "expense" || row.sourceCollection === "expenses" ? "Expense" : "Income";
    return entry({ ...common, area: "Income & expenses", action: kind + " corrected",
      record: first(after.expenseType, after.incomeType, before.expenseType, before.incomeType, kind),
      reference: row.transactionId, effectiveDate: after.date,
      changes: validChanges([
        moneyChange("Amount", row.previousTotal ?? before.amount, row.newTotal ?? after.amount),
        change("Transaction date", before.date, after.date),
        change("Account", first(before.expenseType, before.incomeType), first(after.expenseType, after.incomeType)),
        change("Category", before.itemCategory, after.itemCategory),
        ...walletChanges(row.walletAdjustments),
      ]), summary: money(row.previousTotal ?? before.amount) + " → " + money(row.newTotal ?? after.amount) });
  }
  if (row.action === "wallet-transfer-correction") {
    return entry({ ...common, area: "Wallets", action: "Wallet transfer corrected",
      record: "Wallet transfer", reference: row.transferId,
      changes: validChanges([
        moneyChange("Transferred amount", row.before?.amount, row.after?.amount),
        moneyChange("Transfer charge", row.before?.charge, row.after?.charge),
        moneyChange("Source wallet balance", row.fromBalance?.before, row.fromBalance?.after),
        moneyChange("Destination wallet balance", row.toBalance?.before, row.toBalance?.after),
      ]), summary: money(row.before?.amount) + " → " + money(row.after?.amount) });
  }
  if (row.action === "outstanding-fund-correction") {
    const assessment = ["assessment_generated", "assessment_recalculated"].includes(row.actionType);
    const changes = fundChanges(row.before, row.after);
    if (row.actionType === "correct_settlement") changes.unshift(moneyChange(
      "Payment / receipt amount", row.settlementBefore, row.settlementAfter));
    if (assessment) changes.unshift(moneyChange("Eligible income", row.basisBefore, row.basisAfter));
    return entry({ ...common, area: assessment ? "Assessments" : "Outstanding funds",
      action: correctionNames[row.actionType] || "Outstanding funds changed",
      record: assessment ? "Assessment obligation" : row.direction === "pay" ? "Money to pay" : "Money to receive",
      reference: row.caseId, effectiveDate: row.settlementDate,
      correction: row.actionType !== "assessment_generated",
      summary: assessment ? money(row.before?.amount) + " → " + money(row.after?.amount)
        : money(row.before?.remaining) + " → " + money(row.after?.remaining) + " outstanding",
      changes: validChanges([...changes, ...walletChanges(row.wallets)]),
      details: [...common.details,
        ...(numeric(row.assessmentRateBps) ? [detail("Assessment rate", row.assessmentRateBps / 100 + "%")] : []),
        ...(row.settlementId ? [detail("Settlement reference", row.settlementId)] : [])],
    });
  }
  // A future event type remains visible but does not dump arbitrary raw
  // documents or sensitive internal fields to the browser export.
  return entry({ ...common, area: "Other", action: title(row.action) || "Audit event",
    record: "Audit event", correction: false, reference: row.id,
    summary: "See recorded reason and reference." });
}

function normalizeRevision(row) {
  const status = title(row.status);
  return entry({
    id: row.assessmentId + ":" + row.id, source: "assessment_revisions",
    time: eventTime(row.changedAt), area: "Assessments",
    action: row.revision === 1 ? "Assessment configured" : status === "Inactive" ? "Assessment paused" : "Assessment configuration revised",
    record: row.name, reference: row.assessmentId, who: actor(row.changedBy, row.changedByUid),
    evidence: "Audit trail", effectiveDate: row.effectiveFrom, reason: row.reason,
    summary: numeric(row.rateBps) ? row.rateBps / 100 + "% · " + title(row.frequency) : status,
    details: [detail("Revision", row.revision), detail("Rate", numeric(row.rateBps) ? row.rateBps / 100 + "%" : null),
      detail("Frequency", title(row.frequency)), detail("Income basis", ({
        all_income: "All income", categories: "Selected income categories", items: "Selected income items",
        all_except: "All income except selected items",
      })[row.basis] || title(row.basis)), detail("Status", status),
      ...(Array.isArray(row.selectedAccounts) && row.selectedAccounts.length ? [
        detail("Selected income accounts", row.selectedAccounts.map(a => first(a.name, a.id)).filter(Boolean).join(", ")),
      ] : []),
      ...(row.expenseAccount?.name ? [detail("Expense account", row.expenseAccount.name)] : []),
      ...(row.frequency === "weekly" && [0, 1].includes(row.weekStartsOn) ? [
        detail("Assessment week starts", row.weekStartsOn === 0 ? "Sunday" : "Monday"),
      ] : [])],
  });
}

function memberRegistration(row) {
  // The directory retains the creation timestamp, not the original name
  // or registrar in older records. Do not invent a historical editor.
  return entry({
    id: row.id, source: "members", time: eventTime(row.createdAt),
    area: "Members", action: "Member registered", record: first(row.fullName, "Member"),
    evidence: "Saved registration", who: actor("", ""), reference: row.id,
  });
}

export function isAssessmentEvent(log) {
  return log.action === "outstanding-fund-correction" &&
    ["assessment_generated", "assessment_recalculated"].includes(log.actionType);
}

/** Period dates from an audit event take precedence over its linked charge.
 * Older events do not store the dates. Explicitly identify the period as
 * linked context when it cannot be confirmed against the same revision. */
function assessmentContext(item, log, current, charge) {
  const snapshotStart = first(log.assessmentPeriodStart, log.periodStart);
  const snapshotEnd = first(log.assessmentPeriodEnd, log.periodEnd);
  const linked = charge || current;
  const stored = Boolean(snapshotStart && snapshotEnd);
  const start = stored ? snapshotStart : first(linked?.periodStart, linked?.assessmentPeriodStart);
  const end = stored ? snapshotEnd : first(linked?.periodEnd, linked?.assessmentPeriodEnd);
  const valid = start && end && start <= end &&
    formatDisplayDate(start, "") && formatDisplayDate(end, "");
  const sameRevision = numeric(log.calculationRevision) &&
    log.calculationRevision === (linked?.calculationRevision ?? linked?.assessmentCalculationRevision);
  const name = first(log.assessmentName, linked?.name, linked?.assessmentName);
  if (name) {
    item.record = (numeric(log.assessmentRateBps) ? log.assessmentRateBps / 100 + "% " : "") + name;
    if (!log.assessmentName) item.details.push(detail("Assessment name from linked record", name));
  } else if (numeric(log.assessmentRateBps)) {
    item.record = log.assessmentRateBps / 100 + "% assessment";
  }
  item.periodLabel = stored || sameRevision ? "Assessment period" : "Linked assessment period";
  item.period = valid ? formatDisplayDate(start) + (start === end ? "" : " – " + formatDisplayDate(end)) : "";
  if (!item.period) item.periodLabel = "Assessment period";
}

/**
 * Retain immutable audit events, assessment revisions and explicitly
 * requested member registrations only. Routine source transactions and
 * latest-state snapshots are not audit events and are not counted.
 */
export function buildAuditRegister(data, bounds) {
  const rows = name => Array.isArray(data[name]) ? data[name] : [];
  const lookup = name => new Map(rows(name).map(row => [row.id, row]));
  const obligations = lookup("outstanding_obligations");
  const pledges = lookup("outstanding_receivables");
  const transfers = lookup("wallet_transfers");
  const charges = lookup("assessment_charges");
  const result = rows("audit_logs").map(log => {
    const item = normalizeAudit(log);
    if (log.action === "outstanding-fund-correction") {
      const current = (log.direction === "pay" ? obligations : pledges).get(log.caseId);
      if (isAssessmentEvent(log)) {
        assessmentContext(item, log, current, charges.get(log.caseId));
      } else if (current?.description) {
        item.context = current.description;
        item.details.push(detail("Current commitment description", current.description));
      }
    } else if (log.action === "wallet-transfer-correction") {
      const current = transfers.get(log.transferId);
      if (current) {
        item.context = first(current.fromWalletName, "Source wallet") + " → " + first(current.toWalletName, "Destination wallet");
        item.details.push(detail("Current transfer route", item.context));
      }
    }
    return item;
  }).concat(rows("assessment_revisions").map(normalizeRevision),
    rows("members").map(memberRegistration));
  const unique = new Map();
  for (const row of result) {
    if (row.time !== null && row.time >= bounds.start && row.time < bounds.end) unique.set(row.id, row);
  }
  return [...unique.values()].sort((a, b) => b.time - a.time || a.id.localeCompare(b.id));
}

/** Search the displayed audit information, including the linked period. */
export function filterActivity(rows, { area = "all", search = "" } = {}) {
  const term = search.trim().toLocaleLowerCase("en-GH");
  return rows.filter(row =>
    (area === "all" || row.area === area) &&
    (!term || [row.actor, row.actorUid, row.action, row.area, row.record, row.context,
      row.reason, row.reference, row.effectiveDate, row.period, row.summary,
      ...row.changes.flatMap(c => [c.label, c.before, c.after]),
      ...row.details.map(d => d.value)].join(" ").toLocaleLowerCase("en-GH").includes(term)));
}

/** CSV cells use strings to preserve Ghana cedi amounts and references.
 * Prevent spreadsheet formulas from running for any parish-entered text. */
export function auditCsv(rows, parish, range) {
  const safe = value => {
    let cell = String(value ?? "");
    if (/^\s*[=+\-@\t\r]/.test(cell)) cell = "'" + cell;
    return '"' + cell.replace(/"/g, '""') + '"';
  };
  const matrix = [
    ["Parish", parish], ["Action dates", range.from, range.to], [],
    ["Recorded date and time (GMT)", "Area", "Action", "Record", "Recorded by", "Recorder UID", "Evidence",
      "Transaction / effective date", "Assessment period", "Reason", "Changes (before → after)", "Saved details", "Reference", "Event ID"],
    ...rows.map(row => [
      new Date(row.time).toISOString(), row.area, row.action, row.record, row.actor, row.actorUid, row.evidence,
      row.effectiveDate, row.periodLabel ? row.periodLabel + ": " + (row.period || "Not available") : "", row.reason, row.changes.map(c => c.label + ": " + c.before + " → " + c.after).join("; "),
      row.details.map(d => d.label + ": " + d.value).join("; "), row.reference, row.id,
    ]),
  ];
  return "\ufeff" + matrix.map(row => row.map(safe).join(",")).join("\r\n");
}
