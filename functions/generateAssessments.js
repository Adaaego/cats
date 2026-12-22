/* eslint-disable require-jsdoc, max-len, object-curly-spacing, indent, operator-linebreak */
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {onSchedule} = require("firebase-functions/v2/scheduler");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");
const {calculateAssessments, settlementSummary, moneyCents} = require("./assessmentCalculation");

const stamp = () => FieldValue.serverTimestamp();
const calendarToday = () => new Date().toISOString().slice(0, 10);
const supportedTypes = ["parish", "church", "branch"];
const MAX_CHANGES = 120; // Three writes per calculation; stay below transaction limits.
const MAX_LEDGER = 20000;

function validId(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 200 &&
    value === value.trim() && !value.includes("/") && ![".", ".."].includes(value);
}
function deny() {
  throw new HttpsError("permission-denied", "Administrator contributor access required.");
}
function conflict(message) {
  throw new HttpsError("failed-precondition", message);
}

// This job has Admin SDK privileges. Both scheduled and manual calls must
// verify active parish and tenant; manual calls also verify the actual member.
async function authorizedOrganization(tx, db, organizationId, request) {
  if (!validId(organizationId)) deny();
  const ref = db.collection("organizations").doc(organizationId);
  const o = (await tx.get(ref)).data();
  if (!o || o.status !== "active" || !supportedTypes.includes(o.type) || !validId(o.tenantId)) {
    if (request) deny();
    return null;
  }
  const tenant = (await tx.get(db.collection("tenants").doc(o.tenantId))).data();
  if (tenant?.status !== "active") {
    if (request) deny();
    return null;
  }
  if (!request) return {ref, actor: "Automatic assessment", uid: "system"};
  if (!request.auth || request.auth.token.email_verified !== true) deny();
  const uid = request.auth.uid;
  const p = (await tx.get(db.collection("users").doc(uid))).data();
  if (!p || p.status !== "active" || p.access !== true || p.role !== "admin" ||
      p.accessScope !== "own" || p.accessLevel !== "contributor" ||
      p.organizationId !== organizationId || p.tenantId !== o.tenantId ||
      !validId(p.membershipId)) deny();
  const m = (await tx.get(db.collection("memberships").doc(p.membershipId))).data();
  if (!m || m.status !== "active" || m.userId !== uid ||
      ["organizationId", "tenantId", "role", "accessScope", "accessLevel"]
          .some((key) => m[key] !== p[key])) deny();
  return {ref, uid, actor: String(p.displayName || request.auth.token.name || request.auth.token.email || uid).slice(0, 200)};
}

const sameCalculation = (before, after) =>
  before.sourceDigest === after.sourceDigest && before.amount === after.amount &&
  before.basisAmount === after.basisAmount && before.periodEnd === after.periodEnd &&
  before.ledgerEntryCount === after.ledgerEntryCount;

function fundSnapshot(amount, paid) {
  const state = settlementSummary(amount, paid);
  return {amount, settled: paid, waived: 0, remaining: state.outstandingAmount,
    overpaid: state.overpaidAmount, status: state.status};
}

// Charges are the accrual source for financial reports; the matching
// obligation tracks actual cash settlement. Neither is a wallet posting.
// All reads occur before writes, including current payments/commitments,
// so concurrent scheduled runs, income corrections and payments cannot
// overwrite one another or create duplicate assessment obligations.
async function synchronize(db, organizationId, today, request = null) {
  return db.runTransaction(async (tx) => {
    const auth = await authorizedOrganization(tx, db, organizationId, request);
    if (!auth) return {created: 0, revised: 0, remainingChanges: 0, preview: []};
    const org = auth.ref;
    const configurationDocs = await tx.get(org.collection("assessment_configurations"));
    if (!configurationDocs.docs.length) return {created: 0, revised: 0, remainingChanges: 0, preview: []};
    const configurations = [];
    for (const doc of configurationDocs.docs) {
      const history = await tx.get(doc.ref.collection("revisions"));
      const revisions = history.docs.map((entry) => entry.data());
      if (!revisions.some((row) => row.revision === doc.data().revision) ||
          revisions.some((row) => row.assessmentId !== doc.id)) {
        conflict("An assessment has incomplete configuration history.");
      }
      configurations.push({id: doc.id, revisions});
    }
    const earliest = configurations.flatMap((c) => c.revisions.map((r) => r.effectiveFrom)).sort()[0];
    if (earliest > today) return {created: 0, revised: 0, remainingChanges: 0, preview: []};
    // Read by transaction date, including late/backdated entries and corrected
    // original postings. Pilot limit fails closed instead of using partial data.
    const [ledgerDocs, chargesDocs] = await Promise.all([
      tx.get(org.collection("unified_ledger").where("date", ">=", earliest)
          .where("date", "<=", today).limit(MAX_LEDGER + 1)),
      tx.get(org.collection("assessment_charges")),
    ]);
    if (ledgerDocs.docs.length > MAX_LEDGER) {
      conflict("Assessment history exceeds the pilot calculation limit. Contact support for a historical processing upgrade.");
    }
    let calculations;
    try {
      calculations = calculateAssessments(configurations,
          ledgerDocs.docs.map((doc) => ({...doc.data(), id: doc.id})), today);
    } catch (error) {
      conflict(error.message);
    }
    const {closed, preview} = calculations;
    const oldCharges = new Map(chargesDocs.docs.map((doc) => [doc.id, doc.data()]));
    const calculatedIds = new Set(closed.map((row) => row.id));
    if ([...oldCharges.keys()].some((key) => !calculatedIds.has(key))) {
      conflict("A historical assessment period no longer matches its configuration. No changes were saved.");
    }
    const pending = closed.filter((row) => {
      const before = oldCharges.get(row.id);
      return before ? !sameCalculation(before, row) : row.amount > 0;
    }).sort((a, b) => a.periodEnd.localeCompare(b.periodEnd) || a.id.localeCompare(b.id));

    const selected = pending.slice(0, MAX_CHANGES);
    const cases = await Promise.all(selected.map((row) =>
      tx.get(org.collection("outstanding_obligations").doc(row.id))));
    const prepared = selected.map((row, index) => {
      const old = oldCharges.get(row.id);
      const existing = cases[index].data();
      if (Boolean(old) !== Boolean(existing) ||
          (existing && (existing.assessmentChargeId !== row.id || existing.amount !== old.amount ||
            existing.waivedAmount || existing.waiverEvents?.length))) {
        conflict("Assessment obligation and calculation history disagree. No changes were saved.");
      }
      const paid = existing?.paidAmount ?? 0;
      moneyCents(paid);
      const state = settlementSummary(row.amount, paid);
      const fundRevision = existing ? (existing.fundRevision ?? 0) + 1 : 0;
      if (!Number.isSafeInteger(fundRevision) || fundRevision < 0) conflict("Invalid obligation revision.");
      return {row, old, existing, paid, fundRevision, state};
    });

    let created = 0;
    let revised = 0;
    for (const {row, old, existing, paid, fundRevision, state} of prepared) {
      const chargeRef = org.collection("assessment_charges").doc(row.id);
      const caseRef = org.collection("outstanding_obligations").doc(row.id);
      const auditRef = org.collection("audit_logs").doc();
      const calculationRevision = old ? old.calculationRevision + 1 : 1;
      const account = row.expenseAccount;
      const charge = {...row, schemaVersion: 1, obligationId: row.id,
        incurredDate: row.periodEnd, calculationRevision, calculatedAt: stamp()};
      const obligation = {...state, assessmentChargeId: row.id,
        assessmentId: row.assessmentId, assessmentRateBps: row.rateBps,
        assessmentBasisAmount: row.basisAmount, assessmentName: row.name,
        assessmentConfigurationRevision: row.configurationRevision,
        assessmentPeriodStart: row.periodStart, assessmentPeriodEnd: row.periodEnd,
        assessmentCalculationRevision: calculationRevision,
        categoryId: account.categoryId, accountItemId: account.accountItemId,
        itemCategory: account.categoryName, expenseType: account.name,
        expenseCode: account.code, payee: row.name, description: row.label,
        incurredDate: row.periodEnd, dueDate: "", frequency: "recurring",
        fundRevision, updatedAt: stamp()};
      if (existing) {
        tx.update(chargeRef, charge);
        tx.update(caseRef, obligation);
        revised++;
      } else {
        tx.create(chargeRef, {...charge, createdAt: stamp()});
        tx.create(caseRef, {...obligation, paidAmount: 0, waivedAmount: 0,
          waiverEvents: [], recordedBy: auth.actor, createdAt: stamp()});
        created++;
      }
      tx.create(auditRef, {action: "outstanding-fund-correction",
        actionType: old ? "assessment_recalculated" : "assessment_generated",
        direction: "pay", caseId: row.id, revision: fundRevision,
        reason: old ? "Eligible recorded income changed; calculation restated without changing cash." :
          "Assessment calculated for a completed period.",
        editedBy: auth.actor, editedByUid: auth.uid, editedAt: stamp(),
        before: fundSnapshot(old?.amount ?? 0, paid), after: fundSnapshot(row.amount, paid),
        basisBefore: old?.basisAmount ?? 0, basisAfter: row.basisAmount,
        assessmentRateBps: row.rateBps, calculationRevision});
    }
    // Current-period figures are estimates only: no charge, obligation,
    // cash movement or expense ledger lines are created until period close.
    return {created, revised, remainingChanges: pending.length - prepared.length,
      preview: preview.map(({label, periodStart, periodEnd, basisAmount, amount, id}) =>
        ({id, label, periodStart, periodEnd, basisAmount, amount}))};
  });
}

exports.synchronizeAssessments = onCall({timeoutSeconds: 120}, async (request) => {
  const organizationId = request.data?.organizationId;
  if (!request.auth || !validId(organizationId)) deny();
  return synchronize(getFirestore(), organizationId, calendarToday(), request);
});

// One shared nightly schedule, not a separate billed job for every parish.
// A failed parish must not prevent the next parish from being processed.
exports.generateScheduledAssessments = onSchedule({
  schedule: "15 0 * * *", timeZone: "Africa/Accra", timeoutSeconds: 540,
  maxInstances: 1,
}, async () => {
  const db = getFirestore();
  const today = calendarToday();
  const organizations = await db.collection("organizations").where("status", "==", "active").get();
  let failures = 0;
  for (const org of organizations.docs) {
    if (!supportedTypes.includes(org.data().type)) continue;
    try {
      let result;
      for (let attempt = 0; attempt < 3; attempt++) {
        result = await synchronize(db, org.id, today);
        if (!result.remainingChanges) break;
      }
      if (result?.remainingChanges) console.warn("Assessment backlog remains for parish", org.id);
    } catch (error) {
      failures++;
      console.error("Assessment calculation failed", org.id, error.message);
    }
  }
  if (failures) throw new Error("Assessment calculation failed for " + failures + " parish(es).");
});
