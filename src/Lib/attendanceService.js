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

  snapshot.docs.forEach((docSnap) => {
    const data = docSnap.data();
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

  return Object.entries(latestByDate)
    .map(([date, value]) => ({
      id: value.id,
      date,
      ...value.data,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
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
      : [];

    map[date] = {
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
  onError
) => {
  const q = query(
    createWorkspaceScope(workspace).collection(ATTENDANCE_COLLECTION),
    where("date", ">=", startDate),
    where("date", "<=", endDate)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const records = normalizeLatestRecordsByDate(snapshot);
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
