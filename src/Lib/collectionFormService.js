import { getDocFromServer, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/firebase";
import { createWorkspaceScope } from "./firestoreScope";
import { validateServiceForms } from "./midweekServiceForms";

export const FORM_IDS = ["sundayOfferingForm", "midweekOfferingForm"];
const field = (id, name, accountItemId, semanticKey = null) => ({ id, name, accountItemId, semanticKey, isActive: true });
// Preserve the existing ledger codes. Midweek currently has no matching
// seeded COA item, so its default link must be resolved before custom use.
export function defaultFields(id) {
  if (id === FORM_IDS[0]) return [
    field("sunday-offering", "Offering", "income-sunday-service", "offering"),
    field("sunday-children", "Children's Offering", "income-children-service", "children_offering"),
    field("sunday-contributions", "Contributions", "income-special-offering"),
    field("sunday-tithe", "Tithe", "income-tithes", "tithe"),
  ];
  if (id === FORM_IDS[1]) return [field("midweek-offering", "Offering", "income-mid-week-service", "offering")];
  throw new Error("Unknown collection form.");
}
function refFor(workspace, id) {
  if (!FORM_IDS.includes(id)) throw new Error("Unknown collection form.");
  return createWorkspaceScope(workspace).doc("configurations", id);
}
/**
 * Opening settings must not write default fields. For an unconfigured parish,
 * show the primary collection and any legacy fields that have real accounts.
 * The administrator can choose exactly what to keep before saving.
 */
export async function loadCollectionForm(workspace, id) {
  const ref = refFor(workspace, id);
  const snapshot = await getDocFromServer(ref);
  if (snapshot.exists()) return snapshot.data();
  const scope = createWorkspaceScope(workspace);
  const resolved = await Promise.all(defaultFields(id).map(async field => {
    const item = await getDocFromServer(scope.doc("account_items", field.accountItemId));
    if (!item.exists() || !item.data().isActive || item.data().type !== "income") return null;
    const category = await getDocFromServer(scope.doc("account_categories", item.data().categoryId));
    return category.exists() && category.data().isActive && category.data().type === "income" ? field : null;
  }));
  const fields = defaultFields(id).flatMap((field, index) => {
    if (resolved[index]) return [field];
    return field.semanticKey === "offering" ? [{ ...field, accountItemId: "" }] : [];
  });
  return { schemaVersion: 1, revision: 0, fields };
}

/** Confirm that every field points to a real active parish income account. */
export async function validateCollectionAccounts(workspace, fields) {
  const scope = createWorkspaceScope(workspace);
  await Promise.all(fields.filter(field => field.isActive).map(async field => {
    const fail = () => { throw new Error(`The income account for "${field.name}" is not available. Ask your administrator to update Configuration → Collection Forms.`); };
    if (!field.accountItemId) fail();
    const item = await getDocFromServer(scope.doc("account_items", field.accountItemId));
    if (!item.exists() || !item.data().isActive || item.data().type !== "income") fail();
    const category = await getDocFromServer(scope.doc("account_categories", item.data().categoryId));
    if (!category.exists() || !category.data().isActive || category.data().type !== "income") fail();
  }));
}

/** Save the chosen field definitions and their stable IDs as one revision. */
export async function saveCollectionForm(workspace, id, revision, fields, serviceForms) {
  if (!workspace.can("accounts.manage")) throw new Error("Configuration management permission is required.");
  const ref = refFor(workspace, id);
  const scope = createWorkspaceScope(workspace);
  const clean = fields.map(f => ({ ...f, name: f.name.trim() }));
  const active = clean.filter(f => f.isActive);
  const scheduled = id === FORM_IDS[1] && serviceForms !== undefined;
  const forms = scheduled ? validateServiceForms(serviceForms, clean) : undefined;
  if (clean.length > 40 || !active.length || clean.some(f => !f.name || f.name.length > 100) || new Set(clean.map(f => f.id)).size !== clean.length || (!scheduled && new Set(active.map(f => f.name.toLowerCase())).size !== active.length)) throw new Error("Use unique, non-empty field names (maximum 100 characters) and at least one active field.");
  if (!scheduled && active.filter(f => f.semanticKey === "offering").length !== 1) throw new Error("The standard Offering field must remain active.");
  return runTransaction(db, async tx => {
    const current = await tx.get(ref);
    if ((current.exists() ? current.data().revision : 0) !== revision) throw new Error("Configuration changed in another session. Reload before saving.");
    if (current.exists() && Object.hasOwn(current.data(), "serviceForms") && !scheduled) throw new Error("Reload the named service forms before saving.");
    if (active.some(field => !field.accountItemId)) throw new Error("Link every active field to an active income account.");
    // Check account and category status at save time, not just in the dropdown.
    const items = await Promise.all(active.map(f => tx.get(scope.doc("account_items", f.accountItemId))));
    if (items.some(item => !item.exists() || item.data().type !== "income" || !item.data().isActive)) throw new Error("Link every active field to an active income account.");
    const categories = await Promise.all(items.map(item => tx.get(scope.doc("account_categories", item.data().categoryId))));
    if (categories.some(c => !c.exists() || !c.data().isActive || c.data().type !== "income")) throw new Error("A linked income category is archived or missing.");
    const next = { schemaVersion: 1, revision: revision + 1, fields: clean, ...(scheduled ? {serviceForms: forms} : {}) };
    tx.set(ref, { ...next, updatedAt: serverTimestamp() });
    return next;
  });
}
