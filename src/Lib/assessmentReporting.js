// Assessment charges are recognised on their period end date. Cash payments
// stay in the original ledger for wallet reconciliation, but must not become
// a second expense in reports or actuals. All amounts are compared in pesewas.
const fail = message => { throw new Error(message); };
const id = value => typeof value === "string" && value.length > 0;
const validDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value + "T00:00:00Z")) &&
  new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;
const cents = value => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 ||
      !Number.isSafeInteger(Math.round(value * 100)) ||
      Math.abs(value * 100 - Math.round(value * 100)) > 0.00001) fail("Invalid assessment amount.");
  return Math.round(value * 100);
};
const sum = rows => rows.reduce((n, row) => n + cents(row.amount), 0);
const uniqueById = (rows, message) => {
  const map = new Map(rows.map(row => [row.id, row]));
  if (map.size !== rows.length || rows.some(row => !id(row.id))) fail(message);
  return map;
};
export const assessmentLabel = row => (row.rateBps / 100) + "% " + row.name;
export const isAssessmentSettlement = row => row.assessmentSettlement === true;

// A partial/invalid snapshot must not look like an uncharged assessment.
export function validateAssessmentCharges(charges) {
  const byId = uniqueById(charges, "Duplicate or missing assessment charge ID.");
  for (const r of charges) {
    if (!id(r.assessmentId) || !id(r.name) || !Number.isInteger(r.rateBps) ||
        r.rateBps < 1 || r.rateBps > 10000 || !validDate(r.periodStart) ||
        !validDate(r.periodEnd) || r.periodStart > r.periodEnd ||
        r.incurredDate !== r.periodEnd || r.obligationId !== r.id ||
        !id(r.expenseAccount?.accountItemId) || !id(r.expenseAccount?.code) ||
        !id(r.expenseAccount?.categoryName) || !id(r.expenseAccount?.name)) {
      fail("Incomplete assessment charge. Refresh assessments before reporting.");
    }
    cents(r.amount);
    cents(r.basisAmount);
  }
  return byId;
}

// Recognise tagged cash records only when they point to a real charge.
// A missing tag on a linked settlement is an error rather than double expense.
function validateSettlementTags(rows, charges) {
  return rows.filter(row => {
    const linked = Boolean(row.assessmentChargeId) || charges.has(row.obligationId) ||
      String(row.obligationId || "").startsWith("assessment-") || isAssessmentSettlement(row);
    if (!linked) return false;
    const charge = charges.get(row.assessmentChargeId);
    if (!charge || row.assessmentSettlement !== true || row.obligationId !== charge.obligationId ||
        !validDate(row.date) || row.date < charge.incurredDate) {
      fail("Assessment settlement is missing a valid charge link.");
    }
    cents(row.amount);
    return true;
  });
}

// Both budget and financial reports read the stored charge, not the current
// setting. For budget, remove only validated tagged cash ledger postings.
export function budgetAssessmentInputs(charges, ledger) {
  const byId = validateAssessmentCharges(charges);
  const settlements = validateSettlementTags(ledger, byId);
  if (settlements.some(row => row.entryType !== "expense" || row.sourceCollection !== "expenses")) {
    fail("An assessment settlement has an invalid ledger posting.");
  }
  return {charges, cashLedger: ledger.filter(row => !isAssessmentSettlement(row))};
}

// Validate all linked documents together. Firestore listeners can briefly
// arrive out of order after a correction; printing must wait for consistency.
export function assessmentAccounting({charges, obligations, payments, expenses, ledger}) {
  const byId = validateAssessmentCharges(charges);
  const cases = obligations.filter(row => row.assessmentChargeId || String(row.id || "").startsWith("assessment-"));
  const caseById = uniqueById(cases, "Duplicate assessment obligation.");
  if (caseById.size !== byId.size) fail("Assessment charges and obligations are not synchronized.");
  const receiptRows = validateSettlementTags(payments, byId);
  const expenseRows = validateSettlementTags(expenses, byId);
  const ledgerRows = validateSettlementTags(ledger, byId);
  const receiptById = uniqueById(receiptRows, "Duplicate assessment payment.");
  const expenseById = uniqueById(expenseRows, "Duplicate assessment cash expense.");
  uniqueById(ledgerRows, "Duplicate assessment cash posting.");
  if (receiptById.size !== expenseById.size) fail("Assessment payment and expense totals do not agree.");
  const postingsByReceipt = new Map();
  for (const posting of ledgerRows) {
    const receipt = receiptById.get(posting.obligationPaymentId);
    if (!receipt || posting.assessmentChargeId !== receipt.assessmentChargeId ||
        posting.sourceCollection !== "expenses" || posting.entryType !== "expense" ||
        posting.sourceRecordId !== receipt.expenseId || posting.date !== receipt.date) {
      fail("An assessment cash posting does not match its payment.");
    }
    const rows = postingsByReceipt.get(receipt.id) || [];
    rows.push(posting);
    postingsByReceipt.set(receipt.id, rows);
  }
  const expenseIds = new Set();
  const byCharge = new Map();
  for (const receipt of receiptRows) {
    const expense = expenseById.get(receipt.expenseId);
    const postings = postingsByReceipt.get(receipt.id) || [];
    if (!expense || expenseIds.has(expense.id) || expense.obligationPaymentId !== receipt.id ||
        expense.assessmentChargeId !== receipt.assessmentChargeId || expense.date !== receipt.date ||
        cents(expense.amount) !== cents(receipt.amount) || !postings.length ||
        sum(postings) !== cents(receipt.amount) ||
        !Array.isArray(receipt.ledgerIds) || new Set(receipt.ledgerIds).size !== receipt.ledgerIds.length ||
        receipt.ledgerIds.length !== postings.length ||
        postings.some(row => !receipt.ledgerIds.includes(row.id))) {
      fail("Assessment payment and cash ledger are not synchronized.");
    }
    expenseIds.add(expense.id);
    const rows = byCharge.get(receipt.assessmentChargeId) || [];
    rows.push(receipt);
    byCharge.set(receipt.assessmentChargeId, rows);
  }
  for (const charge of charges) {
    const obligation = caseById.get(charge.obligationId);
    if (!obligation || obligation.assessmentChargeId !== charge.id ||
        obligation.incurredDate !== charge.incurredDate ||
        cents(obligation.amount) !== cents(charge.amount) ||
        sum(byCharge.get(charge.id) || []) !== cents(obligation.paidAmount) ||
        (obligation.waivedAmount ?? 0) !== 0 || obligation.waiverEvents?.length) {
      fail("Assessment charge and obligation balances are not synchronized.");
    }
  }
  return {charges, paymentsByCharge: byCharge, cashExpenses: expenses,
    ordinaryExpenses: expenses.filter(row => !isAssessmentSettlement(row))};
}

// Aggregate actual charges and actual payments according to their own dates.
// Positive balances and overpayments are calculated per obligation before
// grouping so an overpayment never silently offsets another week's debt.
export function assessmentPeriodSummary(accounting, start, end) {
  if (!validDate(start) || !validDate(end) || start > end) return {rows: [], opening: 0, charged: 0, paid: 0, outstanding: 0, overpaid: 0};
  const grouped = new Map();
  const fields = ["opening", "charged", "paid", "outstanding", "overpaid"];
  for (const charge of accounting.charges) {
    if (charge.incurredDate > end) continue;
    const receipts = accounting.paymentsByCharge.get(charge.id) || [];
    const chargeCents = cents(charge.amount);
    const paidBefore = sum(receipts.filter(row => row.date < start));
    const paidDuring = sum(receipts.filter(row => row.date >= start && row.date <= end));
    const balance = chargeCents - paidBefore - paidDuring;
    const values = {opening: charge.incurredDate < start ? Math.max(0, chargeCents - paidBefore) : 0,
      charged: charge.incurredDate >= start ? chargeCents : 0,
      paid: paidDuring, outstanding: Math.max(0, balance), overpaid: Math.max(0, -balance)};
    if (!fields.some(k => values[k])) continue;
    const key = JSON.stringify([charge.assessmentId, charge.rateBps, charge.name]);
    const row = grouped.get(key) || {id: key, label: assessmentLabel(charge), opening: 0,
      charged: 0, paid: 0, outstanding: 0, overpaid: 0};
    fields.forEach(k => { row[k] += values[k]; });
    grouped.set(key, row);
  }
  const rows = [...grouped.values()].sort((a,b) => a.label.localeCompare(b.label));
  const totals = Object.fromEntries(fields.map(k => [k, rows.reduce((n,r) => n + r[k],0) / 100]));
  return {rows: rows.map(row => ({...row, ...Object.fromEntries(fields.map(k => [k,row[k]/100]))})), ...totals};
}

// The cash bridge adds accrued charges back and subtracts actual settlements.
// Opening deposits and internal transfers are handled by the wallet report.
export function cashBridge(income, ordinaryExpense, charged, paid) {
  const inc = cents(income), ordinary = cents(ordinaryExpense), charge = cents(charged), cashPaid = cents(paid);
  return {expense: (ordinary + charge) / 100, surplus: (inc - ordinary - charge) / 100,
    cashExpense: (ordinary + cashPaid) / 100, cashMovement: (inc - ordinary - cashPaid) / 100};
}

// Budget settings store stable account item IDs (older ones only store code).
// Assign to exactly one matching expense budget line. Ambiguous/unbudgeted
// amounts appear as read-only actual rows instead of disappearing or doubling.
export function applyAssessmentBudgetActuals(rows, charges, monthly = false) {
  const actualKey = monthly ? "actual" : "actualYtd";
  const result = rows.map(row => ({...row, assessmentLabels: [], assessmentActualCents: 0}));
  const unassigned = new Map();
  for (const charge of charges) {
    const account = charge.expenseAccount;
    const matches = result.filter(row => !row.assessmentOnly &&
      row.categoryType === "expense" &&
      (row.accountItemId ? row.accountItemId === account.accountItemId : row.itemKey === account.code));
    const key = JSON.stringify([charge.assessmentId, charge.rateBps, charge.name, account.accountItemId]);
    if (matches.length === 1) {
      const row = matches[0];
      row.assessmentActualCents += cents(charge.amount);
      if (!row.assessmentLabels.includes(assessmentLabel(charge))) row.assessmentLabels.push(assessmentLabel(charge));
    } else if (charge.amount > 0) {
      const row = unassigned.get(key) || {id: "assessment-budget-" + key, assessmentOnly: true,
        categoryType: "expense", itemCategory: account.categoryName,
        type: assessmentLabel(charge), proposedAmount: 0, previousYearActual: null,
        projection: 0, [actualKey]: 0, assessmentActualCents: 0, budgetType: "unbudgeted",
        reason: matches.length ? "Multiple matching budget lines; not allocated" : "No matching budget line"};
      row.assessmentActualCents += cents(charge.amount);
      unassigned.set(key,row);
    }
  }
  return [...result,...unassigned.values()].map(row => {
    const actual = Math.round((Number(row[actualKey]) || 0)*100) + row.assessmentActualCents;
    return {...row, [actualKey]:actual/100, ...(monthly ? {variance: (Math.round((Number(row.projection)||0)*100) - actual)/100} : {})};
  });
}
