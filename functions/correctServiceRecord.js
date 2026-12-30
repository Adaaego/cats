/* eslint-disable max-len, require-jsdoc, object-curly-spacing, indent, operator-linebreak */
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");
const {queueAssessmentIncome, finishAssessmentIncome} = require("./assessmentIncomeRefresh");

const reject = (message) => {
  throw new HttpsError("invalid-argument", message);
};
const inconsistent = (message) => {
  throw new HttpsError("failed-precondition", message);
};
const denied = () => {
  throw new HttpsError("permission-denied", "Administrator contributor access required.");
};
const validId = (value) => typeof value === "string" && value.length > 0 &&
  value.length <= 200 && value.trim() === value && !value.includes("/") &&
  ![".", ".."].includes(value);
const moneyCents = (value) => typeof value === "number" && Number.isFinite(value) &&
  Number.isSafeInteger(Math.round(value * 100)) &&
  Math.abs(value * 100 - Math.round(value * 100)) < 0.00001 ?
  Math.round(value * 100) : null;
const recordedCents = (value) => {
  const cents = moneyCents(value);
  if (cents === null || cents < 0) {
    inconsistent("The original financial record has an invalid amount. No changes were saved.");
  }
  return cents;
};
const submittedCents = (value) => {
  const cents = moneyCents(value);
  if (cents === null || cents < 0 || value > 100000000) {
    reject("Enter non-negative amounts with at most two decimal places.");
  }
  return cents;
};
const stamp = () => FieldValue.serverTimestamp();

// Split records retain the original wallet set, including zero allocations.
// Legacy single-wallet records are treated as a one-wallet matrix without
// rewriting their schema. A correction is a recording change, not a transfer.
function originalWallets(record) {
  if (record.walletAllocationVersion == null && record.walletAllocations == null) {
    return [{walletId: record.sourceWalletId, walletName: record.sourceWalletName || ""}];
  }
  if (record.walletAllocationVersion !== 1 || !Array.isArray(record.walletAllocations) ||
      record.walletAllocations.length < 2 || record.walletAllocations.length > 5) {
    inconsistent("This record has invalid wallet allocations.");
  }
  const rows = record.walletAllocations;
  if (rows.some((row) => !row || !validId(row.walletId) || typeof row.walletName !== "string") ||
      new Set(rows.map((row) => row.walletId)).size !== rows.length ||
      rows[0].walletId !== record.sourceWalletId) {
    inconsistent("The original wallet set is incomplete or inconsistent.");
  }
  return rows;
}

function parseAllocationRows(rows, wallets, total, original) {
  const fail = original ? inconsistent : reject;
  if (!Array.isArray(rows) || rows.length !== wallets.length) {
    fail("Allocate the full collection across its original wallets.");
  }
  const walletIds = new Set(wallets.map((wallet) => wallet.walletId));
  const values = new Map();
  for (const row of rows) {
    if (!row || !walletIds.has(row.walletId) || values.has(row.walletId)) {
      fail("Invalid or duplicate wallet allocation.");
    }
    values.set(row.walletId, original ? recordedCents(row.amount) : submittedCents(row.amount));
  }
  if (Array.from(values.values()).reduce((sum, value) => sum + value, 0) !== total) {
    fail("Wallet allocations must equal the collection amount.");
  }
  return values;
}

const allocationKey = (fieldId, walletId) => JSON.stringify([fieldId, walletId]);

// Use historical field/account snapshots and per-wallet postings, not the
// current form configuration. Never infer a missing financial link.
function buildCorrectionPlan(record, ledgerDocs, payload) {
  // Reconciliation movements are independent cash events. Until the combined
  // correction workflow exists, do not change the original allocation while
  // funds are outstanding or when a settlement reached a different wallet.
  if ((record.pendingFundsOutstandingAmount ?? 0) !== 0 || record.pendingFundsHasRedirect === true) {
    inconsistent("This service has linked pending funds or redirected settlements. Review its reconciliation history before correcting.");
  }
  const revision = record.correctionRevision ?? 0;
  if (!Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER ||
      payload.expectedRevision !== revision) {
    inconsistent("This record changed since you opened it. Reopen it and try again.");
  }
  if (!Array.isArray(record.collections) || !record.collections.length ||
      record.collections.length > 40 || !validId(record.sourceWalletId) ||
      !validId(record.submittedByUid) || !record.timestamp ||
      !["sunday", "midweek", "special"].includes(record.serviceType) ||
      typeof record.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(record.date)) {
    inconsistent("This record lacks the original financial links needed for a safe correction.");
  }
  const wallets = originalWallets(record);
  const split = wallets.length > 1;
  if (!Array.isArray(payload.collections) || payload.collections.length !== record.collections.length) {
    reject("Submit every original collection field.");
  }
  const values = new Map();
  for (const entry of payload.collections) {
    if (!entry || !validId(entry.fieldId) || values.has(entry.fieldId)) {
      reject("Invalid or duplicate collection reference.");
    }
    values.set(entry.fieldId, entry);
  }
  const fields = new Map();
  const originalAmounts = new Map();
  const requestedAmounts = new Map();
  for (const field of record.collections) {
    if (!field || !validId(field.collectionFieldId) || fields.has(field.collectionFieldId) ||
        !values.has(field.collectionFieldId) || !validId(field.accountItemId) ||
        typeof field.collectionName !== "string" || !field.collectionName.trim() ||
        typeof field.budgetCode !== "string" || !field.budgetCode ||
        typeof field.accountName !== "string" || typeof field.itemCategory !== "string" ||
        !("categoryId" in field) || !("semanticKey" in field)) {
      inconsistent("The original collection fields are incomplete or do not match.");
    }
    const entry = values.get(field.collectionFieldId);
    const old = recordedCents(field.amount);
    const next = submittedCents(entry.amount);
    if (!split && (field.walletAllocations != null || entry.walletAllocations !== undefined)) {
      inconsistent("This single-wallet record cannot change its wallet allocation.");
    }
    fields.set(field.collectionFieldId, field);
    originalAmounts.set(field.collectionFieldId, split ?
      parseAllocationRows(field.walletAllocations, wallets, old, true) :
      new Map([[record.sourceWalletId, old]]));
    requestedAmounts.set(field.collectionFieldId, split ?
      parseAllocationRows(entry.walletAllocations, wallets, next, false) :
      new Map([[record.sourceWalletId, next]]));
  }

  const ledger = new Map();
  for (const doc of ledgerDocs) {
    const line = doc.data();
    const field = fields.get(line.collectionFieldId);
    const key = allocationKey(line.collectionFieldId, line.walletId);
    const original = originalAmounts.get(line.collectionFieldId);
    if (!field || !original.has(line.walletId) || ledger.has(key) || line.entryType !== "income" ||
        line.sourceCollection !== "service-records" || line.date !== record.date ||
        line.accountItemId !== field.accountItemId || line.budgetCode !== field.budgetCode ||
        line.categoryId !== field.categoryId || recordedCents(line.amount) !== original.get(line.walletId)) {
      inconsistent("The linked ledger does not match the service record. No changes were saved.");
    }
    ledger.set(key, doc);
  }

  let previousTotal = 0;
  let nextTotal = 0;
  const changes = [];
  const collections = [];
  const beforeByWallet = new Map(wallets.map((wallet) => [wallet.walletId, 0]));
  const afterByWallet = new Map(wallets.map((wallet) => [wallet.walletId, 0]));
  const legacy = {offering: 0, childrenOffering: 0, contributions: 0, tithe: 0};
  for (const field of record.collections) {
    const fieldId = field.collectionFieldId;
    const oldTotal = recordedCents(field.amount);
    const newTotal = submittedCents(values.get(fieldId).amount);
    const allocations = [];
    previousTotal += oldTotal;
    nextTotal += newTotal;
    for (const wallet of wallets) {
      const walletId = wallet.walletId;
      const old = originalAmounts.get(fieldId).get(walletId);
      const next = requestedAmounts.get(fieldId).get(walletId);
      const doc = ledger.get(allocationKey(fieldId, walletId));
      if (old > 0 && !doc) {
        inconsistent("A collection is missing its original ledger entry. No changes were saved.");
      }
      beforeByWallet.set(walletId, beforeByWallet.get(walletId) + old);
      afterByWallet.set(walletId, afterByWallet.get(walletId) + next);
      allocations.push({walletId, walletName: wallet.walletName, amount: next / 100});
      if (old !== next) {
        changes.push({field, wallet, old, next, doc});
      }
    }
    collections.push({...field, amount: newTotal / 100, ...(split ? {walletAllocations: allocations} : {})});
    const key = field.semanticKey === "offering" ? "offering" :
      field.semanticKey === "children_offering" ? "childrenOffering" :
      field.semanticKey === "tithe" ? "tithe" :
      fieldId === "sunday-contributions" ? "contributions" : null;
    if (key) {
      legacy[key] += newTotal;
    }
  }
  if (!Number.isSafeInteger(previousTotal) || !Number.isSafeInteger(nextTotal) ||
      previousTotal !== recordedCents(record.totalAmount) ||
      (split && wallets.some((wallet) =>
        recordedCents(wallet.amount) !== beforeByWallet.get(wallet.walletId)))) {
    inconsistent("The saved total does not match the original collections and wallet allocations.");
  }
  if (!changes.length) {
    reject("Change at least one collection amount or wallet allocation.");
  }
  return {revision: revision + 1, previousTotal, nextTotal, changes, collections, split, wallets,
    beforeByWallet, afterByWallet,
    legacy: Object.fromEntries(Object.entries(legacy).map(([key, amount]) => [key, amount / 100]))};
}

exports.correctServiceRecord = onCall(async (request) => {
  if (!request.auth || request.auth.token.email_verified !== true) {
    denied();
  }
  const uid = request.auth.uid;
  const p = request.data || {};
  if (!validId(p.organizationId) || !validId(p.recordId) ||
      !Number.isSafeInteger(p.expectedRevision) || p.expectedRevision < 0 ||
      typeof p.reason !== "string" || p.reason.trim().length < 3 || p.reason.trim().length > 500) {
    reject("Provide a valid record, revision and correction reason (3–500 characters).");
  }
  const reason = p.reason.trim();
  const db = getFirestore();
  // All related documents are read before writing. Firestore retries concurrent
  // wallet changes, and the expected revision prevents overwriting another edit.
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
    const ref = org.collection("service-records").doc(p.recordId);
    const record = (await tx.get(ref)).data();
    if (!record) {
      throw new HttpsError("not-found", "Service record no longer exists.");
    }
    if (!validId(record.sourceWalletId)) {
      inconsistent("The original destination wallet is missing.");
    }
    const linked = await tx.get(org.collection("unified_ledger").where("sourceRecordId", "==", ref.id));
    const plan = buildCorrectionPlan(record, linked.docs.filter((doc) =>
      doc.data().sourceCollection === "service-records"), p);
    const walletSnaps = await Promise.all(plan.wallets.map((wallet) =>
      tx.get(org.collection("wallets").doc(wallet.walletId))));
    const reconciliations = new Map();
    for (let index = 0; index < plan.wallets.length; index++) {
      const original = plan.wallets[index];
      const wallet = walletSnaps[index];
      const w = wallet.data();
      const previous = moneyCents(w?.currentBalance ?? w?.value ?? w?.balance);
      const old = plan.beforeByWallet.get(original.walletId);
      const next = plan.afterByWallet.get(original.walletId);
      const delta = next - old;
      if (!w || previous === null || !Number.isSafeInteger(previous + delta)) {
        inconsistent("An original wallet is unavailable or has an invalid balance.");
      }
      reconciliations.set(original.walletId, {ref: wallet.ref,
        walletId: original.walletId, walletName: original.walletName || w.name || "",
        old, next, previous, delta});
    }
    const net = plan.nextTotal - plan.previousTotal;
    const editor = [profile.displayName, profile.email, request.auth.token.email]
        .find((value) => typeof value === "string" && value.trim()) || uid;
    const auditRef = org.collection("audit_logs").doc();
    const changes = [];

    // Each collection/wallet pair has at most one posting. Keep zero-valued
    // rows for traceability, and create a line only for a previously zero pair.
    for (const change of plan.changes) {
      const {field, wallet, old, next, doc} = change;
      const dest = reconciliations.get(wallet.walletId);
      const lineRef = doc?.ref || org.collection("unified_ledger").doc();
      const correction = {amount: next / 100, correctionRevision: plan.revision,
        lastCorrectedAt: stamp(), lastCorrectionId: auditRef.id};
      if (doc) {
        tx.update(lineRef, correction);
      } else {
        // Do not copy the whole distribution into an individual ledger line.
        const snapshot = {...field};
        delete snapshot.walletAllocations;
        tx.create(lineRef, {...snapshot, ...correction, date: record.date,
          monthKey: record.date.slice(0, 7), entryType: "income",
          sourceCollection: "service-records", sourceRecordId: ref.id,
          walletId: dest.walletId, walletName: dest.walletName,
          submittedByUid: record.submittedByUid, timestamp: record.timestamp,
          recordedBy: record.recordedBy || record.approvedBy || "",
          configurationRevision: record.configurationRevision ?? 0,
          collectionFormId: record.collectionFormId || (record.serviceType === "sunday" ?
            "sundayOfferingForm" : "midweekOfferingForm"),
          description: field.collectionName, lineItem: field.collectionName,
          serviceType: record.serviceType, eventName: record.eventName || "",
          ...(record.serviceFormId && record.serviceFormName ?
            {serviceFormId: record.serviceFormId, serviceFormName: record.serviceFormName} : {}),
          serviceDay: record.serviceDay || new Date(record.date + "T12:00:00Z")
              .toLocaleDateString("en-GB", {weekday: "long", timeZone: "UTC"})});
      }
      changes.push({collectionFieldId: field.collectionFieldId,
        collectionName: field.collectionName, accountName: field.accountName,
        oldAmount: old / 100, newAmount: next / 100, ledgerId: lineRef.id,
        ...(plan.split ? {walletId: dest.walletId, walletName: dest.walletName} : {})});
    }
    tx.update(ref, {...plan.legacy, collections: plan.collections,
      totalAmount: plan.nextTotal / 100, correctionRevision: plan.revision,
      lastCorrectedAt: stamp(), lastCorrectedByUid: uid, lastCorrectedByName: editor,
      ...(plan.split ? {walletAllocations: plan.wallets.map((wallet) => ({
        walletId: wallet.walletId, walletName: wallet.walletName,
        amount: plan.afterByWallet.get(wallet.walletId) / 100,
      }))} : {})});
    const walletAdjustments = [];
    for (const dest of reconciliations.values()) {
      if (dest.delta !== 0) {
        tx.update(dest.ref, {previousBalance: dest.previous / 100,
          currentBalance: (dest.previous + dest.delta) / 100,
          value: (dest.previous + dest.delta) / 100, lastUpdated: stamp()});
      }
      walletAdjustments.push({walletId: dest.walletId, walletName: dest.walletName,
        previousAllocation: dest.old / 100, newAllocation: dest.next / 100,
        walletDelta: dest.delta / 100, previousWalletBalance: dest.previous / 100,
        newWalletBalance: (dest.previous + dest.delta) / 100});
    }
    // Keep the original single-wallet audit schema intact. Split audits
    // record the actual before/after balance of every destination separately.
    const one = walletAdjustments[0];
    const walletAudit = plan.split ? {walletAdjustments} : {
      walletId: one.walletId, walletName: one.walletName,
      previousWalletBalance: one.previousWalletBalance, newWalletBalance: one.newWalletBalance,
    };
    tx.create(auditRef, {action: "service-record-correction", serviceRecordId: ref.id,
      organizationId: profile.organizationId, revision: plan.revision,
      reason, editedByUid: uid, editedByName: editor, editedAt: stamp(),
      serviceDate: record.date, serviceType: record.serviceType,
      serviceNumber: record.serviceNumber || "1", ...walletAudit,
      ...(record.serviceFormId && record.serviceFormName ?
        {serviceFormId: record.serviceFormId, serviceFormName: record.serviceFormName,
          eventName: record.eventName || ""} : {}),
      previousTotal: plan.previousTotal / 100, newTotal: plan.nextTotal / 100,
      walletDelta: net / 100, changes});
    const assessmentQueued = queueAssessmentIncome(tx, db, p.organizationId, [record.date]);
    return {recordId: ref.id, revision: plan.revision, auditId: auditRef.id, assessmentQueued};
  });
  return finishAssessmentIncome(db, p.organizationId, result);
});
