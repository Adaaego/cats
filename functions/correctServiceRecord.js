/* eslint-disable max-len, require-jsdoc, object-curly-spacing, indent, operator-linebreak */
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");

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

// Historical snapshots, not the current collection configuration, determine
// which accounts and fields a correction belongs to.
function buildCorrectionPlan(record, ledgerDocs, payload) {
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
  if (!Array.isArray(payload.collections) || payload.collections.length !== record.collections.length) {
    reject("Submit every original collection field.");
  }
  const values = new Map();
  for (const entry of payload.collections) {
    if (!entry || !validId(entry.fieldId) || values.has(entry.fieldId)) {
      reject("Invalid or duplicate collection reference.");
    }
    values.set(entry.fieldId, submittedCents(entry.amount));
  }
  const fields = new Map();
  for (const field of record.collections) {
    if (!field || !validId(field.collectionFieldId) || fields.has(field.collectionFieldId) ||
        !values.has(field.collectionFieldId) || !validId(field.accountItemId) ||
        typeof field.collectionName !== "string" || !field.collectionName.trim() ||
        typeof field.budgetCode !== "string" || !field.budgetCode ||
        typeof field.accountName !== "string" || typeof field.itemCategory !== "string" ||
        !("categoryId" in field) || !("semanticKey" in field)) {
      inconsistent("The original collection fields are incomplete or do not match.");
    }
    fields.set(field.collectionFieldId, field);
  }
  const ledger = new Map();
  // Refuse mismatched records rather than guessing which wallet or ledger line
  // should be changed. Each positive collection must have exactly one posting.
  for (const doc of ledgerDocs) {
    const line = doc.data();
    const field = fields.get(line.collectionFieldId);
    if (!field || ledger.has(line.collectionFieldId) || line.entryType !== "income" ||
        line.sourceCollection !== "service-records" ||
        line.walletId !== record.sourceWalletId || line.date !== record.date ||
        line.accountItemId !== field.accountItemId || line.budgetCode !== field.budgetCode ||
        line.categoryId !== field.categoryId ||
        recordedCents(line.amount) !== recordedCents(field.amount)) {
      inconsistent("The linked ledger does not match the service record. No changes were saved.");
    }
    ledger.set(line.collectionFieldId, doc);
  }
  let previousTotal = 0;
  let nextTotal = 0;
  const changes = [];
  const collections = [];
  const legacy = {offering: 0, childrenOffering: 0, contributions: 0, tithe: 0};
  for (const field of record.collections) {
    const fieldId = field.collectionFieldId;
    const old = recordedCents(field.amount);
    const next = values.get(fieldId);
    const doc = ledger.get(fieldId);
    if (old > 0 && !doc) {
      inconsistent("A collection is missing its original ledger entry. No changes were saved.");
    }
    previousTotal += old;
    nextTotal += next;
    collections.push({...field, amount: next / 100});
    const key = field.semanticKey === "offering" ? "offering" :
      field.semanticKey === "children_offering" ? "childrenOffering" :
      field.semanticKey === "tithe" ? "tithe" :
      fieldId === "sunday-contributions" ? "contributions" : null;
    if (key) {
      legacy[key] += next;
    }
    if (old !== next) {
      changes.push({field, old, next, doc});
    }
  }
  if (!Number.isSafeInteger(previousTotal) || !Number.isSafeInteger(nextTotal) ||
      previousTotal !== recordedCents(record.totalAmount)) {
    inconsistent("The saved total does not match the original collections. No changes were saved.");
  }
  if (!changes.length) {
    reject("Change at least one collection amount.");
  }
  return {revision: revision + 1, previousTotal, nextTotal, changes, collections,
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
  return db.runTransaction(async (tx) => {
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
    const [wallet, linked] = await Promise.all([
      tx.get(org.collection("wallets").doc(record.sourceWalletId)),
      tx.get(org.collection("unified_ledger").where("sourceRecordId", "==", ref.id)),
    ]);
    const plan = buildCorrectionPlan(record, linked.docs.filter((doc) =>
      doc.data().sourceCollection === "service-records"), p);
    const w = wallet.data();
    const balance = moneyCents(w?.currentBalance ?? w?.value ?? w?.balance);
    const delta = plan.nextTotal - plan.previousTotal;
    if (!w || balance === null || !Number.isSafeInteger(balance + delta)) {
      inconsistent("The original wallet is unavailable or has an invalid balance.");
    }
    const editor = [profile.displayName, profile.email, request.auth.token.email]
        .find((value) => typeof value === "string" && value.trim()) || uid;
    const auditRef = org.collection("audit_logs").doc();
    const changes = [];

    // Never overwrite the original recorder or service date. A previously zero
    // collection has no ledger line, so create one using the original snapshot.
    for (const change of plan.changes) {
      const {field, old, next, doc} = change;
      const lineRef = doc?.ref || org.collection("unified_ledger").doc();
      const correction = {amount: next / 100, correctionRevision: plan.revision,
        lastCorrectedAt: stamp(), lastCorrectionId: auditRef.id};
      if (doc) {
        // Keep a zero-valued posting for traceability rather than deleting its ID.
        tx.update(lineRef, correction);
      } else {
        tx.create(lineRef, {...field, ...correction, date: record.date,
          monthKey: record.date.slice(0, 7), entryType: "income",
          sourceCollection: "service-records", sourceRecordId: ref.id,
          walletId: record.sourceWalletId, walletName: record.sourceWalletName || w.name || "",
          submittedByUid: record.submittedByUid, timestamp: record.timestamp,
          recordedBy: record.recordedBy || record.approvedBy || "",
          configurationRevision: record.configurationRevision ?? 0,
          collectionFormId: record.collectionFormId || (record.serviceType === "sunday" ?
            "sundayOfferingForm" : "midweekOfferingForm"),
          description: field.collectionName, lineItem: field.collectionName,
          serviceType: record.serviceType, eventName: record.eventName || "",
          serviceDay: record.serviceDay || new Date(record.date + "T12:00:00Z")
              .toLocaleDateString("en-GB", {weekday: "long", timeZone: "UTC"})});
      }
      changes.push({collectionFieldId: field.collectionFieldId,
        collectionName: field.collectionName, accountName: field.accountName,
        oldAmount: old / 100, newAmount: next / 100, ledgerId: lineRef.id});
    }
    tx.update(ref, {...plan.legacy, collections: plan.collections,
      totalAmount: plan.nextTotal / 100, correctionRevision: plan.revision,
      lastCorrectedAt: stamp(), lastCorrectedByUid: uid, lastCorrectedByName: editor});
    if (delta !== 0) {
      tx.update(wallet.ref, {previousBalance: balance / 100,
        currentBalance: (balance + delta) / 100, value: (balance + delta) / 100,
        lastUpdated: stamp()});
    }
    // An immutable audit entry is committed with every financial change.
    // The original author and attendance session are never written here.
    tx.create(auditRef, {action: "service-record-correction", serviceRecordId: ref.id,
      organizationId: profile.organizationId, revision: plan.revision,
      reason, editedByUid: uid, editedByName: editor, editedAt: stamp(),
      serviceDate: record.date, serviceType: record.serviceType,
      serviceNumber: record.serviceNumber || "1", walletId: record.sourceWalletId,
      walletName: record.sourceWalletName || w.name || "",
      previousTotal: plan.previousTotal / 100, newTotal: plan.nextTotal / 100,
      walletDelta: delta / 100, previousWalletBalance: balance / 100,
      newWalletBalance: (balance + delta) / 100, changes});
    return {recordId: ref.id, revision: plan.revision, auditId: auditRef.id};
  });
});
