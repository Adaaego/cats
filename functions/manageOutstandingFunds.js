/* eslint-disable max-len, require-jsdoc, object-curly-spacing, indent, operator-linebreak */
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");
const {queueAssessmentIncome, finishAssessmentIncome} = require("./assessmentIncomeRefresh");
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
  return {org, uid, role: profile.role, actor: text(profile.displayName || request.auth.token.name ||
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

// Settlements and amendments share the revision so an administrator cannot
// overwrite a newer receipt recorded by an officer while the editor was open.
const revision = (row) => {
  const n = row.fundRevision ?? 0;
  if (!Number.isSafeInteger(n) || n < 0) {
    fail("Invalid commitment revision.");
  }
  return n;
};
const fundStatus = (remaining, settled, waived) => remaining === 0 ?
  (waived > 0 ? "waived" : "paid") : settled > 0 ? "partial" : "unpaid";
const conflict = (message) => {
  throw new HttpsError("failed-precondition", message);
};
const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const summary = (amount, settled, waived) => ({
  amount: amount / 100, settled: settled / 100, waived: waived / 100,
  remaining: (amount - settled - waived) / 100,
  status: fundStatus(amount - settled - waived, settled, waived),
});

// Validate the complete history, including past waivers, before changing any
// money. A correction restates the original date; a waiver takes effect today.
function validateHistory(entries, events, start, expected, settled, waived) {
  if (!Array.isArray(events)) {
    conflict("Waiver history is invalid.");
  }
  let cash = 0;
  let released = 0;
  const dated = new Map();
  const add = (date, cashDelta, waiverDelta) => {
    if (validDate(date) < start) {
      conflict("A settlement predates the commitment.");
    }
    const part = dated.get(date) || [0, 0];
    dated.set(date, [part[0] + cashDelta, part[1] + waiverDelta]);
  };
  for (const entry of entries) {
    add(entry.date, cents(entry.amount), 0);
  }
  let last = start;
  for (const event of events) {
    if (!event || typeof event.amount !== "number" || !event.amount || event.date < last) {
      conflict("Waiver history is invalid.");
    }
    const delta = Math.sign(event.amount) * cents(Math.abs(event.amount));
    released += delta;
    if (released < 0) {
      conflict("Waiver history is invalid.");
    }
    last = event.date;
    add(event.date, 0, delta);
  }
  released = 0;
  for (const date of [...dated.keys()].sort()) {
    const [a, b] = dated.get(date);
    cash += a;
    released += b;
    if (released < 0 || cash + released > expected) {
      conflict("The corrected total conflicts with previously recorded settlements or waivers. Review the history first.");
    }
  }
  if (cash !== settled || released !== waived) {
    conflict("The commitment and its settlement history do not agree. No changes were saved.");
  }
}

// Only the original destination/source wallets can be corrected here. A
// real transfer between different wallets is a separate financial operation.
async function prepareSettlementCorrection(tx, org, entry, entryId, caseId, pay, p) {
  const kind = pay ? "expense" : "income";
  const sourceCollection = kind + "s";
  const linkField = pay ? "obligationId" : "receivableId";
  const receiptField = pay ? "obligationPaymentId" : "receivableReceiptId";
  const recordId = id(entry[kind + "Id"]);
  const recordRef = org.collection(sourceCollection).doc(recordId);
  const [sourceSnap, ledgerSnap] = await Promise.all([
    tx.get(recordRef),
    tx.get(org.collection("unified_ledger").where("sourceRecordId", "==", recordId)),
  ]);
  const source = sourceSnap.data();
  const oldTotal = cents(entry.amount);
  const ledgerDocs = ledgerSnap.docs.filter((d) => d.data().sourceCollection === sourceCollection);
  const links = entry.ledgerIds || (entry.ledgerId ? [entry.ledgerId] : []);
  if (!source || source[linkField] !== caseId || source[receiptField] !== entryId ||
      entry[receiptField] !== entryId || cents(source.amount) !== oldTotal ||
      source.date !== entry.date || source.submittedByUid !== entry.submittedByUid ||
      !Array.isArray(links) || !links.length || new Set(links).size !== links.length ||
      links.length !== ledgerDocs.length || ledgerDocs.some((d) => !links.includes(d.id))) {
    conflict("Original receipt/payment ledger links are missing or inconsistent. No changes were saved.");
  }
  const old = entry.walletAllocations || [{walletId: entry.walletId, walletName: entry.walletName, amount: entry.amount}];
  const sourceParts = source.walletAllocations || [{walletId: source.sourceWalletId, walletName: source.sourceWalletName, amount: source.amount}];
  if (!Array.isArray(old) || old.length < 1 || old.length > 5 ||
      old[0].walletId !== source.sourceWalletId || entry.walletId !== source.sourceWalletId ||
      !same(old, sourceParts) || new Set(old.map((w) => w.walletId)).size !== old.length ||
      old.reduce((n, w) => n + cents(w.amount), 0) !== oldTotal) {
    conflict("Original wallet allocations are inconsistent.");
  }
  const account = snapshotAccount(source, kind);
  const rows = new Map();
  for (const doc of ledgerDocs) {
    const r = doc.data();
    const part = old.find((w) => w.walletId === r.walletId);
    if (!part || rows.has(r.walletId) || r[linkField] !== caseId ||
        r[receiptField] !== entryId || r.entryType !== kind ||
        r.date !== entry.date || r.monthKey !== entry.date.slice(0, 7) ||
        r.submittedByUid !== source.submittedByUid ||
        r.budgetCode !== account[kind + "Code"] ||
        !same(snapshotAccount(r, kind), account) ||
        cents(r.amount) !== cents(part.amount) || r.walletName !== part.walletName) {
      conflict("Original ledger allocations are inconsistent.");
    }
    rows.set(r.walletId, doc);
  }
  if (old.some((w) => w.amount > 0 && !rows.has(w.walletId))) {
    conflict("An original ledger posting is missing.");
  }
  const requested = p.walletAllocations;
  if (!Array.isArray(requested) || requested.length !== old.length ||
      new Set(requested.map((w) => w?.walletId)).size !== old.length) fail("Enter an amount for each original wallet.");
  const next = old.map((w) => {
    const part = requested.find((item) => item?.walletId === w.walletId);
    if (!part) {
      fail("Use the original wallets.");
    }
    return {walletId: id(w.walletId), walletName: text(w.walletName), amount: cents(part.amount) / 100};
  });
  const total = next.reduce((n, w) => n + cents(w.amount), 0);
  if (total !== cents(p.amount) || total > 10000000000) {
    fail("Wallet amounts must equal the corrected receipt or payment.");
  }
  if (same(old, next)) {
    fail("No change to save.");
  }
  const walletSnaps = await Promise.all(old.map((w) => tx.get(org.collection("wallets").doc(w.walletId))));
  const changes = next.map((w, i) => {
    const snap = walletSnaps[i];
    if (!snap.exists) {
      conflict("An original wallet is missing.");
    }
    const balance = Number(snap.data().currentBalance ?? snap.data().value);
    const previous = Math.round(balance * 100);
    const delta = (cents(w.amount) - cents(old[i].amount)) * (pay ? -1 : 1);
    if (!Number.isSafeInteger(previous) || Math.abs(balance * 100 - previous) > 0.00001 ||
        !Number.isSafeInteger(previous + delta)) conflict("Invalid wallet balance.");
    return {...w, ref: snap.ref, before: previous / 100, after: (previous + delta) / 100, delta: delta / 100};
  });
  return {old, next, total, oldTotal, changes, rows, recordRef, source, links, kind, sourceCollection, recordId};
}

function applySettlementCorrection(tx, org, entryRef, correction, auditId) {
  const {old, next, total, changes, rows, recordRef, source, links, kind, sourceCollection, recordId} = correction;
  const ledgerIds = [...links];
  const metadata = {lastFundCorrectionId: auditId, updatedAt: stamp()};
  for (const part of changes) {
    const doc = rows.get(part.walletId);
    if (doc) {
      tx.update(doc.ref, {amount: part.amount, ...metadata});
    } else if (part.amount > 0) {
      // A previously zero primary allocation had no ledger row. Reuse its
      // recorded account/author/date, never today's configuration or editor.
      const newRef = org.collection("unified_ledger").doc();
      const template = rows.values().next().value.data();
      tx.create(newRef, {...template, entryType: kind, sourceCollection,
        sourceRecordId: recordId, walletId: part.walletId, walletName: part.walletName,
        amount: part.amount, ...metadata});
      ledgerIds.push(newRef.id);
    }
    if (part.delta) {
      tx.update(part.ref, {previousBalance: part.before,
        currentBalance: part.after, value: part.after, lastUpdated: stamp()});
    }
  }
  tx.update(recordRef, {amount: total / 100, ...metadata,
    ...(old.length > 1 || source.walletAllocationVersion === 1 ?
      {walletAllocationVersion: 1, walletAllocations: next} : {})});
  tx.update(entryRef, {amount: total / 100, walletAllocations: next, ledgerIds,
    walletName: next.filter((w) => w.amount > 0).map((w) => w.walletName).join(", ") ||
      next.map((w) => w.walletName).join(", "), ...metadata});
}

async function amendFund(tx, db, org, p, pay, actor, uid) {
  const caseId = id(p.caseId);
  const caseRef = org.collection(pay ? "outstanding_obligations" : "outstanding_receivables").doc(caseId);
  const receiptCollection = pay ? "obligation_payments" : "receivable_receipts";
  const paidKey = pay ? "paidAmount" : "receivedAmount";
  const [caseSnap, entrySnap] = await Promise.all([
    tx.get(caseRef),
    tx.get(org.collection(receiptCollection).where(pay ? "obligationId" : "receivableId", "==", caseId)),
  ]);
  const row = caseSnap.data();
  if (!row) {
    fail("Commitment not found.");
  }
  // Assessment commitments derive from income and immutable configuration.
  // Correct the source income, not the calculated amount; cash corrections
  // still use the existing settlement history and wallet transactions.
  const assessment = pay && Boolean(row.assessmentChargeId);
  if (assessment && p.action !== "correct_settlement") {
    conflict("This assessment is calculated automatically. Correct its source income and refresh assessments instead.");
  }
  if (p.expectedRevision !== revision(row)) {
    conflict("This record has changed. Close and reopen the editor.");
  }
  if (typeof p.reason !== "string" || p.reason.trim().length < 3 || p.reason.trim().length > 500) {
    fail("Enter a reason (3–500 characters).");
  }
  let expected = cents(row.amount);
  let settled = cents(row[paidKey] ?? 0);
  let waived = cents(row.waivedAmount ?? 0);
  const entries = entrySnap.docs.map((d) => ({...d.data(), id: d.id}));
  const events = row.waiverEvents ?? [];
  const start = validDate(pay ? row.incurredDate : row.date);
  if (assessment && (waived || events.length)) conflict("An assessment cannot have a manually waived balance.");
  validateHistory(entries, events, start, assessment ? Math.max(expected, settled) : expected, settled, waived);
  const originalSettled = settled;
  const assessmentSummary = (amount, paid) => ({
    amount: amount / 100, settled: paid / 100, waived: 0,
    remaining: Math.max(0, amount - paid) / 100,
    overpaid: Math.max(0, paid - amount) / 100,
    status: fundStatus(Math.max(0, amount - paid), paid, 0),
  });
  const before = assessment ? assessmentSummary(expected, settled) : summary(expected, settled, waived);
  const auditRef = org.collection("audit_logs").doc();
  const nextEvents = [...events];
  let correction;
  let entryRef;
  let entry;
  if (p.action === "amend_commitment") {
    expected = cents(p.amount);
    if (!expected || expected === cents(row.amount)) {
      fail("Enter a different positive commitment amount.");
    }
  } else if (p.action === "waive_remaining" || p.action === "restore_waiver") {
    const delta = p.action === "waive_remaining" ? expected - settled - waived : -waived;
    if (!delta) {
      fail("There is no balance to release or reinstate.");
    }
    waived += delta;
    nextEvents.push({amount: delta / 100, date: today(), auditId: auditRef.id});
  } else {
    entry = entries.find((item) => item.id === id(p.settlementId));
    if (!entry) {
      fail("Receipt or payment not found for this commitment.");
    }
    entryRef = org.collection(receiptCollection).doc(entry.id);
    correction = await prepareSettlementCorrection(tx, org, entry, entry.id, caseId, pay, p);
    settled += correction.total - correction.oldTotal;
    entry.amount = correction.total / 100;
  }
  // A late income correction may reduce a charge below what was actually
  // paid. Keep that real cash history and show overpayment; allow corrections
  // which do not create or increase the overpayment.
  const ceiling = assessment ? Math.max(expected, originalSettled) : expected;
  if (ceiling < settled + waived || settled < 0 || waived < 0) {
    fail("The total cannot be less than amounts already settled and waived.");
  }
  validateHistory(entries, nextEvents, start, assessment ? Math.max(expected, settled) : expected, settled, waived);
  const after = assessment ? assessmentSummary(expected, settled) : summary(expected, settled, waived);
  const nextRevision = revision(row) + 1;
  // All reads and validation precede writes. No partial cash correction is
  // possible, and neither the original recorder nor their timestamp changes.
  if (correction) {
    applySettlementCorrection(tx, org, entryRef, correction, auditRef.id);
  }
  tx.update(caseRef, {amount: after.amount, [paidKey]: after.settled,
    waivedAmount: after.waived, waiverEvents: nextEvents, outstandingAmount: after.remaining,
    status: after.status, fundRevision: nextRevision, updatedAt: stamp(),
    ...(assessment ? {overpaidAmount: after.overpaid} : {})});
  tx.create(auditRef, {action: "outstanding-fund-correction", actionType: p.action,
    caseId, direction: p.direction, revision: nextRevision, reason: p.reason.trim(),
    editedAt: stamp(), editedBy: actor, editedByUid: uid, before, after,
    ...(correction ? {settlementId: entry.id, settlementDate: entry.date,
      transactionId: correction.recordId, sourceCollection: correction.sourceCollection,
      settlementBefore: correction.oldTotal / 100, settlementAfter: correction.total / 100,
      wallets: correction.changes.map(({walletId, walletName, delta, before, after}, i) =>
        ({walletId, walletName, delta, before, after, amountBefore: correction.old[i].amount, amountAfter: correction.next[i].amount}))} : {})});
  const assessmentQueued = !pay && !!correction &&
    queueAssessmentIncome(tx, db, p.organizationId, [entry.date]);
  return {caseId, revision: nextRevision, auditId: auditRef.id, assessmentQueued};
}

exports.manageOutstandingFunds = onCall(async (request) => {
  const p = request.data || {};
  const amendments = ["amend_commitment", "correct_settlement", "waive_remaining", "restore_waiver"];
  const amendment = amendments.includes(p.action);
  if (!["list", "create", "receive", "pay", ...amendments].includes(p.action)) {
    fail("Unknown outstanding funds action.");
  }
  const db = getFirestore();
  const result = await db.runTransaction(async (tx) => {
    const {org, uid, actor, role} = await authorize(tx, db, request, p.organizationId);
    if (amendment && role !== "admin") {
      denied();
    }
    if ((amendment || p.action === "list") && !["receive", "pay"].includes(p.direction)) {
      fail("Invalid settlement type.");
    }
    const pay = p.action === "pay" || ((amendment || p.action === "list") && p.direction === "pay");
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
          settled: row[paidKey] || 0, ...(row.waivedAmount ? {waivedAmount: row.waivedAmount} : {}), date: (pay ? row.incurredDate : row.date) || "",
          dueDate: row.dueDate || "", account: (pay ? row.expenseType : row.incomeType) || "—"};
      }).filter((row) => row.amount > row.settled + (row.waivedAmount || 0))};
    }

    const operation = org.collection("fund_operations").doc(id(p.operationId));
    const fingerprint = createHash("sha256").update(JSON.stringify(canonical(p))).digest("hex");
    const existing = (await tx.get(operation)).data();
    if (existing) {
      if (existing.uid !== uid || existing.fingerprint !== fingerprint) {
        fail("This operation ID has already been used.");
      }
      return existing.result;
    }

    if (amendment) {
      const result = await amendFund(tx, db, org, p, pay, actor, uid);
      tx.create(operation, {uid, fingerprint, result, createdAt: stamp()});
      return result;
    }

    const date = validDate(p.date);
    if (date > today()) {
      fail("Use a date that is today or earlier.");
    }
    const amount = cents(p.amount);
    const create = p.action === "create";
    const kind = pay ? "expense" : "income";
    let caseRef;
    let row;
    let account;
    let expected;
    let settled;
    let waived = 0;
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
          item.type !== "income" || item.categoryId !== categoryId) {
        fail("Select an active income account.");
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
      waived = cents(row.waivedAmount ?? 0);
      if (row.waiverEvents?.length && date < row.waiverEvents.at(-1).date) {
        fail("Settlement date cannot precede the last waiver or reinstatement. Ask an administrator to reconcile the history.");
      }
      if (date < validDate(pay ? row.incurredDate : row.date)) {
        fail("Settlement cannot precede the original commitment.");
      }
      if (settled + amount + waived > expected || !["unpaid", "partial"].includes(row.status)) {
        fail("Settlement exceeds the latest outstanding balance. Refresh and retry.");
      }
    }

    const wallets = await readWallets(tx, org, p, amount, pay);
    const remaining = expected - settled - amount - waived;
    const status = fundStatus(remaining, settled + amount, waived);
    const result = {caseId: caseRef.id, recordId: null};
    // All reads are finished. Case, receipt, underlying income/expense,
    // ledger postings and wallet updates either commit together or not at all.
    if (amount) {
      const receipt = org.collection(pay ? "obligation_payments" : "receivable_receipts").doc();
      // Keep the cash ledger row for wallet reconciliation, tagged so the
      // accrual report can exclude it and recognise the charge only once.
      const assessmentLink = pay && row.assessmentChargeId ?
        {assessmentChargeId: row.assessmentChargeId, assessmentSettlement: true} : {};
      const link = pay ? {obligationId: caseRef.id, obligationPaymentId: receipt.id, ...assessmentLink} :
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
      outstandingAmount: remaining / 100, status, fundRevision: create ? 0 : revision(row) + 1, updatedAt: stamp(),
      ...(pay && row.assessmentChargeId ? {overpaidAmount: 0} : {})};
    if (create) {
      tx.create(caseRef, {...row, ...update});
    } else {
      tx.update(caseRef, update);
    }
    result.assessmentQueued = !pay && amount > 0 &&
      queueAssessmentIncome(tx, db, p.organizationId, [date]);
    tx.create(operation, {uid, fingerprint, result, createdAt: stamp()});
    return result;
  });
  return finishAssessmentIncome(db, p.organizationId, result);
});
