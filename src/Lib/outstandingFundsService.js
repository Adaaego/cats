import { useRef } from "react";
import { httpsCallable } from "firebase/functions";
import { onSnapshot } from "firebase/firestore";
import { functions } from "../firebase/firebase";
import { createWorkspaceScope } from "./firestoreScope";

const callable = httpsCallable(functions, "manageOutstandingFunds");
export const remainingFunds = (row) =>
  Math.max(0, Math.round((Number(row.amount) - Number(row.receivedAmount ?? row.paidAmount ?? row.settled ?? 0)) * 100) / 100);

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

/** Outstanding pledges as at the report's cutoff, not today's balances.
 * Receipt history includes the initial payment, so the original commitment
 * and later instalments can be reconciled without inventing cash income. */
export function receivablesAtDate(cases, receipts, cutoff) {
  const integer = value => typeof value === "number" && Number.isFinite(value) &&
    value >= 0 && Math.abs(value * 100 - Math.round(value * 100)) < 0.00001;
  const date = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(new Date(value + "T12:00:00Z").getTime()) &&
    new Date(value + "T12:00:00Z").toISOString().slice(0, 10) === value;
  const toCents = value => Math.round(value * 100);
  const ids = new Set(cases.map(row => row.id));
  if (!date(cutoff) || ids.size !== cases.length ||
      receipts.some(row => !ids.has(row.receivableId) || !integer(row.amount) || !date(row.date))) return null;
  const result = [];
  for (const row of cases) {
    const linked = receipts.filter(receipt => receipt.receivableId === row.id);
    if (!date(row.date) || !integer(row.amount) || !integer(row.receivedAmount) ||
        linked.some(receipt => receipt.date < row.date) ||
        linked.reduce((sum, receipt) => sum + toCents(receipt.amount), 0) !== toCents(row.receivedAmount) ||
        row.receivedAmount > row.amount) return null;
    if (row.date > cutoff) continue;
    const balance = (toCents(row.amount) - linked.filter(receipt => receipt.date <= cutoff)
      .reduce((sum, receipt) => sum + toCents(receipt.amount), 0)) / 100;
    if (balance > 0) result.push({ id: row.id, name: row.description, donor: row.donor, balance });
  }
  return result;
}
