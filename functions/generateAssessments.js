/* eslint-disable require-jsdoc, max-len, object-curly-spacing, indent, operator-linebreak */
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {onSchedule} = require("firebase-functions/v2/scheduler");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");
const {calculateAssessments, settlementSummary, moneyCents} = require("./assessmentCalculation");
const {clock, day, shift, periodBounds, effectiveRevisions, readCalendar, calendarRevisions} = require("./assessmentSchedule");

const stamp = () => FieldValue.serverTimestamp();
const dirtyRef = (db, organizationId) => db.collection("assessment_dirty").doc(organizationId);
const stateRef = (db, organizationId) => db.collection("assessment_state").doc(organizationId);
const supportedTypes = ["parish", "church", "branch"];
const MAX_CHANGES = 100; // Leave room for calendar revision writes in the same transaction.
const MAX_CALENDAR_REVISIONS = 60;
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
async function synchronize(db, organizationId, asOf, request = null, mode = "scheduled") {
  const {today, closedThrough, openDate} = clock(asOf);
  return db.runTransaction(async (tx) => {
    const auth = await authorizedOrganization(tx, db, organizationId, request);
    const markerRef = dirtyRef(db, organizationId);
    const progressRef = stateRef(db, organizationId);
    const [marker, progress] = await Promise.all([tx.get(markerRef), tx.get(progressRef)]);
    const empty = {created: 0, revised: 0, remainingChanges: 0, calendarRevisions: 0, preview: []};
    if (!auth) {
      // Retain financial history for a parish that may be reactivated.
      return empty;
    }
    const org = auth.ref;
    const calendarDoc = await tx.get(org.collection("configurations").doc("reportingPeriods"));
    let calendar;
    try {
      calendar = readCalendar(calendarDoc.data());
    } catch (error) {
      conflict(error.message);
    }
    const current = progress.data();
    const known = current?.schemaVersion === 1 &&
      typeof current.processedThrough === "string" &&
      (current.nextDue === null || typeof current.nextDue === "string");
    const calendarChanged = !known || current.reportingRevision !== calendar.reportingRevision;
    // A daily check reads only the small state/calendar documents when no
    // assessment is due. No historical ledger or charge scan on other days.
    if (mode !== "manual" && known && !calendarChanged &&
        (current.nextDue === null || current.nextDue > closedThrough)) {
      if (!marker.exists) return empty;
      const queued = marker.data();
      // A late entry dated after the last completed calculation is already
      // covered by the next period close; it cannot affect earlier charges.
      if (!queued.configurationChanged && Array.isArray(queued.dates) &&
          queued.dates.every((date) => date > current.processedThrough)) {
        tx.delete(markerRef);
        return empty;
      }
    }
    const configurationDocs = await tx.get(org.collection("assessment_configurations"));
    if (!configurationDocs.docs.length) {
      if (marker.exists) tx.delete(markerRef);
      tx.set(progressRef, {schemaVersion: 1, processedThrough: closedThrough,
        nextDue: null, reportingRevision: calendar.reportingRevision});
      return empty;
    }
    // A reporting calendar saved before today's cutoff must take effect
    // from that save, even when this is the first check since the edit.
    // The recorded completion watermark still protects earlier periods.
    const changedAt = calendar.updatedAt?.toDate?.();
    const calendarAsOf = known && calendarChanged && changedAt &&
      Number.isFinite(changedAt.getTime()) && changedAt <= asOf &&
      clock(changedAt).closedThrough >= current.processedThrough ?
      changedAt : asOf;
    const chargesDocs = await tx.get(org.collection("assessment_charges"));
    const oldCharges = new Map(chargesDocs.docs.map((doc) => [doc.id, doc.data()]));
    const configurations = [];
    const alignments = [];
    for (const doc of configurationDocs.docs) {
      const history = await tx.get(doc.ref.collection("revisions"));
      const revisions = history.docs.map((entry) => entry.data());
      if (!revisions.some((row) => row.revision === doc.data().revision) ||
          revisions.some((row) => row.assessmentId !== doc.id)) {
        conflict("An assessment has incomplete configuration history.");
      }
      let additions;
      try {
        additions = calendarRevisions(revisions, calendar, calendarAsOf,
            [...oldCharges.values()].filter((row) => row.assessmentId === doc.id));
      } catch (error) {
        conflict(error.message);
      }
      if (additions.length) alignments.push({ref: doc.ref, head: doc.data(), additions});
      configurations.push({id: doc.id, revisions: [...revisions, ...additions]});
    }
    const alignmentCount = alignments.reduce((sum, item) => sum + item.additions.length, 0);
    if (alignmentCount > MAX_CALENDAR_REVISIONS) conflict("Too many assessment calendar changes in one run. Contact support.");
    // Plan dates without reading any income. A full rebuild happens only
    // for first-time migration, configuration/calendar changes, or an
    // explicit administrator refresh. Routine runs select due periods and
    // exact periods touched by committed backdated/corrected receipts.
    let plan;
    try {
      plan = calculateAssessments(configurations, [], asOf);
    } catch (error) {
      conflict(error.message);
    }
    const calculatedIds = new Set(plan.closed.map((row) => row.id));
    if ([...oldCharges.keys()].some((key) => !calculatedIds.has(key))) {
      conflict("A historical assessment period no longer matches its configuration. No changes were saved.");
    }
    const dirty = marker.data() || {};
    const dates = dirty.dates ?? [];
    if (!Array.isArray(dates)) conflict("Invalid assessment correction queue.");
    for (const date of dates) day(date);
    const legacyMarker = marker.exists && !dirty.configurationChanged && !Array.isArray(dirty.dates);
    const full = mode === "manual" || !known || calendarChanged ||
      dirty.configurationChanged === true || legacyMarker || alignmentCount > 0;
    const targets = plan.closed.filter((row) => full ||
      row.periodEnd > current.processedThrough ||
      dates.some((date) => date >= row.periodStart && date <= row.periodEnd));
    const chosen = [...targets, ...(mode === "manual" ? plan.preview : [])];
    // Merge overlapping/adjacent ranges to read each ledger record once.
    const windows = [];
    for (const row of chosen.slice().sort((a, b) => a.periodStart.localeCompare(b.periodStart))) {
      const end = row.periodEnd < today ? row.periodEnd : today;
      const last = windows.at(-1);
      if (last && row.periodStart <= shift(last.end, 1)) {
        if (end > last.end) last.end = end;
      } else {
        windows.push({start: row.periodStart, end});
      }
    }
    const ledger = [];
    for (const range of windows) {
      const snap = await tx.get(org.collection("unified_ledger").where("date", ">=", range.start)
          .where("date", "<=", range.end).limit(MAX_LEDGER - ledger.length + 1));
      ledger.push(...snap.docs.map((doc) => ({...doc.data(), id: doc.id})));
      if (ledger.length > MAX_LEDGER) {
        conflict("Assessment history exceeds the pilot calculation limit. Contact support for a historical processing upgrade.");
      }
    }
    let calculations;
    try {
      calculations = calculateAssessments(configurations, ledger, asOf,
          new Set(chosen.map((row) => row.id)));
    } catch (error) {
      conflict(error.message);
    }
    const {closed, preview} = calculations;
    const pending = closed.filter((row) => {
      const before = oldCharges.get(row.id);
      return before ? !sameCalculation(before, row) : row.amount > 0;
    }).sort((a, b) => a.periodEnd.localeCompare(b.periodEnd) || a.id.localeCompare(b.id));
    // A future-only or paused assessment can have no current preview.
    // Find the earliest next close from the effective revision timeline.
    let nextDue = null;
    for (const config of configurations) {
      const timeline = effectiveRevisions(config.revisions);
      for (let i = 0; i < timeline.length; i++) {
        const rule = timeline[i];
        if (rule.status !== "active") continue;
        const start = rule.effectiveFrom > openDate ? rule.effectiveFrom : openDate;
        const revisionEnd = timeline[i + 1] ? shift(timeline[i + 1].effectiveFrom, -1) : "9999-12-31";
        if (start > revisionEnd) continue;
        const end = [periodBounds(start, rule.frequency, rule.weekStartsOn, rule.monthStartsOn ?? 1).end,
          revisionEnd].sort()[0];
        if (!nextDue || end < nextDue) nextDue = end;
      }
    }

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

    // New calendar revisions and their charges commit together. Existing
    // revision documents are never edited, including superseded schedules.
    for (const {ref, head, additions} of alignments) {
      for (const revision of additions) {
        tx.create(ref.collection("revisions").doc(String(revision.revision)), {...revision, changedAt: stamp()});
      }
      tx.set(ref, {...additions.at(-1), changedAt: stamp(), createdAt: head.createdAt || stamp()});
    }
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
    const remainingChanges = pending.length - prepared.length;
    // Never advance the watermark or discard dates until all selected
    // charges commit. A subsequent daily check/manual refresh can finish
    // a large backlog without automatic invocation retries.
    if (remainingChanges) {
      // An absent legacy marker means the incomplete scan is retried as a
      // full rebuild. Existing date-specific markers remain untouched.
      if (!marker.exists) tx.set(markerRef, {configurationChanged: true, updatedAt: stamp()});
    } else {
      if (marker.exists) tx.delete(markerRef);
      tx.set(progressRef, {schemaVersion: 1, processedThrough: closedThrough,
        nextDue, reportingRevision: calendar.reportingRevision});
    }
    return {created, revised, remainingChanges, calendarRevisions: alignmentCount,
      preview: preview.map(({label, periodStart, periodEnd, basisAmount, amount, id}) =>
        ({id, label, periodStart, periodEnd, basisAmount, amount}))};
  });
}

exports.synchronizeAssessments = onCall({timeoutSeconds: 120}, async (request) => {
  const organizationId = request.data?.organizationId;
  if (!request.auth || !validId(organizationId)) deny();
  return synchronize(getFirestore(), organizationId, new Date(), request, "manual");
});

// Internal server helper, not exported by functions/index.js. Existing
// authorized write callables invoke it after their source transaction.
exports.refreshPendingAssessments = (db, organizationId, asOf = new Date()) =>
  synchronize(db, organizationId, asOf, null, "correction");

// One cheap daily due-date check for all parishes, regardless of their
// individual weekly/monthly/quarterly/annual closing dates. No Eventarc
// triggers, interval polling or scheduler invocation retries are needed.
exports.generateScheduledAssessments = onSchedule({
  schedule: "0 21 * * *", timeZone: "Africa/Accra", timeoutSeconds: 540,
  maxInstances: 1, retryCount: 0,
}, async () => {
  const db = getFirestore();
  const asOf = new Date();
  const active = await db.collection("organizations").where("status", "==", "active").get();
  let failures = 0;
  for (const org of active.docs) {
    if (!supportedTypes.includes(org.data().type)) continue;
    try {
      const result = await synchronize(db, org.id, asOf);
      if (result.remainingChanges) console.warn("Assessment backlog remains for parish", org.id);
    } catch (error) {
      // The progress watermark and correction dates stay unchanged on
      // failure. The next normal check (or manual refresh) can recover.
      failures++;
      console.error("Assessment calculation failed", org.id, error.message);
    }
  }
  if (failures) throw new Error("Assessment calculation failed for " + failures + " parish(es).");
});
