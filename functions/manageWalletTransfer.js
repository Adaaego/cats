/* eslint-disable max-len, require-jsdoc, object-curly-spacing, indent, operator-linebreak */
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");
const {createHash} = require("node:crypto");

const fail = (message) => {
  throw new HttpsError("invalid-argument", message);
};
const conflict = (message) => {
  throw new HttpsError("failed-precondition", message);
};
const deny = () => {
  throw new HttpsError("permission-denied", "Administrator contributor access required.");
};
const stamp = () => FieldValue.serverTimestamp();
function id(v) {
  if (typeof v !== "string" || !v || v.length > 200 || v.trim() !== v || v.includes("/") || [".", ".."].includes(v)) {
    fail("Invalid reference.");
  }
  return v;
}
function text(v, required = true) {
  if (typeof v !== "string" || v.length > 300 || (required && !v.trim())) {
    fail("Enter valid text (up to 300 characters).");
  }
  return v.trim();
}
function cents(v) {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 100000000 ||
      Math.abs(v * 100 - Math.round(v * 100)) > 0.00001) {
    fail("Enter a valid amount with up to two decimal places.");
  }
  return Math.round(v * 100);
}
function dateValue(v) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    fail("Choose a valid date.");
  }
  const d = new Date(v + "T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== v || v > new Date().toISOString().slice(0, 10)) {
    fail("Choose a valid date that is not in the future.");
  }
  return v;
}

// The callable owns all writes. A profile, membership and organisation must
// agree before any transaction data can be read or changed.
async function authorize(tx, db, request, organizationId) {
  if (!request.auth || request.auth.token.email_verified !== true) {
    deny();
  }
  const uid = request.auth.uid;
  const profile = (await tx.get(db.collection("users").doc(uid))).data();
  if (!profile || profile.access !== true || profile.status !== "active" ||
      profile.role !== "admin" || profile.accessLevel !== "contributor" ||
      profile.accessScope !== "own" || profile.organizationId !== organizationId) {
    deny();
  }
  const org = db.collection("organizations").doc(id(organizationId));
  const [member, tenant, organization] = await Promise.all([
    tx.get(db.collection("memberships").doc(id(profile.membershipId))),
    tx.get(db.collection("tenants").doc(id(profile.tenantId))),
    tx.get(org),
  ]);
  const m = member.data();
  const o = organization.data();
  if (!m || m.userId !== uid || m.status !== "active" ||
      ["organizationId", "tenantId", "role", "accessLevel", "accessScope"].some((k) => m[k] !== profile[k]) ||
      tenant.data()?.status !== "active" || !o || o.status !== "active" ||
      o.tenantId !== profile.tenantId || !["parish", "church", "branch"].includes(o.type)) {
    deny();
  }
  return {org, uid, actor: text(profile.displayName || request.auth.token.name || request.auth.token.email || uid)};
}
async function readAccount(tx, org, itemId) {
  const item = (await tx.get(org.collection("account_items").doc(id(itemId)))).data();
  if (!item?.isActive || item.type !== "expense") {
    fail("Select an active expense account for the charge.");
  }
  const category = (await tx.get(org.collection("account_categories").doc(id(item.categoryId)))).data();
  if (!category?.isActive || category.type !== "expense") {
    fail("The charge account category is unavailable.");
  }
  return {categoryId: item.categoryId, accountItemId: itemId,
    itemCategory: text(category.name), expenseType: text(item.name), expenseCode: text(item.code)};
}
function walletBalance(snap, date) {
  const w = snap.data();
  if (!w || w.status === "archived" || w.isActive === false) {
    fail("A selected wallet is unavailable.");
  }
  const created = w.createdAt?.toDate?.();
  if (created && date < created.toISOString().slice(0, 10)) {
    fail("The transfer date cannot precede either wallet's creation.");
  }
  const value = w.currentBalance ?? w.value ?? w.balance;
  if (typeof value !== "number" || !Number.isFinite(value) || !Number.isSafeInteger(Math.round(value * 100)) ||
      Math.abs(value * 100 - Math.round(value * 100)) > 0.00001) {
    conflict("A wallet balance is invalid. Review it before transferring funds.");
  }
  return {name: text(w.name), balance: Math.round(value * 100)};
}

// Transfer principal belongs to the transfer register, not the income or
// expense ledger. Only a real charge creates an expense and its ledger line.
// Cash reporting replays both sides of each transfer independently.
exports.manageWalletTransfer = onCall(async (request) => {
  const p = request.data || {};
  const organizationId = id(p.organizationId);
  const action = p.action;
  if (!["create", "correct"].includes(action)) {
    fail("Invalid transfer action.");
  }
  const correcting = action === "correct";
  const amount = cents(p.amount);
  const charge = cents(p.charge ?? 0);
  const reason = correcting ? text(p.reason) : "";
  if (!correcting && !amount) {
    fail("Enter an amount greater than zero.");
  }
  const operationId = id(p.operationId);
  const input = correcting ?
    {action, transferId: id(p.transferId), revision: p.expectedRevision, amount, charge, reason, account: p.accountItemId || null} :
    {action, from: id(p.fromWalletId), to: id(p.toWalletId), date: dateValue(p.date), amount, charge,
      note: text(p.note ?? "", false), account: p.accountItemId || null};
  const fingerprint = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  const db = getFirestore();
  return db.runTransaction(async (tx) => {
    const {org, uid, actor} = await authorize(tx, db, request, organizationId);
    const operation = org.collection("wallet_transfer_operations").doc(operationId);
    const prior = (await tx.get(operation)).data();
    if (prior) {
      if (prior.uid !== uid || prior.fingerprint !== fingerprint) {
        conflict("This submission reference is already in use.");
      }
      return prior.result;
    }
    const ref = correcting ? org.collection("wallet_transfers").doc(input.transferId) : org.collection("wallet_transfers").doc();
    const old = correcting ? (await tx.get(ref)).data() : null;
    if (correcting && (!old || !Number.isSafeInteger(old.revision) || old.revision !== input.revision)) {
      conflict("This transfer changed. Reopen it before correcting.");
    }
    const date = correcting ? dateValue(old.date) : input.date;
    const from = correcting ? id(old.fromWalletId) : input.from;
    const to = correcting ? id(old.toWalletId) : input.to;
    if (from === to) {
      fail("Choose two different wallets.");
    }
    const oldAmount = old ? cents(old.amount) : 0;
    const oldCharge = old ? cents(old.charge) : 0;
    if (correcting && amount === oldAmount && charge === oldCharge) {
      fail("There is no amount or charge to correct.");
    }
    if (old && (!old.submittedByUid || !old.recordedBy || !old.timestamp)) {
      conflict("Original transfer attribution is missing.");
    }
    const [fromSnap, toSnap] = await Promise.all([
      tx.get(org.collection("wallets").doc(from)),
      tx.get(org.collection("wallets").doc(to)),
    ]);
    const source = walletBalance(fromSnap, date);
    const destination = walletBalance(toSnap, date);
    // Apply only the difference to today's balances. Do not deduct the entire
    // corrected transfer again or modify its original recording identity.
    const nextFrom = source.balance - (amount - oldAmount) - (charge - oldCharge);
    const nextTo = destination.balance + amount - oldAmount;
    if (!Number.isSafeInteger(nextFrom) || !Number.isSafeInteger(nextTo) || nextFrom < 0 || nextTo < 0) {
      conflict("Insufficient wallet balance to record this transfer or correction.");
    }

    let feeAccount = old?.feeAccount || null;
    let feeExpense = null;
    let feeLedger = null;
    const hadFee = Boolean(old?.feeExpenseId || old?.feeLedgerId);
    if (hadFee) {
      if (!old.feeExpenseId || !old.feeLedgerId || !feeAccount) {
        conflict("Original charge links are incomplete.");
      }
      feeExpense = org.collection("expenses").doc(id(old.feeExpenseId));
      feeLedger = org.collection("unified_ledger").doc(id(old.feeLedgerId));
      const [expenseSnap, ledgerSnap] = await Promise.all([tx.get(feeExpense), tx.get(feeLedger)]);
      const expense = expenseSnap.data();
      const ledger = ledgerSnap.data();
      if (!expense || !ledger || expense.transferId !== ref.id || ledger.transferId !== ref.id ||
          ledger.sourceRecordId !== feeExpense.id || ledger.sourceCollection !== "expenses" ||
          ledger.entryType !== "expense" || ledger.walletId !== from || expense.sourceWalletId !== from ||
          expense.date !== date || ledger.date !== date || expense.accountItemId !== feeAccount.accountItemId ||
          ledger.accountItemId !== feeAccount.accountItemId ||
          cents(expense.amount) !== oldCharge || cents(ledger.amount) !== oldCharge) {
        conflict("Original charge entries do not reconcile. No changes were made.");
      }
    } else {
      if (oldCharge) {
        conflict("Original charge links are missing.");
      }
      if (charge) {
        feeAccount = await readAccount(tx, org, input.account);
        feeExpense = org.collection("expenses").doc();
        feeLedger = org.collection("unified_ledger").doc();
      }
    }
    const revision = correcting ? old.revision + 1 : 0;
    const patch = {amount: amount / 100, charge: charge / 100, revision, feeAccount,
      feeExpenseId: feeExpense?.id || null, feeLedgerId: feeLedger?.id || null};
    // All reads have completed. Wallets, charge records, transfer and audit
    // commit atomically, including the idempotency receipt for network retries.
    tx.update(fromSnap.ref, {previousBalance: source.balance / 100, currentBalance: nextFrom / 100, value: nextFrom / 100, lastUpdated: stamp()});
    tx.update(toSnap.ref, {previousBalance: destination.balance / 100, currentBalance: nextTo / 100, value: nextTo / 100, lastUpdated: stamp()});
    if (feeExpense) {
      if (hadFee) {
        const update = {amount: charge / 100, correctionRevision: revision, updatedAt: stamp()};
        tx.update(feeExpense, update);
        tx.update(feeLedger, update);
      } else {
        // If a charge is added during a correction, attribute that expense to
        // the editor who actually recorded it, rather than inventing an actor.
        const common = {...feeAccount, transferId: ref.id, date,
          description: "Wallet transfer charge", amount: charge / 100,
          approvedBy: actor, paidBy: actor, recordedBy: actor,
          submittedByUid: uid, timestamp: stamp()};
        tx.create(feeExpense, {...common, sourceWalletId: from, sourceWalletName: source.name});
        tx.create(feeLedger, {...common, entryType: "expense", budgetCode: feeAccount.expenseCode,
          walletId: from, walletName: source.name, sourceCollection: "expenses",
          sourceRecordId: feeExpense.id, monthKey: date.slice(0, 7)});
      }
    }
    if (correcting) {
      tx.update(ref, {...patch, updatedAt: stamp()});
      tx.create(org.collection("audit_logs").doc(), {
        action: "wallet-transfer-correction", transferId: ref.id, revision, reason,
        correctedBy: actor, correctedByUid: uid, timestamp: stamp(),
        before: {amount: old.amount, charge: old.charge},
        after: {amount: patch.amount, charge: patch.charge},
        fromBalance: {before: source.balance / 100, after: nextFrom / 100},
        toBalance: {before: destination.balance / 100, after: nextTo / 100},
      });
    } else {
      tx.create(ref, {...patch, fromWalletId: from, fromWalletName: source.name,
        toWalletId: to, toWalletName: destination.name, date, note: input.note,
        recordedBy: actor, submittedByUid: uid, timestamp: stamp()});
    }
    const result = {transferId: ref.id, revision};
    tx.create(operation, {uid, fingerprint, result, timestamp: stamp()});
    return result;
  });
});
