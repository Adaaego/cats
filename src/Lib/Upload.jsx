import { validMemberSex } from "./attendanceFields";
import { validateBirthday } from "./birthday";
import { createWorkspaceScope } from "./firestoreScope";
// Resolve paths from the authorized workspace supplied by the caller.
// If access fails, check the organisation assignment and Firestore rules.
import { addDoc, serverTimestamp } from "firebase/firestore";


const SERVICE_RECORDS_COLLECTION = "service-records";
const MEMBERS_COLLECTION = "members";
const ATTENDANCE_COLLECTION = "attendanceRecords";

const removeEmptyValues = (data) => {
  return Object.fromEntries(
    Object.entries(data).filter(([, value]) => {
      if (value === undefined || value === null) return false;
      if (typeof value === "string" && value.trim() === "") return false;
      return true;
    })
  );
};

const addDocumentToCollection = async (workspace, collectionName, data) => {
  if (!collectionName) {
    throw new Error("A collection name is required.");
  }

  if (!data || typeof data !== "object") {
    throw new Error("A valid data object is required.");
  }

  const cleanData = removeEmptyValues(data);

  const payload = {
    ...cleanData,
    createdAt: serverTimestamp(),
  };

  const docRef = await addDoc(createWorkspaceScope(workspace).collection(collectionName), payload);

  return {
    id: docRef.id,
    ...payload,
  };
};

export const submitServiceRecord = async (workspace, { type, data }) => {
  if (!workspace?.can?.("finance.create")) throw new Error("Submission permission is required.");
  if (!type) {
    throw new Error("A record type is required.");
  }

  return addDocumentToCollection(workspace, SERVICE_RECORDS_COLLECTION, {
    type,
    ...data,
    submittedAt: serverTimestamp(),
  });
};

export const submitMember = async (workspace, { fullName, phoneNumber, status = "active", birthday = "", sex }) => {
  if (!workspace?.can?.("members.create")) throw new Error("Submission permission is required.");
  if (!validMemberSex(sex)) throw new Error("Select the member’s sex.");
  return addDocumentToCollection(workspace, MEMBERS_COLLECTION, {
    sex,
    fullName: fullName?.trim(),
    phoneNumber: phoneNumber?.trim(),
    birthday: validateBirthday(birthday),
    status,
  });
};

/**
 * Saves one completed attendance record.
 * The date is created automatically when attendance is closed.
 */
export const submitAttendanceRecord = async (workspace, { members, presentMemberIds }) => {
  if (!workspace?.can?.("attendance.create")) throw new Error("Submission permission is required.");
  if (!Array.isArray(members)) {
    throw new Error("Members must be provided as an array.");
  }

  if (!Array.isArray(presentMemberIds)) {
    throw new Error("Present members must be provided as an array.");
  }

  const today = new Date().toISOString().split("T")[0];

  const presentMembers = members
    .filter((member) => presentMemberIds.includes(member.id))
    .map((member) => ({
      memberId: member.id,
      fullName: member.fullName,
      phoneNumber: member.phoneNumber || "",
      attendanceStatus: "present",
    }));

  const absentMembers = members
    .filter((member) => !presentMemberIds.includes(member.id))
    .map((member) => ({
      memberId: member.id,
      fullName: member.fullName,
      phoneNumber: member.phoneNumber || "",
      attendanceStatus: "absent",
    }));

  return addDocumentToCollection(workspace, ATTENDANCE_COLLECTION, {
    type: "member-attendance",
    date: today,
    totalMembers: members.length,
    presentCount: presentMembers.length,
    absentCount: absentMembers.length,
    presentMemberIds,
    absentMemberIds: absentMembers.map((member) => member.memberId),
    presentMembers,
    absentMembers,
    attendanceList: [...presentMembers, ...absentMembers],
    submittedAt: serverTimestamp(),
  });
};
