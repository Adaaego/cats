/**
 * Local spreadsheet parsing and parish-scoped member imports.
 * No uploaded workbook is stored in Firebase or sent to a conversion service.
 */
import { getDocsFromServer, runTransaction, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../firebase/firebase";
import { createWorkspaceScope } from "./firestoreScope";
import { validateBirthday } from "./birthday";

const MAX_ROWS = 3000;
const MAX_BYTES = 5 * 1024 * 1024;
const text = value => value == null ? "" : String(value).trim();
const nameKey = value => text(value).normalize("NFKC").replace(/\s+/g, " ").toLowerCase();
const headerKey = value => nameKey(value).replace(/[^a-z0-9]/g, "");
const aliases = {
  fullName: ["name", "names", "fullname", "fullnames", "membername", "memberofchurch",
    "nameofmember", "membersname", "membernames", "nameofthemember"],
  firstName: ["firstname", "firstnames", "givenname", "givennames"],
  lastName: ["lastname", "lastnames", "surname", "surnames", "familyname"],
  sex: ["sex", "gender", "maleorfemale", "sexmf", "gendermf", "maleandfemale"],
  phoneNumber: ["phone", "phonenumber", "telephone", "telephonenumber", "contact",
    "contactnumber", "mobile", "mobilenumber", "mobilephone", "tel"],
  birthday: ["birthday", "birthdate", "dateofbirth", "dob"],
};

/** Find a recognizable header, allowing a few title rows above the table. */
export function findMemberColumns(rows) {
  if (!Array.isArray(rows)) return null;
  for (let header = 0; header < Math.min(25, rows.length); header++) {
    const keys = (rows[header] || []).map(headerKey);
    const columns = Object.fromEntries(Object.entries(aliases).map(([field, names]) =>
      [field, keys.findIndex(key => names.includes(key))]));
    if (columns.sex !== -1 && (columns.fullName !== -1 ||
      (columns.firstName !== -1 && columns.lastName !== -1))) {
      return { header, columns };
    }
  }
  return null;
}

/** Read quoted CSV cells, including embedded commas, escaped quotes and CRLF. */
export function parseMemberCSV(source, delimiter = ",") {
  const input = source.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], cell = "", quoted = false, closedQuote = false;
  const endCell = () => { row.push(cell); cell = ""; closedQuote = false; };
  const endRow = () => { endCell(); rows.push(row); row = []; };
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') { cell += '"'; i++; }
        else { quoted = false; closedQuote = true; }
      } else cell += char;
    } else if (char === delimiter) endCell();
    else if (char === "\r" || char === "\n") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      endRow();
    } else if (char === '"' && cell === "" && !closedQuote) quoted = true;
    else if (closedQuote && /[ \t]/.test(char)) continue;
    else if (closedQuote || char === '"') throw new Error("The CSV has an invalid quoted cell.");
    else cell += char;
  }
  if (quoted) throw new Error("The CSV contains an unclosed quoted cell.");
  if (row.length || cell || closedQuote) endRow();
  return rows;
}

/** Read Excel only when requested, so the normal member page stays lightweight. */
export async function readMemberFile(file) {
  if (!file || file.size === 0) throw new Error("Choose a spreadsheet with member records.");
  if (file.size > MAX_BYTES) throw new Error("Choose a file smaller than 5 MB.");
  const extension = file.name.split(".").pop().toLowerCase();
  let sheets;
  if (extension === "xlsx") {
    const { default: readExcelFile } = await import("read-excel-file/browser");
    sheets = await readExcelFile(file);
  } else if (extension === "csv") {
    const source = await file.text();
    let rows = null;
    // Excel's CSV delimiter can vary by the computer's locale.
    for (const delimiter of [",", ";", "\t"]) {
      try {
        const parsed = parseMemberCSV(source, delimiter);
        if (findMemberColumns(parsed)) { rows = parsed; break; }
      } catch { /* Try the next supported delimiter. */ }
    }
    if (!rows) throw new Error("Use a CSV with Name and Sex (or Gender) column headings.");
    sheets = [{ sheet: "Members", data: rows }];
  } else {
    throw new Error("Select an Excel (.xlsx) or CSV (.csv) file. Save Word lists as a spreadsheet first.");
  }
  const recognized = sheets.filter(sheet => findMemberColumns(sheet.data));
  if (!recognized.length) throw new Error("No member table was found. Include Name and Sex (or Gender) headings.");
  return recognized;
}

function normalizeSex(value) {
  const sex = text(value).toLowerCase();
  if (["male", "m"].includes(sex)) return "male";
  if (["female", "f"].includes(sex)) return "female";
  return "";
}

function optionalBirthday(value) {
  if (value == null || text(value) === "") return "";
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) throw new Error("Invalid birthdate.");
    const date = value.toISOString().slice(0, 10).split("-");
    return validateBirthday(date.reverse().join("-"));
  }
  return validateBirthday(text(value));
}

/** Produce a preview without guessing missing sex or merging identical names. */
export function planMemberImport(rows, existingMembers) {
  const found = findMemberColumns(rows);
  if (!found) throw new Error("The sheet needs Name and Sex (or Gender) columns.");
  const { header, columns } = found;
  const existingNames = new Set(existingMembers.map(member => nameKey(member.fullName)));
  const candidates = [];
  const counts = new Map();
  for (let i = header + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    if (!row.some(value => text(value))) continue;
    if (candidates.length >= MAX_ROWS) throw new Error("Import up to 3,000 members per file.");
    const nameCell = columns.fullName !== -1 ? row[columns.fullName] :
      [row[columns.firstName], row[columns.lastName]].filter(value => text(value)).join(" ");
    const fullName = text(nameCell).replace(/\s+/g, " ");
    const sex = normalizeSex(row[columns.sex]);
    const phoneNumber = text(row[columns.phoneNumber]);
    const key = nameKey(fullName);
    let birthday = "", issue = "";
    if (!fullName || typeof nameCell !== "string" || !/\p{L}/u.test(fullName) || fullName.length > 200) {
      issue = "Enter a valid full name";
    } else if (!sex) issue = "Sex must be Male, Female, M or F";
    else if (phoneNumber.length > 60) issue = "Check the phone number";
    else {
      try { birthday = optionalBirthday(row[columns.birthday]); }
      catch { issue = "Use an Excel date or DD-MM[-YYYY] for birthdate"; }
    }
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
    candidates.push({ row: i + 1, key, fullName, sex, phoneNumber, birthday, issue });
  }
  // Names are only duplicate indicators, not proof of identity. Never
  // overwrite a member, and flag both rows when a name appears twice.
  return candidates.map(member => ({
    ...member,
    issue: member.issue || (existingNames.has(member.key) ? "Name already in directory" :
      counts.get(member.key) > 1 ? "Repeated name in file — check manually" : ""),
  }));
}

/** Both create and edit permissions restrict bulk import to parish contributors. */
export function canImportMembers(workspace) {
  return Boolean(workspace?.authorized && workspace.workspaceType === "operational" &&
    workspace.can?.("members.create") && workspace.can?.("members.edit"));
}

export async function getImportDirectory(workspace) {
  if (!canImportMembers(workspace)) throw new Error("Member import permission is required.");
  const snapshot = await getDocsFromServer(createWorkspaceScope(workspace).collection("members"));
  return snapshot.docs.map(record => ({ id: record.id, ...record.data() }));
}

/** Stable IDs prevent a retry or simultaneous import of a name overwriting a record. */
async function importId(key) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return "import_" + Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
}

/**
 * Recheck names against the server, then create only new documents. Independent
 * small groups of transactions allow progress without a huge Firestore batch.
 * If a group fails, retain confirmed successes and leave remaining rows for retry.
 */
export async function importMembers(workspace, candidates, { signal, onProgress } = {}) {
  if (!canImportMembers(workspace)) throw new Error("Member import permission is required.");
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Sign in before importing members.");
  const scope = createWorkspaceScope(workspace);
  const directory = await getImportDirectory(workspace);
  const names = new Set(directory.map(member => nameKey(member.fullName)));
  const pending = candidates.filter(member => !member.issue);
  const result = { imported: 0, skipped: 0, failed: 0, remaining: pending.length };
  const current = () => !signal?.aborted && auth.currentUser?.uid === uid;
  const save = async member => {
    if (!current()) return "remaining";
    if (names.has(member.key)) return "skipped";
    const id = await importId(member.key);
    const ref = scope.doc("members", id);
    return runTransaction(db, async transaction => {
      if (!current()) throw new Error("Import stopped.");
      const existing = await transaction.get(ref);
      if (existing.exists()) return "skipped";
      transaction.set(ref, {
        fullName: member.fullName,
        sex: member.sex,
        phoneNumber: member.phoneNumber,
        birthday: member.birthday,
        status: "active",
        createdAt: serverTimestamp(),
      });
      return "imported";
    });
  };

  for (let offset = 0; offset < pending.length; offset += 6) {
    if (!current()) break;
    const settled = await Promise.allSettled(pending.slice(offset, offset + 6).map(save));
    let stop = false;
    for (const item of settled) {
      if (item.status === "rejected") { result.failed++; result.remaining--; stop = true; }
      else if (item.value !== "remaining") { result[item.value]++; result.remaining--; }
    }
    onProgress?.({ ...result });
    if (stop) break;
  }
  return result;
}
