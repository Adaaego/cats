/* eslint-disable max-len, require-jsdoc, object-curly-spacing, indent, operator-linebreak */
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");
const {queueAssessmentIncome, finishAssessmentIncome} = require("./assessmentIncomeRefresh");

const invalid = (message) => {
  throw new HttpsError("invalid-argument", message);
};
const conflict = (message) => {
  throw new HttpsError("failed-precondition", message);
};
const denied = () => {
  throw new HttpsError("permission-denied", "Administrator contributor access required.");
};
const validId = (v) => typeof v === "string" && v.length > 0 && v.length <= 200 &&
  v.trim() === v && !v.includes("/") && ![".", ".."].includes(v);
const validText = (v) => typeof v === "string" && Boolean(v.trim());
const validDate = (v) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    return false;
  }
  const d = new Date(v + "T12:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const moneyCents = (v) => typeof v === "number" && Number.isFinite(v) &&
  Number.isSafeInteger(Math.round(v * 100)) &&
  Math.abs(v * 100 - Math.round(v * 100)) < 0.00001 ? Math.round(v * 100) : null;
const recorded = (v) => {
  const n = moneyCents(v);
  if (n === null || n < 0) {
    conflict("A saved financial amount is invalid. No changes were made.");
  }
  return n;
};
const requested = (v) => {
  const n = moneyCents(v);
  if (n === null || n < 0 || v > 100000000) {
    invalid("Enter valid amounts with up to two decimal places.");
  }
  return n;
};
const stamp = () => FieldValue.serverTimestamp();
const linkedFields = ["receivableId", "receivableReceiptId", "obligationId",
  "obligationPaymentId", "serviceRecordId", "serviceId", "attendanceSessionId",
  "collectionFieldId", "pendingFundId", "pendingTransactionId", "settlementId",
  "reconciliationId", "transferId"];
const isLinked = (data) => linkedFields.some((key) =>
  Object.prototype.hasOwnProperty.call(data, key));

function originalAccount(record, kind) {
  if (!validId(record.categoryId) || !validId(record.accountItemId) ||
      !validText(record.itemCategory) || !validText(record[kind + "Type"]) ||
      !validText(record[kind + "Code"])) {
    conflict("Original accounting references are missing. This older record cannot safely be corrected.");
  }
  return {categoryId: record.categoryId, accountItemId: record.accountItemId,
    itemCategory: record.itemCategory, [kind + "Type"]: record[kind + "Type"],
    [kind + "Code"]: record[kind + "Code"]};
}

/**
 * Reconcile the source total with exactly one ledger posting per original
 * wallet before applying any delta. Missing or mismatched links fail closed.
 * @param {Object} record Original financial snapshot.
 * @param {Array} docs Candidate ledger documents for the record ID.
 * @param {Object} payload Requested correction.
 * @param {string} kind Income or expense.
 * @param {string} collection Source collection name.
 * @return {Object} Validated posting plan in pesewas.
 */
function planPostings(record, docs, payload, kind, collection) {
  if (isLinked(record)) {
    conflict("This transaction belongs to a service, pledge, obligation or transfer. Correct it through its own workflow.");
  }
  const revision = record.correctionRevision ?? 0;
  if (!Number.isSafeInteger(revision) || revision < 0 ||
      revision >= Number.MAX_SAFE_INTEGER || revision !== payload.expectedRevision) {
    conflict("This transaction changed since you opened it. Close and reopen it.");
  }
  const account = originalAccount(record, kind);
  if (!validId(record.sourceWalletId) || !validText(record.sourceWalletName) ||
      !validId(record.submittedByUid) || !record.timestamp || !validDate(record.date)) {
    conflict("Original financial links or recorder metadata are unavailable.");
  }

  const oldTotal = recorded(record.amount);
  const newTotal = requested(payload.amount);
  if (!oldTotal || !newTotal) {
    invalid("The transaction must have a positive amount. Cancellations are handled separately.");
  }
  const split = record.walletAllocationVersion != null || record.walletAllocations != null;
  const wallets = split ? record.walletAllocations :
    [{walletId: record.sourceWalletId, walletName: record.sourceWalletName, amount: record.amount}];
  if ((split && record.walletAllocationVersion !== 1) ||
      !Array.isArray(wallets) || wallets.length < (split ? 2 : 1) || wallets.length > 5 ||
      wallets.some((w) => !w || !validId(w.walletId) || !validText(w.walletName)) ||
      wallets[0].walletId !== record.sourceWalletId ||
      new Set(wallets.map((w) => w.walletId)).size !== wallets.length ||
      wallets.reduce((sum, w) => sum + recorded(w.amount), 0) !== oldTotal) {
    conflict("Original wallet allocations are inconsistent.");
  }
  const next = new Map();
  if (split) {
    if (!Array.isArray(payload.walletAllocations) ||
        payload.walletAllocations.length !== wallets.length) {
      invalid("Allocate the corrected amount across the original wallets.");
    }
    for (const part of payload.walletAllocations) {
      if (!part || !wallets.some((w) => w.walletId === part.walletId) ||
          next.has(part.walletId)) {
        invalid("Only the original wallets may be used, without duplicates.");
      }
      next.set(part.walletId, requested(part.amount));
    }
    if (Array.from(next.values()).reduce((sum, n) => sum + n, 0) !== newTotal) {
      invalid("Wallet allocations must add up to the corrected total.");
    }
  } else {
    if (payload.walletAllocations !== undefined) {
      invalid("The original wallet cannot be changed here.");
    }
    next.set(wallets[0].walletId, newTotal);
  }

  const old = new Map(wallets.map((w) => [w.walletId, recorded(w.amount)]));
  const lines = new Map();
  for (const doc of docs) {
    const line = doc.data();
    // Document IDs may legitimately coincide across collections. Only the
    // exact source collection and record ID identify a posting.
    if (line.sourceCollection !== collection) {
      continue;
    }
    if (isLinked(line) || !old.has(line.walletId) || lines.has(line.walletId) ||
        line.sourceRecordId !== payload.recordId || line.entryType !== kind ||
        line.date !== record.date || line.monthKey !== record.date.slice(0, 7) ||
        line.categoryId !== account.categoryId || line.accountItemId !== account.accountItemId ||
        line.budgetCode !== account[kind + "Code"] ||
        line.submittedByUid !== record.submittedByUid ||
        recorded(line.amount) !== old.get(line.walletId)) {
      conflict("The original ledger does not match the transaction. No changes were made.");
    }
    lines.set(line.walletId, doc);
  }
  if (wallets.some((w) => old.get(w.walletId) > 0 && !lines.has(w.walletId))) {
    conflict("The original ledger links are missing. No changes were made.");
  }
  const allocations = wallets.map((w) => ({
    walletId: w.walletId, walletName: w.walletName, amount: next.get(w.walletId) / 100,
  }));
  return {oldTotal, newTotal, old, next, lines, wallets, allocations, account,
    split, revision: revision + 1};
}

exports.correctFinancialTransaction = onCall(async (request) => {
  if (!request.auth || request.auth.token.email_verified !== true) {
    denied();
  }
  const uid = request.auth.uid;
  const p = request.data || {};
  if (!validId(p.organizationId) || !validId(p.recordId) ||
      !["income", "expense"].includes(p.kind) ||
      !Number.isSafeInteger(p.expectedRevision) || p.expectedRevision < 0 ||
      !validDate(p.date) || typeof p.reason !== "string" ||
      p.reason.trim().length < 3 || p.reason.trim().length > 500 ||
      !validId(p.categoryId) || !validId(p.accountItemId)) {
    invalid("Provide a valid date, account, record, revision and reason (3–500 characters).");
  }
  const kind = p.kind;
  const collection = kind + "s";
  const db = getFirestore();
  const result = await db.runTransaction(async (tx) => {
    const profile = (await tx.get(db.collection("users").doc(uid))).data();
    if (!profile || profile.access !== true || profile.status !== "active" ||
        profile.role !== "admin" || profile.accessLevel !== "contributor" ||
        profile.accessScope !== "own" || profile.organizationId !== p.organizationId ||
        !validId(profile.tenantId) || !validId(profile.membershipId)) {
      denied();
    }
    const org = db.collection("organizations").doc(profile.organizationId);
    const [membership, tenant, organization] = await Promise.all([
      tx.get(db.collection("memberships").doc(profile.membershipId)),
      tx.get(db.collection("tenants").doc(profile.tenantId)),
      tx.get(org),
    ]);
    const m = membership.data();
    const o = organization.data();
    if (!m || m.userId !== uid || m.status !== "active" ||
        ["organizationId", "tenantId", "role", "accessLevel", "accessScope"]
            .some((key) => m[key] !== profile[key]) ||
        tenant.data()?.status !== "active" || !o || o.status !== "active" ||
        o.tenantId !== profile.tenantId || !["parish", "church", "branch"].includes(o.type)) {
      denied();
    }

    const ref = org.collection(collection).doc(p.recordId);
    const record = (await tx.get(ref)).data();
    if (!record) {
      throw new HttpsError("not-found", "This transaction no longer exists.");
    }
    const linked = await tx.get(org.collection("unified_ledger").where("sourceRecordId", "==", ref.id));
    const plan = planPostings(record, linked.docs, p, kind, collection);
    const accountChanged = p.categoryId !== plan.account.categoryId ||
      p.accountItemId !== plan.account.accountItemId;
    let account = plan.account;
    // Preserve archived/historical account snapshots unless the administrator
    // explicitly reclassifies. A new classification must be active today.
    if (accountChanged) {
      const [category, item] = await Promise.all([
        tx.get(org.collection("account_categories").doc(p.categoryId)),
        tx.get(org.collection("account_items").doc(p.accountItemId)),
      ]);
      const c = category.data();
      const i = item.data();
      if (c?.isActive !== true || i?.isActive !== true || c.type !== kind ||
          i.type !== kind || i.categoryId !== p.categoryId ||
          !validText(c.name) || !validText(i.name) || !validText(i.code)) {
        invalid("Choose an active accounting item for this type of transaction.");
      }
      account = {categoryId: p.categoryId, accountItemId: p.accountItemId,
        itemCategory: c.name, [kind + "Type"]: i.name, [kind + "Code"]: i.code};
    }
    const dateChanged = record.date !== p.date;
    if (!accountChanged && !dateChanged &&
        plan.wallets.every((w) => plan.old.get(w.walletId) === plan.next.get(w.walletId))) {
      invalid("Change at least one amount, allocation, date or account.");
    }

    const walletDocs = await Promise.all(plan.wallets.map((w) =>
      tx.get(org.collection("wallets").doc(w.walletId))));
    const walletAdjustments = plan.wallets.map((w, index) => {
      const snap = walletDocs[index];
      const data = snap.data();
      const before = moneyCents(data?.currentBalance ?? data?.value ?? data?.balance);
      const previous = plan.old.get(w.walletId);
      const next = plan.next.get(w.walletId);
      // Income increases cash; an increased expense decreases cash.
      const delta = (kind === "income" ? 1 : -1) * (next - previous);
      if (!data || before === null || !Number.isSafeInteger(before + delta)) {
        conflict("An original wallet is unavailable or its balance is invalid.");
      }
      return {walletId: w.walletId, walletName: w.walletName,
        previousAllocation: previous / 100, newAllocation: next / 100,
        walletDelta: delta / 100, previousWalletBalance: before / 100,
        newWalletBalance: (before + delta) / 100};
    });

    const auditRef = org.collection("audit_logs").doc();
    const editor = [profile.displayName, profile.email, request.auth.token.email]
        .find(validText) || uid;
    const correction = {correctionRevision: plan.revision,
      lastCorrectedAt: stamp(), lastCorrectionId: auditRef.id};
    const snapshot = (a, date, amount, allocations) => ({...a, date, amount, walletAllocations: allocations});
    const ledgerAccount = {categoryId: account.categoryId, accountItemId: account.accountItemId,
      itemCategory: account.itemCategory, [kind + "Type"]: account[kind + "Type"],
      [kind + "Code"]: account[kind + "Code"], budgetCode: account[kind + "Code"]};
    const ledgerIds = [];

    // Every read is complete. The underlying record, matching ledger rows,
    // wallet deltas and immutable audit commit in one database transaction.
    for (const w of plan.wallets) {
      const existing = plan.lines.get(w.walletId);
      const amount = plan.next.get(w.walletId) / 100;
      const patch = {...ledgerAccount, date: p.date, monthKey: p.date.slice(0, 7), amount, ...correction};
      if (existing) {
        tx.update(existing.ref, patch);
        ledgerIds.push(existing.id);
      } else if (amount > 0) {
        // A previously zero allocation has no ledger row. Attribute the new
        // posting to the original submission, never the correcting officer.
        const line = org.collection("unified_ledger").doc();
        const attribution = {};
        for (const key of ["recordedBy", "approvedBy", "description"]) {
          if (typeof record[key] === "string") {
            attribution[key] = record[key];
          }
        }
        tx.create(line, {...patch, ...attribution, entryType: kind, sourceCollection: collection,
          sourceRecordId: ref.id, walletId: w.walletId, walletName: w.walletName,
          submittedByUid: record.submittedByUid, timestamp: record.timestamp});
        ledgerIds.push(line.id);
      }
    }
    tx.update(ref, {...account, date: p.date, amount: plan.newTotal / 100,
      ...(Object.prototype.hasOwnProperty.call(record, "monthKey") ? {monthKey: p.date.slice(0, 7)} : {}),
      ...correction, lastCorrectedByUid: uid, lastCorrectedByName: editor,
      ...(plan.split ? {walletAllocations: plan.allocations} : {})});
    walletAdjustments.forEach((w, index) => {
      if (w.walletDelta !== 0) {
        tx.update(walletDocs[index].ref, {previousBalance: w.previousWalletBalance,
          currentBalance: w.newWalletBalance, value: w.newWalletBalance, lastUpdated: stamp()});
      }
    });
    tx.create(auditRef, {action: "financial-transaction-correction",
      transactionId: ref.id, sourceCollection: collection, kind,
      organizationId: profile.organizationId, revision: plan.revision,
      reason: p.reason.trim(), editedByUid: uid, editedByName: editor, editedAt: stamp(),
      originalSubmittedByUid: record.submittedByUid,
      before: snapshot(plan.account, record.date, plan.oldTotal / 100, plan.wallets.map((w) => ({
        walletId: w.walletId, walletName: w.walletName, amount: w.amount,
      }))),
      after: snapshot(account, p.date, plan.newTotal / 100, plan.allocations),
      previousTotal: plan.oldTotal / 100, newTotal: plan.newTotal / 100,
      walletAdjustments, ledgerIds});
    const assessmentQueued = kind === "income" && queueAssessmentIncome(tx, db, p.organizationId, [record.date, p.date]);
    return {recordId: ref.id, revision: plan.revision, auditId: auditRef.id, assessmentQueued};
  });
  return finishAssessmentIncome(db, p.organizationId, result);
});
