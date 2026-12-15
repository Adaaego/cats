import { validServiceDate } from "./serviceDates";
import { createWorkspaceScope } from "./firestoreScope";
// Resolve paths from the authorized workspace supplied by the caller.
// If access fails, check the organisation assignment and Firestore rules.
import { onSnapshot, query, where } from "firebase/firestore";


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
import { runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/firebase";
export const sessionKey = (date, type, number) => `session_${date}_${type}_${number}`;
export function watchSessions(workspace, callback, onError) {
  return onSnapshot(createWorkspaceScope(workspace).collection(ATTENDANCE_COLLECTION), snap => {
    callback(snap.docs.map(d => ({ ...d.data(), id: d.id })).filter(d => d.schema === 2).sort((a,b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)));
  }, onError);
}
export async function changeSession(workspace, selection, action, value, uid) {
  const ref = createWorkspaceScope(workspace).doc(ATTENDANCE_COLLECTION, sessionKey(selection.date, selection.type, selection.number));
  // Transactions read the latest server state so two phones cannot overwrite each other's marks.
  return runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    const current = snap.exists() ? snap.data() : null;
    if (action === "start") {
      if (current) return;
      if (!validServiceDate(selection.date, selection.type)) throw new Error("Select a valid date for this service type.");
      tx.set(ref, { schema: 2, ...selection, status: "open", presentMemberIds: [], rosterIds: value, adultVisitorCount: 0, childrenCount: 0, recordedByUid: uid, updatedAt: serverTimestamp() });
      return;
    }
    if (!current) throw new Error("Start the session first.");
    if (action === "reopen") {
      if (current.status !== "closed") throw new Error("Session is already open.");
      tx.update(ref, { status: "open", updatedAt: serverTimestamp() });
      return;
    }
    if (current.status !== "open") throw new Error("Attendance is closed.");
    const patch = { updatedAt: serverTimestamp() };
    if (action === "mark") {
      const ids = new Set(current.presentMemberIds);
      if (value.present) ids.add(value.id); else ids.delete(value.id);
      patch.presentMemberIds = [...ids];
      patch.rosterIds = [...new Set([...current.rosterIds, value.id])];
    } else if (action === "counts") {
      patch[value.field] = value.count;
    } else if (action === "close") {
      patch.status = "closed";
      patch.closedByUid = uid;
      patch.closedAt = serverTimestamp();
    } else throw new Error("Unknown attendance action.");
    tx.update(ref, patch);
  });
}
