// Reporting-only opening totals. Never create cash, ledger, assessment,
// obligation or transaction documents from imported cumulative figures.
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");

const MAX_ITEMS = 500;
const MAX_CENTS = 1000000000000;
const fail = (message) => {
  throw new HttpsError("invalid-argument", message);
};
const conflict = (message) => {
  throw new HttpsError("failed-precondition", message);
};
const deny = () => {
  throw new HttpsError("permission-denied",
      "Parish administrator contributor access required.");
};
const id = (v) => typeof v === "string" && v.length > 0 &&
  v.length <= 200 && v.trim() === v && !v.includes("/") &&
  ![".", ".."].includes(v);
const label = (v) => typeof v === "string" && v.trim().length > 0 &&
  v.length <= 200;
const validDate = (v) => typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= "1900-01-01" &&
  Number.isFinite(Date.parse(v + "T00:00:00Z")) &&
  new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v;
const cents = (v) => Number.isSafeInteger(v) && v > 0 && v <= MAX_CENTS;
const accountType = (v) => ["income", "expense"].includes(v);

/**
 * A historical total includes every movement through the cutoff day. Only
 * positive item totals are stored; an omitted item has a zero baseline.
 * @param {Object} p Submitted settings.
 * @param {string} today Ghana calendar date.
 */
function validateDraft(p, today) {
  if (!validDate(p.startDate) || !validDate(p.throughDate) ||
      p.startDate > p.throughDate || p.throughDate > today) {
    fail("Choose a historical start date and last date included.");
  }
  if (p.confirmed !== true) {
    fail("Confirm the historical figures include the entire stated period.");
  }
  if (!Array.isArray(p.balances) || p.balances.length > MAX_ITEMS ||
      p.balances.some((r) => !r ||
        !id(r.accountItemId) || !cents(r.amountCents)) ||
      new Set(p.balances.map((r) => r.accountItemId)).size !==
        p.balances.length) {
    fail("Enter valid unique account totals (up to 500 nonzero items).");
  }
}

/**
 * Snapshot only trusted chart identities. A removed chart item retains its
 * previously saved identity; it can be preserved or removed, not reassigned.
 * @param {Object} item Current chart item.
 * @param {Object} row Submitted amount and item ID.
 * @param {Object|undefined} old Previously saved item.
 * @return {Object} Snapshot with canonical chart identity.
 */
function snapshotAccount(item, row, old) {
  if (!item) {
    if (old && old.amountCents === row.amountCents) return old;
    fail("An account is no longer available. Preserve or clear its balance.");
  }
  if (!accountType(item.type) || !label(item.name) || !label(item.code) ||
      !id(item.categoryId) || (old && old.type !== item.type)) {
    conflict("An account has an invalid or changed accounting identity.");
  }
  return {accountItemId: row.accountItemId, type: item.type,
    name: item.name.trim(), code: item.code.trim(),
    categoryId: item.categoryId, amountCents: row.amountCents};
}

/**
 * Keep the current configuration and a compact immutable audit of changes.
 * Amounts are integers in pesewas and never inferred from names.
 * @param {Object|null} old Saved settings before the change.
 * @param {Object} next Validated settings.
 * @return {Array<Object>} Changed balances.
 */
function balanceChanges(old, next) {
  const before = new Map((old?.balances || [])
      .map((r) => [r.accountItemId, r]));
  const after = new Map(next.balances.map((r) => [r.accountItemId, r]));
  const changes = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(key);
    const b = after.get(key);
    if ((a?.amountCents || 0) !== (b?.amountCents || 0)) {
      const row = b || a;
      changes.push({accountItemId: key, name: row.name, type: row.type,
        beforeCents: a?.amountCents || 0,
        afterCents: b?.amountCents || 0});
    }
  }
  return changes;
}
const metadata = (v) => ({enabled: v?.enabled === true,
  startDate: v?.startDate || null, throughDate: v?.throughDate || null,
  incomeCents: (v?.balances || []).filter((r) => r.type === "income")
      .reduce((n, r) => n + r.amountCents, 0),
  expenseCents: (v?.balances || []).filter((r) => r.type === "expense")
      .reduce((n, r) => n + r.amountCents, 0)});

exports.saveToDateBalances = onCall(async (request) => {
  if (!request.auth || request.auth.token.email_verified !== true) deny();
  const p = request.data || {};
  const uid = request.auth.uid;
  const reason = typeof p.reason === "string" ? p.reason.trim() : "";
  if (!id(p.organizationId) || typeof p.enabled !== "boolean" ||
      !Number.isSafeInteger(p.expectedRevision) || p.expectedRevision < 0 ||
      reason.length < 3 || reason.length > 500) {
    fail("A valid settings revision and reason for the change are required.");
  }
  // Ghana uses UTC; the cutoff is inclusive and cannot be in the future.
  if (p.enabled) validateDraft(p, new Date().toISOString().slice(0, 10));
  const db = getFirestore();
  return db.runTransaction(async (tx) => {
    const profile = (await tx.get(db.collection("users").doc(uid))).data();
    if (!profile || profile.access !== true || profile.status !== "active" ||
        profile.role !== "admin" || profile.accessLevel !== "contributor" ||
        profile.accessScope !== "own" ||
        profile.organizationId !== p.organizationId ||
        !id(profile.tenantId) || !id(profile.membershipId)) deny();
    const org = db.collection("organizations").doc(p.organizationId);
    const [mSnap, tSnap, oSnap] = await Promise.all([
      tx.get(db.collection("memberships").doc(profile.membershipId)),
      tx.get(db.collection("tenants").doc(profile.tenantId)),
      tx.get(org),
    ]);
    const m = mSnap.data();
    const o = oSnap.data();
    if (!m || m.userId !== uid || m.status !== "active" ||
        ["organizationId", "tenantId", "role", "accessLevel", "accessScope"]
            .some((k) => m[k] !== profile[k]) ||
        tSnap.data()?.status !== "active" || !o || o.status !== "active" ||
        o.tenantId !== profile.tenantId ||
        !["parish", "church", "branch"].includes(o.type)) deny();
    const ref = org.collection("configurations").doc("toDateBalances");
    const old = (await tx.get(ref)).data() || null;
    if ((old?.revision ?? 0) !== p.expectedRevision) {
      conflict("Settings changed. Reopen the editor and review them.");
    }
    if (!p.enabled && !old?.enabled) conflict("To-date balances are off.");
    let next;
    if (p.enabled) {
      const previous = new Map((old?.balances || [])
          .map((r) => [r.accountItemId, r]));
      const accountRefs = p.balances.map((r) =>
        org.collection("account_items").doc(r.accountItemId));
      const snapshots = accountRefs.length ? await tx.getAll(...accountRefs) :
        [];
      const chart = new Map(snapshots.map((s) => [s.id, s.data()]));
      const balances = p.balances.map((r) => snapshotAccount(
          chart.get(r.accountItemId), r, previous.get(r.accountItemId)))
          .sort((a, b) => a.accountItemId.localeCompare(b.accountItemId));
      next = {enabled: true, startDate: p.startDate,
        throughDate: p.throughDate, balances};
    } else {
      // Disabling retains the historical figures for later reactivation.
      next = {enabled: false, startDate: old.startDate,
        throughDate: old.throughDate, balances: old.balances};
    }
    const before = metadata(old);
    const after = metadata(next);
    const changes = balanceChanges(old, next);
    if (JSON.stringify(before) === JSON.stringify(after) && !changes.length) {
      conflict("No historical balance settings have changed.");
    }
    const revision = p.expectedRevision + 1;
    if (!Number.isSafeInteger(revision)) conflict("Invalid revision.");
    const editor = [profile.displayName, request.auth.token.name,
      profile.email, request.auth.token.email].find(label) || uid;
    const timestamp = FieldValue.serverTimestamp();
    tx.set(ref, {...next, schemaVersion: 1, revision, updatedAt: timestamp,
      editedByUid: uid, editedByName: editor});
    tx.create(org.collection("audit_logs").doc(), {
      action: "to-date-balances-saved", organizationId: p.organizationId,
      configurationId: "toDateBalances", revision, reason,
      editedByUid: uid, editedByName: editor, editedAt: timestamp,
      before, after, changes,
    });
    return {revision};
  });
});
