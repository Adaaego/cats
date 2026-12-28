import { createWorkspaceScope } from "./firestoreScope";
// Resolve paths from the authorized workspace supplied by the caller.
// If access fails, check the organisation assignment and Firestore rules.
import { doc, getDocsFromServer, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase/firebase';
import { STARTER_ACCOUNTS, accountDependencies } from './accountConfiguration';

const clean = value => String(value ?? '').trim();
const slug = value => clean(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const validateType = type => { if (!['income', 'expense'].includes(type)) throw new Error('Invalid account type.'); };
const required = value => { const name = clean(value); if (!name || !slug(name)) throw new Error('Enter a valid name.'); return name; };
const categoryKey = (type, name) => `${type}-${slug(name)}`;
const itemKey = (type, code) => `${type}-${code}`;

/**
 * Compatibility entry point for existing form subscriptions. Opening a form
 * must never create accounts; the parish chooses what belongs in its chart.
 */
export async function initializeAccounts(workspace) {
  createWorkspaceScope(workspace);
}

/**
 * Add only the starter rows explicitly selected by the administrator.
 * A name lock serializes creation and renaming. Existing names, codes and
 * archived accounts are preserved; archived rows are never restored silently.
 */
export async function addStarterAccounts(workspace, type, selectedNames) {
  if (!workspace.can?.("accounts.manage")) throw new Error("Account management permission is required.");
  validateType(type);
  const choices = STARTER_ACCOUNTS[type].filter(row => selectedNames.includes(row.name));
  if (!choices.length) throw new Error("Select at least one account.");
  const scope = createWorkspaceScope(workspace);
  const nameLock = scope.doc("account_configuration", "name-lock");
  const categories = scope.collection("account_categories");
  const items = scope.collection("account_items");
  return runTransaction(db, async tx => {
    await tx.get(nameLock);
    const [categorySnap, itemSnap] = await Promise.all([
      getDocsFromServer(categories), getDocsFromServer(items),
    ]);
    const categoryRows = categorySnap.docs.map(row => ({ ...row.data(), id: row.id }));
    const itemRows = itemSnap.docs.map(row => ({ ...row.data(), id: row.id }));
    const writes = [];
    let added = 0;
    let skipped = 0;
    for (const choice of choices) {
      const code = slug(choice.name);
      const id = itemKey(type, code);
      if (itemRows.some(row => row.id === id || (row.type === type && slug(row.name) === code))) {
        skipped++; continue;
      }
      const proposedId = categoryKey(type, choice.category);
      let category = categoryRows.find(row => row.type === type && slug(row.name) === slug(choice.category));
      if (!category && categoryRows.some(row => row.id === proposedId)) {
        // A renamed category still owns its ID. Do not recreate it under its old name.
        skipped++; continue;
      }
      if (category && !category.isActive) { skipped++; continue; }
      if (!category) {
        category = { id: proposedId, name: choice.category, type, isActive: true, isDefault: false, sortOrder: 999 };
        categoryRows.push(category);
        const { id: categoryId, ...data } = category;
        writes.push([doc(categories, categoryId), data]);
      }
      writes.push([doc(items, id), {
        name: choice.name, code, categoryId: category.id, type,
        isActive: true, isDefault: false, sortOrder: 999,
      }]);
      added++;
    }
    // Read each proposed document before writing so a concurrent creation
    // cannot overwrite an existing account. The transaction retries on conflict.
    const existing = await Promise.all(writes.map(([ref]) => tx.get(ref)));
    if (existing.some(row => row.exists())) throw new Error("Accounts changed. Refresh and try again.");
    if (writes.length) touchNameLock(tx, nameLock);
    writes.forEach(([ref, data]) => tx.set(ref, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    return { added, skipped };
  });
}

// Wait for both collections before emitting a complete configuration.
export function subscribeToAccounts(workspace, onChange, onError) {
  const scope = createWorkspaceScope(workspace);
  const categories = scope.collection("account_categories");
  const items = scope.collection("account_items");
  let categoryRows, itemRows;
  const sort = (a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.name.localeCompare(b.name);
  const emit = () => {
    if (categoryRows && itemRows) onChange({ categories: categoryRows, items: itemRows });
  };
  const read = snapshot => snapshot.docs.map(entry => ({ ...entry.data(), id: entry.id })).sort(sort);
  const stopCategories = onSnapshot(categories, snapshot => { categoryRows = read(snapshot); emit(); }, onError);
  const stopItems = onSnapshot(items, snapshot => { itemRows = read(snapshot); emit(); }, onError);
  return () => { stopCategories(); stopItems(); };
}

// Serialize name changes and creations to avoid duplicate display names.
async function checkName(transaction, nameLock, collectionRef, type, name, exceptId) {
  await transaction.get(nameLock);
  const snapshot = await getDocsFromServer(collectionRef);
  if (snapshot.docs.some(row => row.id !== exceptId && row.data().type === type && slug(row.data().name) === slug(name))) {
    throw new Error('An account with this name already exists.');
  }
}
const touchNameLock = (transaction, nameLock) => transaction.set(nameLock, { updatedAt: serverTimestamp() });

export async function createCategory(workspace, { name, type }) {
  const scope = createWorkspaceScope(workspace);
  if (!workspace.can?.("accounts.manage")) throw new Error("Account management permission is required.");
  const categories = scope.collection("account_categories");
  const nameLock = scope.doc("account_configuration", "name-lock");
  validateType(type);
  name = required(name);
  const id = categoryKey(type, name);
  await runTransaction(db, async transaction => {
    const ref = doc(categories, id);
    if ((await transaction.get(ref)).exists()) throw new Error('This category already exists.');
    await checkName(transaction, nameLock, categories, type, name);
    touchNameLock(transaction, nameLock);
    transaction.set(ref, { name, type, isDefault: false, isActive: true, sortOrder: 999, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  });
  return id;
}

export async function createItem(workspace, { name, categoryId }) {
  const scope = createWorkspaceScope(workspace);
  if (!workspace.can?.("accounts.manage")) throw new Error("Account management permission is required.");
  const categories = scope.collection("account_categories");
  const nameLock = scope.doc("account_configuration", "name-lock");
  const items = scope.collection("account_items");
  name = required(name);
  return runTransaction(db, async transaction => {
    const category = await transaction.get(doc(categories, categoryId));
    if (!category.exists() || !category.data().isActive) throw new Error('Select an active category.');
    const { type } = category.data();
    validateType(type);
    const code = slug(name);
    const id = itemKey(type, code);
    const ref = doc(items, id);
    if ((await transaction.get(ref)).exists()) throw new Error('An item with this accounting code already exists.');
    await checkName(transaction, nameLock, items, type, name);
    touchNameLock(transaction, nameLock);
    transaction.set(ref, { name, code, categoryId, type, isDefault: false, isActive: true, sortOrder: 999, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    return id;
  });
}

// Rename display labels only; historical snapshots and codes remain intact.
async function renameAccount(workspace, collectionName, id, name) {
  const scope = createWorkspaceScope(workspace);
  if (!workspace.can?.("accounts.manage")) throw new Error("Account management permission is required.");
  const collectionRef = scope.collection(collectionName);
  const nameLock = scope.doc("account_configuration", "name-lock");
  name = required(name);
  await runTransaction(db, async transaction => {
    const ref = doc(collectionRef, id);
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('Account record not found.');
    await checkName(transaction, nameLock, collectionRef, snapshot.data().type, name, id);
    touchNameLock(transaction, nameLock);
    transaction.update(ref, { name, updatedAt: serverTimestamp() });
  });
}
export const renameCategory = (workspace, id, name) => renameAccount(workspace, "account_categories", id, name);
export const renameItem = (workspace, id, name) => renameAccount(workspace, "account_items", id, name);

/**
 * Check saved form links and current or scheduled assessment revisions before
 * archiving. Historical postings themselves remain untouched.
 */
async function archiveDependencies(tx, scope, collectionName, id, record, itemRefs, assessmentRefs) {
  const categoryIds = collectionName === "account_categories" ? [id] : [];
  const children = await Promise.all(itemRefs.map(ref => tx.get(ref)));
  const itemIds = collectionName === "account_items" ? [id] : children
    .filter(row => row.exists() && row.data().categoryId === id)
    .map(row => row.id);
  const forms = [];
  if (record.type === "income") {
    for (const [formId, name] of [["sundayOfferingForm", "Sunday Service"], ["midweekOfferingForm", "Midweek & Special Events"]]) {
      const snap = await tx.get(scope.doc("configurations", formId));
      if (snap.exists()) forms.push({ name, fields: snap.data().fields });
    }
  }
  const assessments = [];
  for (const ref of assessmentRefs) {
    const snap = await tx.get(ref);
    if (!snap.exists()) continue;
    const head = snap.data();
    assessments.push(head);
    // A scheduled change may leave the prior revision active until its
    // effective date. Check that revision as well.
    const parts = new Intl.DateTimeFormat("en", {
      timeZone: "Africa/Accra", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date());
    const value = key => parts.find(part => part.type === key).value;
    const today = `${value("year")}-${value("month")}-${value("day")}`;
    if (head.effectiveFrom > today && head.previousEffectiveRevision != null) {
      const prior = await tx.get(doc(ref, "revisions", String(head.previousEffectiveRevision)));
      if (prior.exists()) assessments.push(prior.data());
    }
  }
  return accountDependencies({ itemIds, categoryIds, forms, assessments });
}

/**
 * Archive without deleting the accounting identity. A category hides all
 * its items; restoring the category does not restore individually archived items.
 */
async function setActive(workspace, collectionName, id, isActive) {
  const scope = createWorkspaceScope(workspace);
  if (!workspace.can?.("accounts.manage")) throw new Error("Account management permission is required.");
  const collectionRef = scope.collection(collectionName);
  const nameLock = scope.doc("account_configuration", "name-lock");
  await runTransaction(db, async transaction => {
    await transaction.get(nameLock);
    const ref = doc(collectionRef, id);
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('Account record not found.');
    // Discover dependent records again on a retry. The name lock coordinates
    // client-side account creation, renaming, archive and restore operations.
    const itemRefs = !isActive && collectionName === "account_categories" ?
      (await getDocsFromServer(scope.collection("account_items"))).docs
        .filter(row => row.data().categoryId === id).map(row => row.ref) : [];
    const assessmentRefs = !isActive ?
      (await getDocsFromServer(scope.collection("assessment_configurations"))).docs.map(row => row.ref) : [];
    if (!isActive) {
      const links = await archiveDependencies(transaction, scope, collectionName, id, snapshot.data(), itemRefs, assessmentRefs);
      if (links.length) {
        const labels = links.map(link => `${link.section} — ${link.name}`).join("; ");
        throw new Error(`This account is still in use: ${labels}. Update those settings before archiving.`);
      }
    } else if (collectionName === "account_items") {
      const category = await transaction.get(scope.doc("account_categories", snapshot.data().categoryId));
      if (!category.exists() || !category.data().isActive) throw new Error("Restore the parent category first.");
    }
    touchNameLock(transaction, nameLock);
    transaction.update(ref, { isActive, updatedAt: serverTimestamp() });
  });
}
export const archiveCategory = (workspace, id) => setActive(workspace, "account_categories", id, false);
export const archiveItem = (workspace, id) => setActive(workspace, "account_items", id, false);
export const restoreCategory = (workspace, id) => setActive(workspace, "account_categories", id, true);
export const restoreItem = (workspace, id) => setActive(workspace, "account_items", id, true);

// Adapter for the existing form configuration shape.
export function getAccountOptions({ categories: categoryRows, items: itemRows }) {
  const result = { income: Object.create(null), expense: Object.create(null) };
  for (const category of categoryRows) {
    if (!category.isActive) continue;
    result[category.type][category.name] = itemRows.filter(item => item.isActive && item.categoryId === category.id && item.type === category.type).map(item => ({ value: item.code, label: item.name, accountItemId: item.id, categoryId: category.id }));
  }
  return result;
}
