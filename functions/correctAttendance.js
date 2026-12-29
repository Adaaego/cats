// Correct a finalized headcount without reopening the session or posting money.
// Only the attendance document and its immutable audit event are written.
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const structure = require("./attendanceStructureServer");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");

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
const id = (value) => typeof value === "string" && value.length > 0 &&
  value.length <= 200 && value.trim() === value && !value.includes("/") &&
  ![".", ".."].includes(value);
const validCount = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 100000;
const count = (n) => {
  if (!validCount(n)) fail("Enter whole counts between 0 and 100,000.");
  return n;
};
// Older records may have stored headcounts as numeric strings.
const savedCount = (n, max = 100000) => {
  if ((typeof n !== "number" && typeof n !== "string") ||
      String(n).trim() === "") return null;
  const value = Number(n);
  return Number.isSafeInteger(value) && value >= 0 && value <= max ?
    value : null;
};
const validDate = (date) => {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }
  const d = new Date(date + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === date;
};
const key = (date, type, number) => `session_${date}_${type}_${number}`;
const stamp = () => FieldValue.serverTimestamp();

// The client mirrors this token. Include the original closure/update time,
// not just a correction counter: a session may have changed before this batch.
const version = (session) => {
  if (!session) return null;
  const ts = session.updatedAt || session.closedAt;
  return [session.attendanceCorrectionRevision ?? 0,
    ts?.seconds ?? "", ts?.nanoseconds ?? ""].join(":");
};
const uniqueIds = (values) => Array.isArray(values) &&
  values.every(id) && new Set(values).size === values.length;

/**
 * Snapshot headcounts separately from financial records. Missing values are
 * null, not zero; a manual headcount is not individual member attendance.
 * @param {Object} session Saved schema 2 session.
 * @return {Object} Headcount snapshot.
 */
function summary(session) {
  const b = session.adultSexBreakdown;
  const present = session.presentMemberIds.length;
  const adults = present + session.adultVisitorCount;
  const sex = b ? {
    male: b.maleMemberIds.length + b.maleVisitors,
    female: b.femaleMemberIds.length + b.femaleVisitors,
    unclassified: present - b.maleMemberIds.length -
      b.femaleMemberIds.length + b.unclassifiedVisitors,
  } : null;
  return {
    adults, children: session.childrenCount,
    total: adults + session.childrenCount,
    marked: session.manualHeadcount || !session.rosterIds.length ?
      null : present,
    visitors: session.manualHeadcount || !session.rosterIds.length ?
      null : session.adultVisitorCount,
    sex,
    additional: (session.attendanceFields || []).map((field, i) => ({
      id: field.id, name: field.name,
      value: session.attendanceCounts[i] ?? null,
    })),
  };
}

/**
 * Validate the original session before allowing any edits. Keep historical
 * field labels and sex classifications of previously marked members.
 * @param {Object} s Existing session.
 */
function validateSession(s) {
  if (!uniqueIds(s.presentMemberIds) || !uniqueIds(s.rosterIds) ||
      !s.presentMemberIds.every((v) => s.rosterIds.includes(v)) ||
      !validCount(s.adultVisitorCount) || !validCount(s.childrenCount) ||
      (s.manualHeadcount &&
        (s.presentMemberIds.length || s.rosterIds.length))) {
    conflict("The saved attendance is inconsistent. Contact support.");
  }
  const fields = s.attendanceFields || [];
  const values = s.attendanceCounts || [];
  if (!Array.isArray(fields) || !Array.isArray(values) ||
      fields.length > (s.attendancePlan ? structure.MAX_CELLS : 10) ||
      fields.length !== values.length ||
      !uniqueIds(fields.map((f) => f?.id)) ||
      fields.some((f) => typeof f.name !== "string" || !f.name.trim()) ||
      values.some((v) => v !== null && !validCount(v))) {
    conflict("The saved additional attendance counts are inconsistent.");
  }
  const b = s.adultSexBreakdown;
  if (b && (!uniqueIds(b.maleMemberIds) || !uniqueIds(b.femaleMemberIds) ||
      [...b.maleMemberIds, ...b.femaleMemberIds].some(
          (v) => !s.presentMemberIds.includes(v)) ||
      b.maleMemberIds.some((v) => b.femaleMemberIds.includes(v)) ||
      ![b.maleVisitors, b.femaleVisitors, b.unclassifiedVisitors]
          .every(validCount) ||
      b.maleVisitors + b.femaleVisitors + b.unclassifiedVisitors !==
        s.adultVisitorCount)) {
    conflict("The saved adult breakdown is inconsistent. Contact support.");
  }
}

/**
 * Calculate a corrected session and explicit before/after rows. No writes are
 * performed here, so validation always precedes the transaction's commit.
 * @param {?Object} old Existing session or null.
 * @param {?Object} record Original financial service record, if supplied.
 * @param {Object} payload Submitted counts and member marks.
 * @param {Map} changedMembers Server-read member profiles for changed marks.
 * @return {Object} Validated correction plan.
 */
function correctionPlan(old, record, payload, changedMembers) {
  if (old) validateSession(old);
  const original = old || {
    manualHeadcount: true, rosterIds: [], presentMemberIds: [],
    adultVisitorCount: 0, childrenCount: 0,
  };
  // Never infer a historic optional configuration from today's settings.
  const before = old ? summary(old) : {
    adults: savedCount(record?.numberAdults),
    children: savedCount(record?.numberChildren),
    total: savedCount(record?.totalAttendance, 200000) ??
      (savedCount(record?.numberAdults) !== null &&
        savedCount(record?.numberChildren) !== null ?
        savedCount(record.numberAdults) + savedCount(record.numberChildren) :
        null),
    marked: null, visitors: null, sex: null, additional: [],
  };
  const ids = payload.presentMemberIds;
  if (!uniqueIds(ids) || !ids.every((v) => original.rosterIds.includes(v))) {
    fail("Select members from the saved attendance register.");
  }
  const marked = ids.filter((v) => !original.presentMemberIds.includes(v));
  const unmarked = original.presentMemberIds.filter((v) => !ids.includes(v));
  if (marked.length + unmarked.length > 200) {
    fail("Correct up to 200 member marks at a time.");
  }
  if (marked.some((v) => !changedMembers.get(v))) {
    fail("A selected member no longer exists in this parish.");
  }
  const children = count(payload.childrenCount);
  const visitors = count(payload.adultVisitorCount);
  count(ids.length + visitors);
  const fields = original.attendanceFields || [];
  const values = payload.attendanceCounts;
  if (!Array.isArray(values) || values.length !== fields.length) {
    fail("Submit the original additional attendance fields.");
  }
  const attendanceCounts = values.map((n) => n === null ? null : count(n));
  const patch = {
    presentMemberIds: ids, adultVisitorCount: visitors,
    childrenCount: children,
    ...(original.attendanceFields ? {attendanceCounts} : {}),
  };
  if (original.adultSexBreakdown) {
    const b = original.adultSexBreakdown;
    const split = payload.adultSexCounts;
    if (!split || Object.keys(split).length !== 3 ||
        !["male", "female", "unclassified"].every(
            (v) => Object.hasOwn(split, v))) {
      fail("Enter the three adult breakdown counts.");
    }
    const male = count(split.male);
    const female = count(split.female);
    const unknown = count(split.unclassified);
    if (male + female + unknown !== visitors) {
      fail("The adult breakdown must equal the unmarked adult count.");
    }
    // Old marks retain their historical sex. Only newly added marks use
    // the member profile at the time of this correction.
    patch.adultSexBreakdown = {
      ...b,
      maleMemberIds: b.maleMemberIds.filter((v) => ids.includes(v))
          .concat(marked.filter((v) => changedMembers.get(v)?.sex === "male")),
      femaleMemberIds: b.femaleMemberIds.filter((v) => ids.includes(v))
          .concat(marked.filter(
              (v) => changedMembers.get(v)?.sex === "female")),
      maleVisitors: male, femaleVisitors: female,
      unclassifiedVisitors: unknown, lastMarkId: "",
    };
  } else if (payload.adultSexCounts !== undefined) {
    fail("This attendance does not use the adult breakdown.");
  }
  // A correction uses the original plan and must reconcile every group
  // to its corrected totals. Store normalized values in the same audit event.
  if (original.attendancePlan) {
    try {
      patch.attendanceCounts = structure.validateFinal({...original, ...patch});
    } catch (error) {
      fail(error.message);
    }
  }
  const after = summary({...original, ...patch});
  const changes = [];
  const add = (label, before, after) => {
    if (before !== after) changes.push({label, before, after});
  };
  add("Adults", before.adults, after.adults);
  add("Children", before.children, after.children);
  add("Total attendance", before.total, after.total);
  add("Registered members present", before.marked, after.marked);
  add("Adult visitors", before.visitors, after.visitors);
  for (const [label, k] of [["Male adults", "male"],
    ["Female adults", "female"], ["Sex not recorded", "unclassified"]]) {
    add(label, before.sex?.[k] ?? null, after.sex?.[k] ?? null);
  }
  after.additional.forEach((f, i) => {
    add(f.name, before.additional[i]?.value ?? null, f.value);
  });
  const marks = [...marked, ...unmarked].map((memberId) => ({
    memberId,
    name: String(changedMembers.get(memberId)?.fullName ||
      "Member no longer in directory").slice(0, 200),
    before: !marked.includes(memberId), after: marked.includes(memberId),
  }));
  if (old && !changes.length && !marks.length) {
    // Creating a missing canonical attendance session is itself a change.
    conflict("No attendance figures or member marks have changed.");
  }
  return {patch, before, after, changes, marks};
}

exports.correctAttendance = onCall(async (request) => {
  if (!request.auth || request.auth.token.email_verified !== true) deny();
  const uid = request.auth.uid;
  const p = request.data || {};
  if (!id(p.organizationId) || !id(p.sessionId) ||
      (p.serviceRecordId != null && !id(p.serviceRecordId)) ||
      (p.expectedVersion !== null && typeof p.expectedVersion !== "string") ||
      typeof p.reason !== "string" || p.reason.trim().length < 3 ||
      p.reason.trim().length > 500) {
    fail("Provide a valid attendance record and correction reason.");
  }
  const db = getFirestore();
  return db.runTransaction(async (tx) => {
    const profile = (await tx.get(db.collection("users").doc(uid))).data();
    if (!profile || profile.access !== true || profile.status !== "active" ||
        profile.role !== "admin" || profile.accessLevel !== "contributor" ||
        profile.accessScope !== "own" ||
        profile.organizationId !== p.organizationId ||
        !id(profile.tenantId) || !id(profile.membershipId)) deny();
    const org = db.collection("organizations").doc(p.organizationId);
    const [memberSnap, tenantSnap, orgSnap] = await Promise.all([
      tx.get(db.collection("memberships").doc(profile.membershipId)),
      tx.get(db.collection("tenants").doc(profile.tenantId)),
      tx.get(org),
    ]);
    const m = memberSnap.data();
    const o = orgSnap.data();
    if (!m || m.userId !== uid || m.status !== "active" ||
        ["organizationId", "tenantId", "role", "accessLevel", "accessScope"]
            .some((k) => m[k] !== profile[k]) ||
        tenantSnap.data()?.status !== "active" || !o || o.status !== "active" ||
        o.tenantId !== profile.tenantId ||
        !["parish", "church", "branch"].includes(o.type)) deny();
    const ref = org.collection("attendanceRecords").doc(p.sessionId);
    const snap = await tx.get(ref);
    const old = snap.data() || null;
    let record = null;
    if (p.serviceRecordId) {
      const recordRef = org.collection("service-records")
          .doc(p.serviceRecordId);
      record = (await tx.get(recordRef)).data();
      if (!record) conflict("Service record no longer exists.");
    }
    const date = record?.date ?? old?.date;
    let type = record ? (record.serviceType || {
      "sunday-service": "sunday", "mid-week-service": "midweek",
      "special-service": "special",
    }[record.type]) : old?.type;
    const number = String(record ?
      record.serviceNumber || "1" : old?.number);
    if (!validDate(date) || !["sunday", "midweek", "special"].includes(type) ||
        !["1", "2", "3", "4", "5"].includes(number)) {
      conflict("The service identity is invalid.");
    }
    // Match the same historical weekday fallback used by the service
    // register and analytics, but never follow an unrelated explicit link.
    const weekday = new Date(date + "T00:00:00Z").getUTCDay();
    if (record && type === "sunday" && weekday >= 1 && weekday <= 5 &&
        p.sessionId === key(date, "midweek", number) && old) {
      const sunday = await tx.get(org.collection("attendanceRecords")
          .doc(key(date, "sunday", number)));
      if (!sunday.exists) type = "midweek";
    }
    if (p.sessionId !== key(date, type, number) ||
        (record?.attendanceSessionId &&
          record.attendanceSessionId !== p.sessionId) ||
        (old && (old.schema !== 2 || old.date !== date || old.type !== type ||
          String(old.number) !== number))) {
      conflict("Attendance does not match this service.");
    }
    if (!old && !record) conflict("Attendance session no longer exists.");
    if (old && old.status !== "closed") {
      conflict("Close the current attendance session before correcting it.");
    }
    if (version(old) !== p.expectedVersion) {
      conflict("Attendance changed. Close and reopen the correction.");
    }
    if (old) validateSession(old);
    const nextIds = p.presentMemberIds;
    if (!uniqueIds(nextIds) ||
        nextIds.some((v) => !old?.rosterIds.includes(v))) {
      fail("Select members from the saved attendance register.");
    }
    const oldIds = old?.presentMemberIds || [];
    const changed = [...nextIds.filter((v) => !oldIds.includes(v)),
      ...oldIds.filter((v) => !nextIds.includes(v))];
    if (changed.length > 200) fail("Correct up to 200 member marks at a time.");
    const profiles = changed.length ? await tx.getAll(...changed.map(
        (v) => org.collection("members").doc(v))) : [];
    const changedMembers = new Map(profiles.map((s) => [s.id, s.data()]));
    const plan = correctionPlan(old, record, p, changedMembers);
    const revision = (old?.attendanceCorrectionRevision ?? 0) + 1;
    if (!Number.isSafeInteger(revision) || revision < 1) {
      conflict("Invalid attendance correction revision.");
    }
    const editor = [profile.displayName, profile.email,
      request.auth.token.email]
        .find((v) => typeof v === "string" && v.trim()) || uid;
    const audit = org.collection("audit_logs").doc();
    const patch = {...plan.patch, updatedAt: stamp(),
      attendanceCorrectionRevision: revision,
      lastAttendanceCorrectionId: audit.id};
    if (old) {
      tx.update(ref, patch);
    } else {
      // Older financial records and records submitted without attendance
      // acquire one canonical closed manual session. The original service
      // document is preserved, and all reports read this session.
      tx.create(ref, {schema: 2, date, type, number, status: "closed",
        manualHeadcount: true, rosterIds: [], recordedByUid: uid,
        closedByUid: uid, closedAt: stamp(), ...patch});
    }
    tx.create(audit, {
      action: "attendance-correction", organizationId: p.organizationId,
      attendanceSessionId: ref.id, serviceRecordId: p.serviceRecordId || null,
      serviceDate: date, serviceType: type, serviceNumber: number,
      revision, reason: p.reason.trim(), editedByUid: uid,
      editedByName: editor, editedAt: stamp(),
      before: plan.before, after: plan.after,
      changes: plan.changes, memberChanges: plan.marks,
      createdSession: !old,
    });
    return {sessionId: ref.id, revision, auditId: audit.id};
  });
});
