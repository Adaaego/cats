import { useRef } from "react";
import { httpsCallable } from "firebase/functions";
import { onSnapshot, query, where } from "firebase/firestore";
import { functions } from "../firebase/firebase";
import { createWorkspaceScope } from "./firestoreScope";

const callable = httpsCallable(functions, "manageOutstandingFunds");
export const remainingFunds = (row) =>
  Math.max(0, Math.round((Number(row.amount) - Number(row.receivedAmount ?? row.paidAmount ?? row.settled ?? 0) - Number(row.waivedAmount ?? 0)) * 100) / 100);

export const subscribeToReceivables = (workspace, next, error) =>
  onSnapshot(createWorkspaceScope(workspace).collection("outstanding_receivables"),
    snap => next(snap.docs.map(d => ({ ...d.data(), id: d.id }))), error);

export const subscribeToReceipts = (workspace, next, error) =>
  onSnapshot(createWorkspaceScope(workspace).collection("receivable_receipts"),
    snap => next(snap.docs.map(d => ({ ...d.data(), id: d.id }))), error);

export async function loadOpenFunds(workspace, direction) {
  const result = await callable({ organizationId: workspace.organizationId, action: "list", direction });
  return result.data.rows;
}

// Keep the same operation ID when the user retries an unchanged request after
// a network error. The callable returns its previous result without reposting.
export function useFundOperation(workspace) {
  const previous = useRef(null);
  return async payload => {
    const signature = JSON.stringify({ organizationId: workspace.organizationId, ...payload });
    if (previous.current?.signature !== signature) {
      previous.current = { signature, id: createWorkspaceScope(workspace).newDoc("outstanding_receivables").id };
    }
    const result = await callable({ ...JSON.parse(signature), operationId: previous.current.id });
    return result.data;
  };
}

// Audit entries are server-written and scoped to the parish. The register
// reads only the history for the expanded commitment.
export const subscribeToFundCorrections = (workspace, caseId, direction, next, error) =>
  onSnapshot(query(createWorkspaceScope(workspace).collection("audit_logs"),
    where("caseId", "==", caseId)), snap => next(snap.docs
    .map(d => ({ ...d.data(), id: d.id }))
    .filter(d => d.action === "outstanding-fund-correction" && d.direction === direction)
    .sort((a, b) => b.revision - a.revision)), error);

/** Historic balances include only cash settled and waivers effective by the
 * cutoff. A waiver is never income or expenditure; a recording correction
 * restates the original entry. Missing/inconsistent histories return null. */
export function receivablesAtDate(cases, receipts, cutoff, direction = "receive") {
  const pay = direction === "pay";
  const link = pay ? "obligationId" : "receivableId";
  const dateField = pay ? "incurredDate" : "date";
  const paidField = pay ? "paidAmount" : "receivedAmount";
  const integer = value => typeof value === "number" && Number.isFinite(value) &&
    Math.abs(value * 100 - Math.round(value * 100)) < 0.00001;
  const amount = value => integer(value) && value >= 0;
  const date = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(new Date(value + "T12:00:00Z").getTime()) &&
    new Date(value + "T12:00:00Z").toISOString().slice(0, 10) === value;
  const toCents = value => Math.round(value * 100);
  const ids = new Set(cases.map(row => row.id));
  if (!date(cutoff) || ids.size !== cases.length ||
      receipts.some(row => !ids.has(row[link]) || !amount(row.amount) || !date(row.date))) return null;
  const result = [];
  for (const row of cases) {
    const linked = receipts.filter(receipt => receipt[link] === row.id);
    const events = row.waiverEvents ?? [];
    const start = row[dateField], settled = row[paidField] ?? (pay ? 0 : null);
    const waived = row.waivedAmount ?? 0;
    if (!date(start) || !amount(row.amount) || !amount(settled) || !amount(waived) ||
        !Array.isArray(events) || events.some((event, i) => !event || !date(event.date) ||
          event.date < start || (i > 0 && event.date < events[i - 1].date) ||
          !integer(event.amount) || !event.amount) ||
        linked.some(receipt => receipt.date < start) ||
        linked.reduce((sum, receipt) => sum + toCents(receipt.amount), 0) !== toCents(settled) ||
        events.reduce((sum, event) => sum + toCents(event.amount), 0) !== toCents(waived)) return null;
    const assessment = pay && Boolean(row.assessmentChargeId);
    if (assessment && (waived || events.length)) return null;
    let released = 0;
    for (const event of events) {
      released += toCents(event.amount);
      if (released < 0) return null;
    }
    let cash = 0, waivedToDate = 0, balance = toCents(row.amount);
    const days = [...new Set([...linked.map(entry => entry.date), ...events.map(event => event.date)])].sort();
    for (const day of days) {
      cash += linked.filter(entry => entry.date === day).reduce((sum, entry) => sum + toCents(entry.amount), 0);
      waivedToDate += events.filter(event => event.date === day).reduce((sum, event) => sum + toCents(event.amount), 0);
      // Late income corrections may make an assessment overpaid. This
      // does not invalidate other liabilities or change historical cash.
      if ((!assessment && cash + waivedToDate > toCents(row.amount)) || waivedToDate < 0) return null;
      if (day <= cutoff) balance = toCents(row.amount) - cash - waivedToDate;
    }
    if (start <= cutoff && balance > 0) result.push({ id: row.id,
      name: row.description || (pay ? row.payee : row.donor) || "Commitment",
      ...(pay ? {} : { donor: row.donor }), balance: balance / 100 });
  }
  return result;
}
export function obligationsAtDate(cases, payments, cutoff) {
  return receivablesAtDate(cases, payments, cutoff, "pay");
}
