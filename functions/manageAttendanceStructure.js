// Only explicit user actions invoke this callable. Ordinary member marks
// continue to use the existing attendance transaction (no event triggers).
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");
const structure = require("./attendanceStructureServer");

const fail = (message) => {
  throw new HttpsError("invalid-argument", message);
};
const conflict = (message) => {
  throw new HttpsError("failed-precondition", message);
};
const deny = () => {
  throw new HttpsError("permission-denied",
      "Authorized parish contributor access required.");
};
const id = (value) => typeof value === "string" && value.length > 0 &&
  value.length <= 200 && value.trim() === value && !value.includes("/") &&
  ![".", ".."].includes(value);
const stamp = () => FieldValue.serverTimestamp();
const checked = (fn) => {
  try {
    return fn();
  } catch (error) {
    fail(error.message);
  }
};
const emptySplit = () => ({
  maleMemberIds: [], femaleMemberIds: [], maleVisitors: 0,
  femaleVisitors: 0, unclassifiedVisitors: 0, lastMarkId: "",
});
const rosterMode = (s) => !s.manualHeadcount &&
  (s.type === "sunday" || s.rosterIds.length > 0);

/**
 * Authorize the user against the same organization and membership checks
 * as the financial and attendance correction callables.
 * @param {Object} tx Transaction.
 * @param {Object} db Firestore.
 * @param {string} uid Authenticated user.
 * @param {string} organizationId Requested parish.
 * @param {boolean} adminOnly Whether this is a settings change.
 * @return {Promise<Object>} Authorized organization reference.
 */
async function authorize(tx, db, uid, organizationId, adminOnly) {
  const p = (await tx.get(db.collection("users").doc(uid))).data();
  if (!p || p.access !== true || p.status !== "active" ||
      !(adminOnly ? p.role === "admin" :
        ["admin", "attendance"].includes(p.role)) ||
      p.accessLevel !== "contributor" || p.accessScope !== "own" ||
      p.organizationId !== organizationId ||
      !id(p.tenantId) || !id(p.membershipId)) deny();
  const org = db.collection("organizations").doc(organizationId);
  const snaps = await Promise.all([
    tx.get(db.collection("memberships").doc(p.membershipId)),
    tx.get(db.collection("tenants").doc(p.tenantId)),
    tx.get(org),
  ]);
  const m = snaps[0].data();
  const o = snaps[2].data();
  if (!m || m.userId !== uid || m.status !== "active" ||
      ["organizationId", "tenantId", "role", "accessLevel", "accessScope"]
          .some((k) => m[k] !== p[k]) ||
      snaps[1].data()?.status !== "active" || !o || o.status !== "active" ||
      o.tenantId !== p.tenantId ||
      !["parish", "church", "branch"].includes(o.type)) deny();
  return org;
}

const configId = (type) => type === "sunday" ?
  "sundayAttendanceForm" : "otherAttendanceForm";
const validType = (type) => ["sunday", "midweek", "special"].includes(type);

/**
 * Save the configured count values and derive the standard totals for groups
 * that were counted only once. Roster marks remain authoritative for adults.
 * @param {Object} session Session as currently saved.
 * @param {Array} counts Configured flat count values.
 * @return {Object} Validated draft patch.
 */
function countPatch(session, counts) {
  const plan = checked(() => structure.validatePlan(session.attendancePlan));
  if (!structure.sameFields(session.attendanceFields,
      structure.planFields(plan))) fail("Invalid saved attendance fields.");
  const values = checked(() => structure.normalizeValues(plan, counts));
  const d = structure.describeCounts(plan, structure.valueMap(plan, values));
  const patch = {attendanceCounts: values};
  if (structure.usesAge(plan.mode) || structure.usesSex(plan.mode)) {
    patch.childrenCount = d.children;
  }
  if (structure.usesAge(plan.mode) && !rosterMode(session)) {
    patch.adultVisitorCount = d.adults;
    if (structure.usesSex(plan.mode)) {
      patch.adultSexBreakdown = {...emptySplit(),
        maleVisitors: d.adultSex.male, femaleVisitors: d.adultSex.female,
        unclassifiedVisitors: d.adultSex.unclassified};
    }
  }
  if ([patch.childrenCount, patch.adultVisitorCount].some(
      (n) => n !== undefined && (!Number.isSafeInteger(n) || n > 100000))) {
    fail("The combined headcount exceeds 100,000.");
  }
  return patch;
}

exports.manageAttendanceStructure = onCall(async (request) => {
  if (!request.auth || request.auth.token.email_verified !== true) deny();
  const p = request.data || {};
  if (!id(p.organizationId) ||
      !["configure", "start", "save", "close"].includes(p.action)) {
    fail("Invalid attendance request.");
  }
  const uid = request.auth.uid;
  const db = getFirestore();
  return db.runTransaction(async (tx) => {
    const org = await authorize(tx, db, uid, p.organizationId,
        p.action === "configure");
    if (p.action === "configure") {
      if (!validType(p.type)) fail("Select a service type.");
      const plan = checked(() => structure.validatePlan(p.plan));
      const ref = org.collection("configurations").doc(configId(p.type));
      const current = (await tx.get(ref)).data();
      const revision = current?.revision ?? 0;
      if (!Number.isSafeInteger(revision) || revision !== p.revision) {
        conflict("Configuration changed. Reload before saving.");
      }
      const next = {schemaVersion: 2, revision: revision + 1,
        attendancePlan: plan, fields: structure.planFields(plan),
        sexBreakdownEnabled: structure.usesSex(plan.mode)};
      tx.set(ref, {...next, updatedAt: stamp()});
      return next;
    }
    if (!id(p.sessionId)) fail("Select an attendance session.");
    const ref = org.collection("attendanceRecords").doc(p.sessionId);
    const session = (await tx.get(ref)).data();
    if (p.action === "start") {
      if (session) return {sessionId: ref.id};
      const s = p.selection || {};
      const date = new Date(s.date + "T00:00:00Z");
      if (typeof s.date !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(s.date) ||
          !Number.isFinite(date.getTime()) ||
          date.toISOString().slice(0, 10) !== s.date ||
          !validType(s.type) || !["1", "2", "3", "4", "5"].includes(s.number) ||
          p.sessionId !== `session_${s.date}_${s.type}_${s.number}` ||
          (s.type === "sunday" && date.getUTCDay() !== 0) ||
          (s.type === "midweek" && ![1, 2, 3, 4, 5]
              .includes(date.getUTCDay())) ||
          !Array.isArray(p.rosterIds) || p.rosterIds.length > 20000 ||
          !p.rosterIds.every(id) ||
          new Set(p.rosterIds).size !== p.rosterIds.length ||
          (s.type !== "sunday" && p.rosterIds.length)) {
        fail("Select a valid service date and register.");
      }
      const config = (await tx.get(org.collection("configurations")
          .doc(configId(s.type)))).data();
      if (config?.schemaVersion !== 2 || config.revision !== p.revision) {
        conflict("Attendance settings changed. Start attendance again.");
      }
      const plan = checked(() => structure.validatePlan(config.attendancePlan));
      const fields = structure.planFields(plan);
      tx.create(ref, {schema: 2, date: s.date, type: s.type, number: s.number,
        status: "open", rosterIds: p.rosterIds, presentMemberIds: [],
        adultVisitorCount: 0, childrenCount: 0, recordedByUid: uid,
        updatedAt: stamp(), attendanceConfigurationRevision: config.revision,
        attendancePlan: plan, attendanceFields: fields,
        attendanceCounts: fields.map(() => null),
        ...(config.sexBreakdownEnabled ? {adultSexBreakdown: emptySplit()} :
          {})});
      return {sessionId: ref.id};
    }
    if (!session || session.schema !== 2 || session.status !== "open" ||
        !session.attendancePlan) conflict("Attendance is not open.");
    if (p.action === "save") {
      if (!Array.isArray(p.expected) ||
          JSON.stringify(p.expected) !==
          JSON.stringify(session.attendanceCounts)) {
        conflict("Counts changed on another device. Review the saved counts.");
      }
      const patch = countPatch(session, p.counts);
      tx.update(ref, {...patch, updatedAt: stamp()});
    } else {
      // Validate against the latest marks and visitor counts. The snapshot is
      // never taken from today's configuration when closing an older session.
      const counts = checked(() => structure.validateFinal(session));
      tx.update(ref, {attendanceCounts: counts, status: "closed",
        closedByUid: uid, closedAt: stamp(), updatedAt: stamp()});
    }
    return {sessionId: ref.id};
  });
});
