/**
 * Parish attendance persistence and history.
 *
 * The attendance page reads members and sessions separately. This module owns
 * changes to organizations/{organizationId}/attendanceRecords/{sessionId}.
 * Financial service records read the linked session; they do not need another
 * financial posting when a headcount is corrected.
 */
import { attendanceFormId, attendanceSnapshot, parseAdultSexCounts, adultSexCountTotal, visitorSexCounts } from "./attendanceFields";
import { readAttendanceConfiguration } from "./attendanceConfiguration";
import { validServiceDate } from "./serviceDates";
import { createWorkspaceScope } from "./firestoreScope";
// Resolve paths from the authorized workspace supplied by the caller.
// If access fails, check the organisation assignment and Firestore rules.
import { getDocFromServer, onSnapshot, query, where } from "firebase/firestore";


const ATTENDANCE_COLLECTION = "attendanceRecords";

const getRecordTimestampScore = (data) => {
  const ts = data?.submittedAt || data?.createdAt;
  if (!ts) return 0;

  const seconds = ts.seconds || 0;
  const nanoseconds = ts.nanoseconds || 0;

  return seconds * 1000000000 + nanoseconds;
};

const normalizeLatestRecordsByDate = (snapshot) => {
  const latestByDate = {};
  const sessions = [];

  snapshot.docs.forEach((docSnap) => {
    const data = docSnap.data();
    if (data.schema === 2) {
      if (data.status === "closed") sessions.push({ ...data, id: docSnap.id });
      return;
    }
    const date = data?.date;

    if (!date) return;

    const nextScore = getRecordTimestampScore(data);
    const current = latestByDate[date];

    if (!current || nextScore > current.score) {
      latestByDate[date] = {
        id: docSnap.id,
        score: nextScore,
        data,
      };
    }
  });

  const legacy = Object.entries(latestByDate)
    .map(([date, value]) => ({
      id: value.id,
      date,
      ...value.data,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return [...legacy, ...sessions].sort((a,b) => a.date.localeCompare(b.date));
};

const buildPresenceMap = (records) => {
  const map = {};

  records.forEach((record) => {
    const date = record.date;
    const presentMemberIds = Array.isArray(record.presentMemberIds)
      ? record.presentMemberIds
      : [];
    const absentMemberIds = Array.isArray(record.absentMemberIds)
      ? record.absentMemberIds
      : (record.rosterIds || []).filter(id => !presentMemberIds.includes(id));

    map[date] ||= {
      hasRecord: true,
      members: {},
    };

    presentMemberIds.forEach((memberId) => {
      map[date].members[memberId] = true;
    });

    absentMemberIds.forEach((memberId) => {
      if (map[date].members[memberId] === undefined) {
        map[date].members[memberId] = false;
      }
    });
  });

  return map;
};

/**
 * Subscribes to attendance records inside a date window.
 * Dates are stored as YYYY-MM-DD strings, so range queries work correctly.
 */
export const subscribeToAttendanceWindow = (
  workspace,
  startDate,
  endDate,
  callback,
  onError,
  { allServices = false } = {}
) => {
  const q = query(
    createWorkspaceScope(workspace).collection(ATTENDANCE_COLLECTION),
    where("date", ">=", startDate),
    where("date", "<=", endDate)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const records = normalizeLatestRecordsByDate(snapshot).filter(record => allServices || (record.schema === 2 ? record.type === "sunday" : new Date(`${record.date}T00:00:00`).getDay() === 0));
      const presenceMap = buildPresenceMap(records);

      callback({
        records,
        presenceMap,
      });
    },
    (error) => {
      console.error("Error subscribing to attendance records:", error);
      if (onError) onError(error);
    }
  );
};

// A deterministic session key prevents duplicate sessions for the same service.
import { arrayRemove, arrayUnion, runTransaction, serverTimestamp, updateDoc } from "firebase/firestore";
import { db, functions } from "../firebase/firebase";
import { httpsCallable } from "firebase/functions";
export const sessionKey = (date, type, number) => `session_${date}_${type}_${number}`;
export function watchSessions(workspace, callback, onError) {
  // Retain unchanged document objects instead of decoding every past service
  // on every tap. Metadata events indicate when the local write is confirmed.
  const records = new Map();
  return onSnapshot(createWorkspaceScope(workspace).collection(ATTENDANCE_COLLECTION), { includeMetadataChanges: true }, snap => {
    for (const change of snap.docChanges({ includeMetadataChanges: true })) {
      const d = change.doc;
      if (change.type === "removed") { records.delete(d.id); continue; }
      const data = d.data();
      if (data.schema === 2) records.set(d.id, { ...data, id: d.id, pendingWrites: d.metadata.hasPendingWrites });
      else records.delete(d.id);
    }
    callback([...records.values()].sort((a,b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)));
  }, onError);
}
/**
 * Apply a single attendance action to the selected date/type/service number.
 * Marks are atomic array transforms on the existing session. The scoped rules
 * verify the member and classification when adding a mark; other recorders'
 * changes are not overwritten. Count edits retain the original transaction
 * and structured configuration/finalization routes.
 */
export async function changeSession(workspace, selection, action, value, uid) {
  const ref = createWorkspaceScope(workspace).doc(ATTENDANCE_COLLECTION, sessionKey(selection.date, selection.type, selection.number));
  if (action === "mark") {
    // A cached directory row already supplies the sex. Firestore validates it
    // against the parish's member document; no client-side profile fetch or
    // session transaction is needed on every tap. Local listeners reflect the
    // write immediately, and reject/roll it back if authorization fails.
    if (!value || typeof value.id !== "string" || !value.id ||
        value.id.length > 200 || value.id.includes("/") ||
        typeof value.present !== "boolean") throw new Error("Invalid member mark.");
    if (value.split && value.present && !["male", "female"].includes(value.sex)) {
      throw new Error("Set this member's sex in the member directory before marking them present.");
    }
    const transform = include => include ? arrayUnion(value.id) : arrayRemove(value.id);
    const patch = {
      lastMarkedMemberId: value.id,
      presentMemberIds: transform(value.present),
      rosterIds: arrayUnion(value.id),
      updatedAt: serverTimestamp(),
    };
    if (value.split) {
      patch["adultSexBreakdown.maleMemberIds"] = transform(value.present && value.sex === "male");
      patch["adultSexBreakdown.femaleMemberIds"] = transform(value.present && value.sex === "female");
      patch["adultSexBreakdown.lastMarkId"] = value.id;
    }
    return updateDoc(ref, patch);
  }
  // Extended snapshots and their final validation are server-managed.
  // Counts and legacy session lifecycle retain their original flow.
  const callable = httpsCallable(functions, "manageAttendanceStructure");
  let startConfig;
  if (action === "start") {
    startConfig = readAttendanceConfiguration(await getDocFromServer(
      createWorkspaceScope(workspace).doc("configurations", attendanceFormId(selection.type))
    ));
    if (startConfig.schemaVersion === 2) {
      return callable({ action: "start", organizationId: workspace.organizationId,
        sessionId: ref.id, selection, rosterIds: value, revision: startConfig.revision });
    }
  }
  if (action === "structuredCounts" || (action === "close" && value?.structured)) {
    return callable({ action: action === "close" ? "close" : "save",
      organizationId: workspace.organizationId, sessionId: ref.id,
      ...(action === "structuredCounts" ? value : {}) });
  }
  // Transactions read the latest server state so two phones cannot overwrite each other's marks.
  return runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    const current = snap.exists() ? snap.data() : null;
    if (action === "start") {
      if (current) return;
      if (!validServiceDate(selection.date, selection.type)) throw new Error("Select a valid date for this service type.");
      // The server read above avoids adding an unauthorized configuration
      // verify operation to the client's attendance transaction. Rules still
      // compare this snapshot to the current revision at creation.
      const config = startConfig;
      tx.set(ref, { ...attendanceSnapshot(config), schema: 2, ...selection, status: "open", presentMemberIds: [], rosterIds: value, adultVisitorCount: 0, childrenCount: 0, recordedByUid: uid, updatedAt: serverTimestamp() });
      return;
    }
    if (!current) throw new Error("Start the session first.");
    // Once closed, the session may only be changed by the audited callable.
    if (current.status !== "open") throw new Error("Attendance is closed.");
    const patch = { updatedAt: serverTimestamp() };
    if (action === "counts") {
      if (!["adultVisitorCount", "childrenCount"].includes(value.field) || !Number.isInteger(value.count) || value.count < 0 || value.count > 100000) throw new Error("Invalid attendance count.");
      if (value.field === "adultVisitorCount" && current.adultSexBreakdown) {
        throw new Error("Save the adult male and female breakdown instead.");
      }
      patch[value.field] = value.count;
    } else if (action === "adultSexCounts") {
      if (!current.adultSexBreakdown) throw new Error("This session does not use the adult sex breakdown.");
      const existing = visitorSexCounts(current);
      if (JSON.stringify(existing) !== JSON.stringify(value.expected)) {
        throw new Error("Adult counts changed on another device. Discard changes and review the saved counts.");
      }
      const counts = parseAdultSexCounts(value.counts);
      // This is the same total that the rest of attendance and service history
      // already use. Write the split and the total atomically.
      patch.adultVisitorCount = adultSexCountTotal(counts);
      patch.adultSexBreakdown = { ...current.adultSexBreakdown,
        maleVisitors: counts.male, femaleVisitors: counts.female,
        unclassifiedVisitors: counts.unclassified };
    } else if (action === "additionalCounts") {
      // The snapshot is immutable; only values can change. Detect concurrent
      // edits rather than silently replacing counts entered on another device.
      if (!Array.isArray(current.attendanceFields) || !Array.isArray(current.attendanceCounts) ||
          !Array.isArray(value.counts) || value.counts.length !== current.attendanceFields.length ||
          value.counts.some(n => n !== null && (!Number.isInteger(n) || n < 0 || n > 100000))) throw new Error("Invalid additional attendance counts.");
      if (JSON.stringify(current.attendanceCounts) !== JSON.stringify(value.expected)) throw new Error("Attendance changed on another device. Select this session again and review the counts.");
      patch.attendanceCounts = value.counts;
    } else if (action === "close") {
      patch.status = "closed";
      patch.closedByUid = uid;
      patch.closedAt = serverTimestamp();
    } else throw new Error("Unknown attendance action.");
    tx.update(ref, patch);
  });
}
