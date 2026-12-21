/* eslint-disable max-len, require-jsdoc, object-curly-spacing, indent, operator-linebreak */
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");
const {createHash} = require("node:crypto");

const fail = (message) => {
  throw new HttpsError("invalid-argument", message);
};
const denied = () => {
  throw new HttpsError("permission-denied", "Authorized finance contributor access required.");
};
const id = (v) => {
  if (typeof v !== "string" || !v || v.length > 200 || v.trim() !== v ||
      v.includes("/") || [".", ".."].includes(v)) {
    fail("Invalid reference.");
  }
  return v;
};
const text = (v) => {
  if (typeof v !== "string" || !v.trim() || v.length > 200) {
    fail("Enter a name or description (up to 200 characters).");
  }
  return v.trim();
};
const cents = (v) => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 ||
      v > 100000000 || Math.abs(v * 100 - Math.round(v * 100)) > 0.00001) {
    fail("Enter a valid amount with up to two decimal places.");
  }
  return Math.round(v * 100);
};
const validDate = (v) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    fail("Invalid date.");
  }
  const date = new Date(v + "T12:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== v) {
    fail("Invalid date.");
  }
  return v;
};
const stamp = () => FieldValue.serverTimestamp();
const today = () => new Date().toISOString().slice(0, 10);
// Canonicalize request keys: transport serialization order should not make
// an otherwise identical retry look like a different operation.
const canonical = (value) => Array.isArray(value) ? value.map(canonical) :
  value && typeof value === "object" ?
    Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])])) : value;

// Permission and tenant checks match submitOfficerEntry. Officers receive only
// the open cases needed for settlement, not unrestricted financial history.
async function authorize(tx, db, request, organizationId) {
  if (!request.auth || request.auth.token.email_verified !== true) {
    denied();
  }
  const uid = request.auth.uid;
  const profile = (await tx.get(db.collection("users").doc(uid))).data();
  if (!profile || profile.access !== true || profile.status !== "active" ||
      !["admin", "data_entry"].includes(profile.role) ||
      profile.accessLevel !== "contributor" || profile.accessScope !== "own" ||
      profile.organizationId !== organizationId) {
    denied();
  }
  const org = db.collection("organizations").doc(id(profile.organizationId));
  const [member, tenant, organization] = await Promise.all([
    tx.get(db.collection("memberships").doc(id(profile.membershipId))),
    tx.get(db.collection("tenants").doc(id(profile.tenantId))),
    tx.get(org),
  ]);
  const m = member.data();
  const o = organization.data();
  if (!m || m.userId !== uid || m.status !== "active" ||
      ["organizationId", "tenantId", "role", "accessLevel", "accessScope"]
          .some((key) => m[key] !== profile[key]) ||
      tenant.data()?.status !== "active" || !o || o.status !== "active" ||
      o.tenantId !== profile.tenantId ||
      !["parish", "church", "branch"].includes(o.type)) {
    denied();
  }
  return {org, uid, actor: text(profile.displayName || request.auth.token.name ||
    request.auth.token.email || uid)};
}

// Only amounts actually received/paid have allocations. A promise with no
// receipt has no wallet or ledger posting. All arithmetic uses pesewas.
async function readWallets(tx, org, p, amount, expense) {
  if (!amount) {
    if (p.walletId || p.splitWalletIds || p.walletAllocations) {
      fail("No wallet is required until money is received.");
    }
    return [];
  }
  const extra = p.splitWalletIds ?? [];
  if (!Array.isArray(extra) || extra.length > 4) {
    fail("Select up to five wallets.");
  }
  const ids = [id(p.walletId), ...extra.map(id)];
  if (new Set(ids).size !== ids.length) {
    fail("Select different wallets.");
  }
  const parts = new Map();
  if (extra.length) {
    if (!Array.isArray(p.walletAllocations) || p.walletAllocations.length !== ids.length) {
      fail("Allocate the full received or paid amount.");
    }
    for (const row of p.walletAllocations) {
      if (!row || !ids.includes(row.walletId) || parts.has(row.walletId)) {
        fail("Invalid wallet allocation.");
      }
      parts.set(row.walletId, cents(row.amount));
    }
    if ([...parts.values()].reduce((sum, value) => sum + value, 0) !== amount ||
        extra.some((key) => !parts.get(key))) {
      fail("Wallet allocations must equal the amount, with positive additional allocations.");
    }
  } else {
    if (p.walletAllocations !== undefined) {
      fail("Unexpected wallet allocations.");
    }
    parts.set(ids[0], amount);
  }
  const snaps = await Promise.all(ids.map((key) =>
    tx.get(org.collection("wallets").doc(key))));
  return snaps.map((snap, index) => {
    if (!snap.exists) {
      fail("A selected wallet no longer exists.");
    }
    const row = snap.data();
    const balance = Number(row.currentBalance ?? row.value ?? row.balance ?? 0);
    const previous = Math.round(balance * 100);
    const part = parts.get(ids[index]);
    const next = previous + (expense ? -part : part);
    // Match existing expense behavior, but never round away invalid balances.
    if (!Number.isSafeInteger(previous) || !Number.isSafeInteger(next) ||
        Math.abs(balance * 100 - previous) > 0.00001) {
      fail("Invalid wallet balance.");
    }
    return {ref: snap.ref, walletId: ids[index], walletName: text(row.name),
      amount: part / 100, previous: previous / 100, next: next / 100};
  });
}

function snapshotAccount(row, kind) {
  // Settlements use the account saved at commitment time, including archived
  // accounts. A later configuration change must not rewrite historic income.
  return {
    categoryId: id(row.categoryId),
    accountItemId: id(row.accountItemId),
    itemCategory: text(row.itemCategory),
    [kind + "Type"]: text(row[kind + "Type"]),
    [kind + "Code"]: text(row[kind + "Code"]),
  };
}

function postCash(tx, org, options) {
  const {kind, account, amount, date, wallets, actor, uid, link, description} = options;
  const record = org.collection(kind + "s").doc();
  const primary = wallets[0];
  const allocations = wallets.map(({walletId, walletName, amount}) =>
    ({walletId, walletName, amount}));
  const attribution = kind === "income" ? {recordedBy: actor} : {approvedBy: options.approvedBy};
  const distribution = wallets.length > 1 ?
    {walletAllocationVersion: 1, walletAllocations: allocations} : {};
  const common = {...account, ...attribution, ...link, date, description,
    submittedByUid: uid, timestamp: stamp()};
  tx.create(record, {...common, ...distribution, amount: amount / 100,
    sourceWalletId: primary.walletId, sourceWalletName: primary.walletName});
  const ledgerIds = [];
  for (const part of wallets) {
    if (!part.amount) {
      continue;
    }
    const ledger = org.collection("unified_ledger").doc();
    ledgerIds.push(ledger.id);
    tx.create(ledger, {...common, entryType: kind, budgetCode: account[kind + "Code"],
      amount: part.amount, walletId: part.walletId, walletName: part.walletName,
      sourceCollection: kind + "s", sourceRecordId: record.id, monthKey: date.slice(0, 7)});
    tx.update(part.ref, {previousBalance: part.previous, currentBalance: part.next,
      value: part.next, lastUpdated: stamp()});
  }
  return {recordId: record.id, ledgerIds, allocations};
}

exports.manageOutstandingFunds = onCall(async (request) => {
  const p = request.data || {};
  if (!["list", "create", "receive", "pay"].includes(p.action)) {
    fail("Unknown outstanding funds action.");
  }
  const db = getFirestore();
  return db.runTransaction(async (tx) => {
    const {org, uid, actor} = await authorize(tx, db, request, p.organizationId);
    const pay = p.action === "pay" || (p.action === "list" && p.direction === "pay");
    const collection = pay ? "outstanding_obligations" : "outstanding_receivables";
    const paidKey = pay ? "paidAmount" : "receivedAmount";
    if (p.action === "list") {
      if (!["receive", "pay"].includes(p.direction)) {
        fail("Invalid settlement type.");
      }
      const snap = await tx.get(org.collection(collection).where("status", "in", ["unpaid", "partial"]));
      return {rows: snap.docs.map((doc) => {
        const row = doc.data();
        return {id: doc.id, description: row.description || "Unspecified",
          person: (pay ? row.payee : row.donor) || "—", amount: row.amount,
          settled: row[paidKey] || 0, date: (pay ? row.incurredDate : row.date) || "",
          dueDate: row.dueDate || "", account: (pay ? row.expenseType : row.incomeType) || "—"};
      }).filter((row) => row.amount > row.settled)};
    }

    const date = validDate(p.date);
    if (date > today()) {
      fail("Use a date that is today or earlier.");
    }
    const amount = cents(p.amount);
    const operation = org.collection("fund_operations").doc(id(p.operationId));
    const fingerprint = createHash("sha256").update(JSON.stringify(canonical(p))).digest("hex");
    const existing = (await tx.get(operation)).data();
    if (existing) {
      if (existing.uid !== uid || existing.fingerprint !== fingerprint) {
        fail("This operation ID has already been used.");
      }
      return existing.result;
    }

    const create = p.action === "create";
    const kind = pay ? "expense" : "income";
    let caseRef;
    let row;
    let account;
    let expected;
    let settled;
    let approvedBy;
    let paidBy;
    if (pay) {
      approvedBy = text(p.approvedBy);
      paidBy = text(p.paidBy ?? actor);
    }
    if (create) {
      const outstanding = cents(p.outstandingAmount);
      if (!outstanding || amount + outstanding > 10000000000) {
        fail("Enter a positive outstanding amount within the supported limit.");
      }
      const categoryId = id(p.categoryId);
      const accountItemId = id(p.accountItemId);
      const [categorySnap, itemSnap] = await Promise.all([
        tx.get(org.collection("account_categories").doc(categoryId)),
        tx.get(org.collection("account_items").doc(accountItemId)),
      ]);
      const category = categorySnap.data();
      const item = itemSnap.data();
      if (!category?.isActive || !item?.isActive || category.type !== "income" ||
          item.type !== "income" || item.categoryId !== categoryId ||
          ["sunday-service", "children-service", "tithes", "monthly-offering"].includes(item.code)) {
        fail("Select an active ordinary income account.");
      }
      const dueDate = p.dueDate ? validDate(p.dueDate) : "";
      if (dueDate && dueDate < date) {
        fail("Expected payment cannot precede the pledge date.");
      }
      account = snapshotAccount({categoryId, accountItemId, itemCategory: category.name,
        incomeType: item.name, incomeCode: item.code}, kind);
      expected = amount + outstanding;
      settled = 0;
      caseRef = org.collection(collection).doc();
      row = {...account, donor: text(p.donor), description: text(p.description),
        date, dueDate, amount: expected / 100, recordedBy: actor,
        submittedByUid: uid, createdAt: stamp()};
    } else {
      if (!amount) {
        fail("Enter a positive settlement amount.");
      }
      caseRef = org.collection(collection).doc(id(p.caseId));
      row = (await tx.get(caseRef)).data();
      if (!row) {
        fail("Outstanding record not found.");
      }
      account = snapshotAccount(row, kind);
      expected = cents(row.amount);
      settled = cents(row[paidKey] ?? 0);
      if (date < validDate(pay ? row.incurredDate : row.date)) {
        fail("Settlement cannot precede the original commitment.");
      }
      if (settled + amount > expected || !["unpaid", "partial"].includes(row.status)) {
        fail("Settlement exceeds the latest outstanding balance. Refresh and retry.");
      }
    }

    const wallets = await readWallets(tx, org, p, amount, pay);
    const remaining = expected - settled - amount;
    const status = remaining === 0 ? "paid" : settled + amount > 0 ? "partial" : "unpaid";
    const result = {caseId: caseRef.id, recordId: null};
    // All reads are finished. Case, receipt, underlying income/expense,
    // ledger postings and wallet updates either commit together or not at all.
    if (amount) {
      const receipt = org.collection(pay ? "obligation_payments" : "receivable_receipts").doc();
      const link = pay ? {obligationId: caseRef.id, obligationPaymentId: receipt.id} :
        {receivableId: caseRef.id, receivableReceiptId: receipt.id};
      const posted = postCash(tx, org, {kind, account, amount, date, wallets,
        actor, uid, approvedBy, link, description: text(row.description)});
      result.recordId = posted.recordId;
      const walletName = posted.allocations.filter((part) => part.amount > 0)
          .map((part) => part.walletName).join(", ");
      tx.create(receipt, {...link, [kind + "Id"]: posted.recordId,
        ledgerId: posted.ledgerIds[0], ledgerIds: posted.ledgerIds,
        walletId: wallets[0].walletId, walletName, walletAllocations: posted.allocations,
        date, amount: amount / 100, submittedByUid: uid, createdAt: stamp(),
        ...(pay ? {paidBy, recordedBy: actor, approvedBy} : {receivedBy: actor, initialReceipt: create})});
    }
    const update = {[paidKey]: (settled + amount) / 100,
      outstandingAmount: remaining / 100, status, updatedAt: stamp()};
    if (create) {
      tx.create(caseRef, {...row, ...update});
    } else {
      tx.update(caseRef, update);
    }
    tx.create(operation, {uid, fingerprint, result, createdAt: stamp()});
    return result;
  });
});
