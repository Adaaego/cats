import { db } from "../firebase/firebase";
import { createWorkspaceScope } from "./firestoreScope";
// Resolve paths from the authorized workspace supplied by the caller.
// If access fails, check the organisation assignment and Firestore rules.
import { onSnapshot, runTransaction, serverTimestamp } from "firebase/firestore";


export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
export const money = value => Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const outstanding = row => Math.max(0, Math.round((Number(row.amount)-Number(row.paidAmount || 0)-Number(row.waivedAmount || 0))*100)/100);
export const obligationStatus = row => outstanding(row) === 0 ? (row.waivedAmount > 0 ? 'waived' : 'paid') : Number(row.paidAmount || 0) > 0 ? 'partial' : 'unpaid';
export const isOverdue = row => outstanding(row)>0 && row.dueDate < today();
export const subscribeToObligations = (workspace, next, error) => onSnapshot(createWorkspaceScope(workspace).collection("outstanding_obligations"), snap => next(snap.docs.map(d => ({...d.data(), id:d.id}))), error);
export const subscribeToObligationPayments = (workspace, next, error) => onSnapshot(createWorkspaceScope(workspace).collection("obligation_payments"), snap => next(snap.docs.map(d => ({...d.data(), id:d.id}))), error);

// Each recurring occurrence is recorded separately; no automatic liability generation.
export async function createObligation(workspace, input) {
  const scope = createWorkspaceScope(workspace);
  if (!workspace.can?.("obligations.manage")) throw new Error("Obligation management permission is required.");
  const amount = Number(input.amount);
  const payee = input.payee.trim(), description = input.description.trim();
  if (!payee || !description || !input.categoryId || !input.accountItemId) throw new Error('Complete all required fields.');
  if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount*100-Math.round(amount*100))>0.000001) throw new Error('Enter a positive amount with up to two decimal places.');
  if (!input.incurredDate || !input.dueDate || input.dueDate < input.incurredDate || input.incurredDate > today()) throw new Error('Check the incurred and due dates.');
  if (!['one-off','recurring'].includes(input.frequency)) throw new Error('Invalid frequency.');
  const ref = scope.newDoc("outstanding_obligations");
  await runTransaction(db, async tx => {
    const category = await tx.get(scope.doc("account_categories", input.categoryId));
    const item = await tx.get(scope.doc("account_items", input.accountItemId));
    if (!category.exists() || !item.exists()) throw new Error('Account no longer exists.');
    const c = category.data(), i = item.data();
    if (!c.isActive || !i.isActive || c.type !== 'expense' || i.type !== 'expense' || i.categoryId !== category.id) throw new Error('Select an active expense account.');
    tx.set(ref, { categoryId:category.id, accountItemId:item.id, itemCategory:c.name, expenseType:i.name, expenseCode:i.code, payee, description, amount:Math.round(amount*100)/100, paidAmount:0, outstandingAmount:Math.round(amount*100)/100, status:'unpaid', incurredDate:input.incurredDate, dueDate:input.dueDate, frequency:input.frequency, createdAt:serverTimestamp(), updatedAt:serverTimestamp() });
  });
  return ref.id;
}
