/* eslint-env es2020 */
/* eslint-disable require-jsdoc, max-len, object-curly-spacing, indent, operator-linebreak */
const {createHash} = require("node:crypto");

// Dates use Ghana calendar days (UTC). A period is closed only after its
// inclusive end date. A change of revision ends the previous segment early.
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

function endOfPeriod(start, frequency, weekStartsOn) {
  const d = day(start);
  if (frequency === "weekly") {
    if (![0, 1].includes(weekStartsOn)) throw new Error("Invalid assessment week.");
    const remaining = 6 - ((d.getUTCDay() - weekStartsOn + 7) % 7);
    return shift(start, remaining);
  }
  if (frequency === "monthly") d.setUTCMonth(d.getUTCMonth() + 1, 0);
  else if (frequency === "quarterly") d.setUTCMonth(Math.floor(d.getUTCMonth() / 3) * 3 + 3, 0);
  else if (frequency === "annually") d.setUTCFullYear(d.getUTCFullYear(), 11, 31);
  else throw new Error("Invalid assessment frequency.");
  return label(d);
}

function moneyCents(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 ||
      !Number.isSafeInteger(Math.round(amount * 100)) ||
      Math.abs(amount * 100 - Math.round(amount * 100)) > 0.00001) {
    throw new Error("An assessment source or commitment has an invalid monetary amount.");
  }
  return Math.round(amount * 100);
}

const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const chargeId = (assessmentId, revision, start) =>
  "assessment-" + digest([assessmentId, revision, start]);

function eligible(row, revision) {
  // A transfer, opening balance, or pledge itself is not received income.
  if (row.entryType !== "income") return false;
  if (["wallet_transfers", "wallets"].includes(row.sourceCollection)) return false;
  if (!["incomes", "service-records", "serviceRecords"].includes(row.sourceCollection)) {
    throw new Error("An income ledger posting has an unsupported source. Review its links before calculating.");
  }
  if (!row.sourceRecordId) throw new Error("An income ledger posting lacks its source record.");
  if (revision.basis === "all_income") return true;
  if (revision.basis === "categories") {
    if (!row.categoryId) throw new Error("An income ledger posting has no income category. Review its account mapping.");
    return revision.selectedIds.includes(row.categoryId);
  }
  if (!row.accountItemId) throw new Error("An income ledger posting has no income item. Review its account mapping.");
  if (revision.basis === "items") return revision.selectedIds.includes(row.accountItemId);
  if (revision.basis === "all_except") return !revision.selectedIds.includes(row.accountItemId);
  throw new Error("Invalid assessment basis.");
}

// Resolve same-date edits by highest revision; superseded scheduled settings
// must never create a second assessment on the same receipts.
function effectiveRevisions(revisions) {
  const dates = new Map();
  for (const r of revisions) {
    day(r.effectiveFrom);
    if (!Number.isSafeInteger(r.revision) || r.revision < 1) throw new Error("Invalid assessment revision.");
    const previous = dates.get(r.effectiveFrom);
    if (!previous || previous.revision < r.revision) dates.set(r.effectiveFrom, r);
  }
  return [...dates.values()].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
}

function calculateAssessments(configurations, ledger, today) {
  day(today);
  const closed = [];
  const preview = [];
  // Period totals derive from the canonical ledger, not both ledger and
  // service records. Split wallets are distinct portions of a single receipt.
  const relevant = ledger.filter((row) => row.entryType === "income")
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const config of configurations) {
    const revisions = effectiveRevisions(config.revisions);
    for (let i = 0; i < revisions.length; i++) {
      const r = revisions[i];
      if (r.effectiveFrom > today || r.status === "inactive") continue;
      if (r.status !== "active" || !Number.isInteger(r.rateBps) ||
          r.rateBps < 1 || r.rateBps > 10000 || !Array.isArray(r.selectedIds) ||
          !["all_income", "categories", "items", "all_except"].includes(r.basis) ||
          !r.expenseAccount?.accountItemId) {
        throw new Error("An assessment revision is incomplete. Review its configuration.");
      }
      const next = revisions[i + 1]?.effectiveFrom;
      const revisionEnd = next ? shift(next, -1) : "9999-12-31";
      for (let start = r.effectiveFrom; start <= today && start <= revisionEnd;) {
        const end = [endOfPeriod(start, r.frequency, r.weekStartsOn), revisionEnd].sort()[0];
        const included = relevant.filter((row) => row.date >= start && row.date <= end &&
          row.date <= today && eligible(row, r));
        const rows = included.map((row) => [row.id, row.date, moneyCents(row.amount),
          row.accountItemId || "", row.categoryId || "", row.sourceRecordId])
            .filter((row) => row[2] > 0);
        const basis = rows.reduce((sum, row) => sum + BigInt(row[2]), 0n);
        // Round once per completed period, in pesewas; never round each receipt.
        const charge = (basis * BigInt(r.rateBps) + 5000n) / 10000n;
        if (basis > BigInt(Number.MAX_SAFE_INTEGER) || charge > 10000000000n) {
          throw new Error("Assessment amount exceeds the supported limit.");
        }
        const identity = chargeId(config.id, r.revision, start);
        const calculation = {
          id: identity,
          assessmentId: config.id,
          configurationRevision: r.revision,
          name: r.name,
          label: (r.rateBps / 100) + "% " + r.name,
          frequency: r.frequency,
          weekStartsOn: r.weekStartsOn ?? null,
          periodStart: start,
          periodEnd: end,
          rateBps: r.rateBps,
          basis: r.basis,
          selectedIds: r.selectedIds,
          expenseAccount: r.expenseAccount,
          basisAmount: Number(basis) / 100,
          amount: Number(charge) / 100,
          ledgerEntryCount: rows.length,
          sourceDigest: digest(rows),
        };
        if (end < today) closed.push(calculation);
        else preview.push(calculation);
        start = shift(end, 1);
      }
    }
  }
  return {closed, preview};
}

function settlementSummary(amount, paid) {
  const owing = moneyCents(amount);
  const settled = moneyCents(paid);
  return {
    amount,
    paidAmount: paid,
    outstandingAmount: Math.max(0, owing - settled) / 100,
    overpaidAmount: Math.max(0, settled - owing) / 100,
    status: owing <= settled ? "paid" : settled > 0 ? "partial" : "unpaid",
  };
}

module.exports = {calculateAssessments, effectiveRevisions, endOfPeriod, chargeId,
  moneyCents, settlementSummary};
