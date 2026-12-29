import { formatDisplayDate, formatCurrency } from "./displayFormats";
/**
 * Read-only normalization of the records Emble already stores.
 * Audit events are evidence of a specific historical change; ordinary source
 * documents show their current saved state. Never turn the latter into a
 * fabricated old/new value or assign an editor who was not recorded.
 */
export const AUDIT_AREAS = [
    "Service records", "Income & expenses", "Wallets", "Outstanding funds",
    "Assessments", "Attendance", "Members", "Configuration", "Budget", "Other",
  ];
  
  export const CONFIGURATION_NAMES = {
    sundayOfferingForm: "Sunday collection form",
    midweekOfferingForm: "Midweek collection form",
    serviceHistory: "Service history columns",
    sundayAttendanceForm: "Sunday attendance form",
    otherAttendanceForm: "Other attendance form",
    reportingPeriods: "Reporting periods",
  };
  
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
    const label = kind === "sunday" || kind === "sunday-service" ? "Sunday service"
      : kind === "midweek" || kind === "mid-week-service" || kind === "midweek-service"
        ? (record.serviceDay || day ? (record.serviceDay || day) + " midweek service" : "Midweek service")
        : first(record.eventName, kind === "special" || kind === "special-service" ? "Special service" : "", "Service");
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
  const validChanges = rows => rows.filter(row => row.before !== "—" || row.after !== "—");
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
  
  const activity = (row, source, time, area, action, record, options = {}) =>
    entry({ id: row.id, source, time, area, action, record, evidence: "Saved record",
      who: actor(first(row.submittedByName, row.recordedBy), row.submittedByUid),
      effectiveDate: first(row.date, row.incurredDate, row.serviceDate), reference: row.id, ...options });
  
  function amountDetails(row, amount, label = "Current recorded amount") {
    return [detail(label, money(amount)), ...(row.description ? [detail("Description", row.description)] : []),
      ...(Array.isArray(row.walletAllocations) && row.walletAllocations.length
        ? row.walletAllocations.map(w => detail("Wallet · " + first(w.walletName, w.walletId, "Wallet"), money(w.amount)))
        : row.sourceWalletName || row.walletName ? [detail("Wallet", first(row.sourceWalletName, row.walletName))] : [])];
  }
  
  function normalActivity(row, source) {
    const time = eventTime(row.timestamp, row.createdAt);
    if (source === "service-records") {
      return activity(row, source, time, "Service records", "Service record submitted", serviceName(row),
        { summary: money(row.totalAmount), details: amountDetails(row, row.totalAmount, "Current total collections") });
    }
    if (source === "incomes" || source === "expenses") {
      const pay = source === "expenses";
      const settlement = pay ? row.obligationId : row.receivableId;
      return activity(row, source, time, settlement ? "Outstanding funds" : "Income & expenses",
        settlement ? (pay ? "Obligation payment recorded" : "Pledge receipt recorded") : pay ? "Expense recorded" : "Income recorded",
        first(row.description, row[pay ? "expenseType" : "incomeType"], pay ? "Expense" : "Income"), {
          // For standalone expenses the validated submission callable saves
          // the recorder's name in approvedBy. Settlement approvals are
          // separate from the recorded receipt and must not be substituted.
          who: actor(first(row.submittedByName, row.recordedBy,
            pay && !settlement && row.submittedByUid ? row.approvedBy : ""), row.submittedByUid),
          summary: money(row.amount), details: [
            ...amountDetails(row, row.amount),
            ...(row.approvedBy ? [detail("Approved by (as saved)", row.approvedBy)] : []),
            ...(settlement ? [detail("Commitment reference", settlement)] : []),
          ],
        });
    }
    if (source === "wallet_transfers") return activity(row, source, time, "Wallets", "Wallet transfer recorded",
      first(row.fromWalletName, "Source wallet") + " → " + first(row.toWalletName, "Destination wallet"), {
        summary: money(row.amount), details: [...amountDetails(row, row.amount),
          detail("Current transfer charge", money(row.charge)), detail("Note", row.note)],
      });
    if (source === "outstanding_obligations" || source === "outstanding_receivables") {
      const pay = source === "outstanding_obligations";
      return activity(row, source, eventTime(row.createdAt), "Outstanding funds",
        pay ? "Obligation recorded" : "Pledge recorded",
        first(row.description, pay ? "Obligation" : "Pledge"), {
          summary: money(row.amount), details: amountDetails(row, row.amount, "Current commitment amount"),
        });
    }
    if (source === "obligation_payments" || source === "receivable_receipts") {
      const pay = source === "obligation_payments";
      return activity(row, source, eventTime(row.createdAt, row.timestamp), "Outstanding funds",
        pay ? "Obligation payment recorded" : "Pledge receipt recorded",
        pay ? "Payment to settle an obligation" : "Receipt towards a pledge", {
          who: actor(first(row.recordedBy, row.receivedBy), row.submittedByUid),
          summary: money(row.amount), details: [...amountDetails(row, row.amount),
            detail("Commitment reference", pay ? row.obligationId : row.receivableId),
            ...(row.paidBy ? [detail("Paid by (as saved)", row.paidBy)] : [])],
        });
    }
    if (source === "attendanceRecords") {
      // The latest closure is stored, not every past opening/closing. Do not
      // attribute later changes to the person who originally started the session.
      return activity(row, source, eventTime(row.closedAt), "Attendance", "Attendance last closed", serviceName(row), {
        who: actor(row.closedByName, row.closedByUid),
        evidence: "Latest saved state", effectiveDate: row.date,
        summary: "Current status: " + (title(row.status) || "Not recorded"),
        details: [detail("Current status", title(row.status)),
          detail("Recording method", row.manualHeadcount ? "Manual headcount" : "Attendance register")],
      });
    }
    if (source === "members") return activity(row, source, eventTime(row.createdAt), "Members",
      "Member registered", first(row.fullName, "Member"), { details: [detail("Current status", title(row.status))] });
    if (source === "wallets") return activity(row, source, eventTime(row.createdAt), "Wallets",
      "Wallet created", first(row.name, "Wallet"), { summary: money(row.openingBalance),
        details: [detail("Opening balance (as saved)", money(row.openingBalance))] });
    return null;
  }
  
  function savedSettings(row, source) {
    const config = source === "configurations";
    const area = source === "budget-items" ? "Budget" : "Configuration";
    const name = config ? CONFIGURATION_NAMES[row.id] || "Configuration"
      : first(row.name, row.itemName, row.itemLabel, row.itemKey, "Record");
    const created = eventTime(row.createdAt), updated = eventTime(row.updatedAt);
    const output = [];
    if (!config && created !== null) output.push(activity(row, source, created, area,
      source === "budget-items" ? "Budget item created" : "Account created", name,
      { summary: "Current saved name / item", who: actor("", "") }));
    if (updated !== null && updated !== created) output.push(activity(row, source + ":latest", updated, area,
      config ? "Configuration last saved" : source === "budget-items" ? "Budget item last saved" : "Account last saved", name, {
        evidence: "Latest saved state", reference: row.id, who: actor("", ""),
        summary: numeric(row.revision) ? "Revision " + row.revision : "Latest saved update",
        details: numeric(row.revision) ? [detail("Current revision", row.revision)] : [],
      }));
    return output;
  }
  
  /**
   * Build the register once per bounded, server-confirmed query. Settlement
   * receipts and linked cash entries represent one payment; use the receipt
   * when present. Skip the generated obligation's creation because its audit
   * event already describes the assessment calculation.
   */
  export function buildAuditRegister(data, bounds) {
    const rows = (name) => Array.isArray(data[name]) ? data[name] : [];
    // Context from a source record may reflect a newer edit. Keep it explicitly
    // separate from the historical values saved in the immutable audit event.
    const bySource = new Map();
    for (const source of ["outstanding_obligations", "outstanding_receivables", "wallet_transfers"]) {
      bySource.set(source, new Map(rows(source).map(row => [row.id, row])));
    }
    const result = rows("audit_logs").map(log => {
      const item = normalizeAudit(log);
      if (log.action === "outstanding-fund-correction") {
        const current = bySource.get(log.direction === "pay" ? "outstanding_obligations" : "outstanding_receivables").get(log.caseId);
        if (current?.description) {
          item.context = current.description;
          item.details.push(detail("Current commitment description", current.description));
        }
      } else if (log.action === "wallet-transfer-correction") {
        const current = bySource.get("wallet_transfers").get(log.transferId);
        if (current) {
          item.context = first(current.fromWalletName, "Source wallet") + " → " + first(current.toWalletName, "Destination wallet");
          item.details.push(detail("Current transfer route", item.context));
        }
      }
      return item;
    }).concat(rows("assessment_revisions").map(normalizeRevision));
    // Suppress the linked cash posting only when its canonical event is
    // actually in the selected range. This also works with older receipt links.
    const inRange = millis => millis !== null && millis >= bounds.start && millis < bounds.end;
    // A manual session created by a correction is already represented by its
    // audit entry. Do not present that same action as a separate closure.
    const createdAttendance = new Set(rows("audit_logs").filter(log =>
      log.action === "attendance-correction" && log.createdSession &&
      inRange(eventTime(log.editedAt))).map(log => log.attendanceSessionId));
    const matchingPayments = rows("obligation_payments").filter(r => inRange(eventTime(r.createdAt, r.timestamp)));
    const matchingReceipts = rows("receivable_receipts").filter(r => inRange(eventTime(r.createdAt, r.timestamp)));
    const payments = new Set(matchingPayments.map(r => r.expenseId).filter(Boolean));
    const receipts = new Set(matchingReceipts.map(r => r.incomeId).filter(Boolean));
    const paymentIds = new Set(matchingPayments.map(r => r.id));
    const receiptIds = new Set(matchingReceipts.map(r => r.id));
    const transferIds = new Set(rows("wallet_transfers").filter(r => inRange(eventTime(r.timestamp, r.createdAt))).map(r => r.id));
    for (const log of rows("audit_logs")) {
      if (log.action === "wallet-transfer-correction" && inRange(eventTime(log.editedAt, log.timestamp, log.createdAt))) transferIds.add(log.transferId);
    }
    for (const source of ["service-records", "incomes", "expenses", "wallet_transfers",
      "outstanding_obligations", "outstanding_receivables", "obligation_payments",
      "receivable_receipts", "attendanceRecords", "members", "wallets"]) {
      for (const row of rows(source)) {
        if (source === "expenses" && (payments.has(row.id) || paymentIds.has(row.obligationPaymentId) || transferIds.has(row.transferId))) continue;
        if (source === "incomes" && (receipts.has(row.id) || receiptIds.has(row.receivableReceiptId))) continue;
        if (source === "outstanding_obligations" && row.assessmentChargeId) continue;
        if (source === "attendanceRecords" && createdAttendance.has(row.id)) continue;
        const item = normalActivity(row, source);
        if (item) result.push(item);
      }
    }
    for (const source of ["configurations", "account_categories", "account_items", "budget-items"]) {
      for (const row of rows(source)) result.push(...savedSettings(row, source));
    }
    const unique = new Map();
    for (const row of result) {
      if (row.time !== null && row.time >= bounds.start && row.time < bounds.end) unique.set(row.id, row);
    }
    return [...unique.values()].sort((a,b) => b.time - a.time || a.id.localeCompare(b.id));
  }
  
  /** Search names, record references and reasons without matching unrelated
   * private fields. Filter evidence independently of the area. */
  export function filterActivity(rows, { view = "all", area = "all", search = "" } = {}) {
    const term = search.trim().toLocaleLowerCase("en-GH");
    return rows.filter(row =>
      (view === "all" || view === "audit" && row.evidence === "Audit trail") &&
      (area === "all" || row.area === area) &&
      (!term || [row.actor, row.actorUid, row.action, row.area, row.record, row.reason,
        row.reference, row.effectiveDate, row.summary, ...row.details.map(d => d.value)].join(" ").toLocaleLowerCase("en-GH").includes(term)));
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
        "Transaction / effective date", "Reason", "Changes (before → after)", "Saved details", "Reference", "Event ID"],
      ...rows.map(row => [
        new Date(row.time).toISOString(), row.area, row.action, row.record, row.actor, row.actorUid, row.evidence,
        row.effectiveDate, row.reason, row.changes.map(c => c.label + ": " + c.before + " → " + c.after).join("; "),
        row.details.map(d => d.label + ": " + d.value).join("; "), row.reference, row.id,
      ]),
    ];
    return "\ufeff" + matrix.map(row => row.map(safe).join(",")).join("\r\n");
  }
  