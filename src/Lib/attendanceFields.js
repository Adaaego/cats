// Optional headcounts describe groups within attendance, not extra attendees.
export const MAX_ATTENDANCE_FIELDS = 10;
export const MAX_HEADCOUNT = 100000;
export const attendanceFormId = type => type === "sunday" ? "sundayAttendanceForm" : "otherAttendanceForm";
export const emptyAttendanceConfiguration = () => ({ schemaVersion: 1, revision: 0, fields: [], sexBreakdownEnabled: false });
export const memberSexLabel = sex => sex === "male" ? "Male" : sex === "female" ? "Female" : "Not recorded";
export const validMemberSex = sex => sex === "male" || sex === "female";

export function validateAttendanceFields(fields, sexBreakdownEnabled = false) {
  if (!Array.isArray(fields) || fields.length > MAX_ATTENDANCE_FIELDS) throw new Error("Choose up to 10 additional counts.");
  const reserved = ["adult", "adults", "number of adults", "children", "number of children", "total", "total attendance"];
  // The structured adult breakdown already supplies these counts. Prevent an
  // administrator accidentally asking the officer to record the same totals twice.
  if (sexBreakdownEnabled) reserved.push("male", "female", "males", "females",
    "number of males", "number of females", "male adults", "female adults",
    "number of male adults", "number of female adults", "adult sex breakdown");
  const ids = new Set(), names = new Set(reserved);
  return fields.map(field => {
    const name = typeof field.name === "string" ? field.name.trim() : "";
    if (!name || name.length > 80 || typeof field.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(field.id)) {
      throw new Error("Enter a valid name for each attendance count.");
    }
    const normalized = name.toLowerCase().replace(/\s+/g, " ");
    if (ids.has(field.id) || names.has(normalized)) throw new Error("Each attendance count must have a distinct name.");
    ids.add(field.id);
    names.add(normalized);
    return { id: field.id, name };
  });
}

export function parseAttendanceCounts(fields, draft) {
  return fields.map(field => {
    const raw = draft[field.id];
    // Blank is unknown, whereas an explicitly entered zero is a real count.
    if (raw == null || raw === "") return null;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0 || value > MAX_HEADCOUNT) {
      throw new Error(`Enter a whole number between 0 and 100,000 for ${field.name}.`);
    }
    return value;
  });
}

export function attendanceSnapshot(config, counts = config.fields.map(() => null)) {
  return {
    attendanceConfigurationRevision: config.revision,
    attendanceFields: validateAttendanceFields(config.fields, config.sexBreakdownEnabled),
    attendanceCounts: counts,
    ...(config.sexBreakdownEnabled ? { adultSexBreakdown: emptyAdultSexBreakdown() } : {}),
  };
}

export function attendanceRows(record) {
  if (!Array.isArray(record?.attendanceFields) || !Array.isArray(record?.attendanceCounts)) return [];
  return record.attendanceFields.map((field, i) => ({
    id: field.id, name: field.name, value: record.attendanceCounts[i] ?? null,
  }));
}

// Only adults are classified here. Children retain the standard separate count.
// All marked members are adults according to the existing attendance model.
export const ADULT_SEX_KEYS = ["male", "female", "unclassified"];
export const emptyAdultSexCounts = () => ({ male: "", female: "", unclassified: "" });
export const emptyAdultSexBreakdown = () => ({
  maleMemberIds: [], femaleMemberIds: [],
  maleVisitors: 0, femaleVisitors: 0, unclassifiedVisitors: 0,
  lastMarkId: "",
});

export function parseAdultSexCounts(values) {
  const counts = Object.fromEntries(ADULT_SEX_KEYS.map(key => {
    const raw = values?.[key];
    if (raw != null && typeof raw !== "number" && typeof raw !== "string") {
      throw new Error("Enter valid adult headcounts.");
    }
    const number = raw == null || raw === "" ? 0 : Number(raw);
    if (!Number.isInteger(number) || number < 0 || number > MAX_HEADCOUNT) {
      throw new Error("Adult headcounts must be whole numbers between 0 and 100,000.");
    }
    return [key, number];
  }));
  if (adultSexCountTotal(counts) > MAX_HEADCOUNT) throw new Error("The combined adult headcount exceeds 100,000.");
  return counts;
}

export const adultSexCountTotal = counts => ADULT_SEX_KEYS.reduce((sum, key) => sum + Number(counts?.[key] || 0), 0);
export const hasAdultSexEntry = values => ADULT_SEX_KEYS.some(key => values?.[key] != null && values[key] !== "");

// Record the classification when a member is marked, not from the live
// directory when a historical record is reopened or viewed in a report.
export function markAdultSexBreakdown(snapshot, memberId, present, sex) {
  const male = new Set(snapshot.maleMemberIds);
  const female = new Set(snapshot.femaleMemberIds);
  male.delete(memberId);
  female.delete(memberId);
  if (present && sex === "male") male.add(memberId);
  if (present && sex === "female") female.add(memberId);
  return { ...snapshot, maleMemberIds: [...male], femaleMemberIds: [...female], lastMarkId: memberId };
}

export function visitorSexCounts(record) {
  const snapshot = record?.adultSexBreakdown;
  return snapshot ? { male: snapshot.maleVisitors, female: snapshot.femaleVisitors, unclassified: snapshot.unclassifiedVisitors } : null;
}

export function getAdultSexBreakdown(record) {
  const snapshot = record?.adultSexBreakdown;
  if (!snapshot) return null;
  const maleMembers = snapshot.maleMemberIds.length;
  const femaleMembers = snapshot.femaleMemberIds.length;
  const unclassifiedMembers = record.presentMemberIds.length - maleMembers - femaleMembers;
  const visitors = visitorSexCounts(record);
  return {
    maleMembers, femaleMembers, unclassifiedMembers, visitors,
    male: maleMembers + visitors.male,
    female: femaleMembers + visitors.female,
    unclassified: unclassifiedMembers + visitors.unclassified,
  };
}
