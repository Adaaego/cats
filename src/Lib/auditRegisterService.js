/**
 * Central register reader. All reads use the authenticated parish scope and
 * existing admin-only Firestore grants. Server-only snapshots avoid showing
 * stale cached records after a workspace/permission change. Nothing writes.
 */
import { collection, getDocFromServer, getDocsFromServer, limit, orderBy,
  query, Timestamp, where } from "firebase/firestore";
import { createWorkspaceScope } from "./firestoreScope";
import { rangeBounds, buildAuditRegister, isAssessmentEvent } from "./auditRegister";

// Query actual server action times, not backdated accounting entry dates.
// Each range query uses one indexed field; no composite indexes are needed.
const TIMESTAMP_FIELDS = {
  audit_logs: ["editedAt", "timestamp", "createdAt"],
  members: ["createdAt"],
};
const MAX_QUERY = 500;
const MAX_ASSESSMENTS = 100;

// Match the existing operational admin permission combination. Firebase's
// actual rules independently check active membership, parish and admin role.
export function canReadAuditRegister(workspace) {
  return Boolean(workspace?.authorized && workspace.workspaceType === "operational" &&
    workspace.can?.("finance.read") && workspace.can?.("members.read") &&
    workspace.can?.("attendance.read") && workspace.can?.("statistics.read"));
}

/** Run bounded groups of reads, not one unbounded request for the whole parish.
 * A cancelled/superseded view stops starting additional reads. */
async function inGroups(tasks, isCurrent, size = 6) {
  const result = [];
  for (let i = 0; i < tasks.length; i += size) {
    if (!isCurrent()) throw new Error("Register request cancelled.");
    result.push(...await Promise.all(tasks.slice(i, i + size).map(task => task())));
  }
  return result;
}

// Pending local edits must never appear as confirmed audit evidence.
function requireConfirmed(snapshot) {
  if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
    throw new Error("Some records are not yet confirmed by the server. Wait for them to save, then refresh.");
  }
}

export async function loadAuditRegister(workspace, range, isCurrent = () => true) {
  if (!canReadAuditRegister(workspace)) throw new Error("Parish administrator access is required.");
  const scope = createWorkspaceScope(workspace);
  const bounds = rangeBounds(range.from, range.to);
  const start = Timestamp.fromMillis(bounds.start), end = Timestamp.fromMillis(bounds.end);
  const data = {};
  const truncated = new Set();
  const registerDoc = (name, row) => {
    if (!data[name]) data[name] = new Map();
    data[name].set(row.id, row);
  };

  // Read one extra document to detect a truncated response. Never export a
  // silently incomplete history; the UI requests a shorter date range.
  async function readRange(name, ref, field, assessmentId) {
    const shot = await getDocsFromServer(query(ref, where(field, ">=", start),
      where(field, "<", end), orderBy(field, "desc"), limit(MAX_QUERY + 1)));
    requireConfirmed(shot);
    if (shot.size > MAX_QUERY) truncated.add(name);
    for (const d of shot.docs.slice(0, MAX_QUERY)) {
      const row = { ...d.data(), id: d.id };
      if (assessmentId) {
        // Revision document ids repeat across different assessments.
        if (!data[name]) data[name] = new Map();
        data[name].set(assessmentId + ":" + d.id, { ...row, assessmentId });
      } else registerDoc(name, row);
    }
  }

  const reads = Object.entries(TIMESTAMP_FIELDS).flatMap(([name, fields]) =>
    fields.map(field => () => readRange(name, scope.collection(name), field)));
  await inGroups(reads, isCurrent);
  if (!isCurrent()) throw new Error("Register request cancelled.");

  // Read only referenced records for context, even if their original
  // creation predates the chosen action dates. Deduplicate the gets.
  const context = new Map();
  const addContext = (name, id) => {
    if (typeof id !== "string" || !id || id.trim() !== id ||
        id.includes("/") || id === "." || id === "..") return;
    context.set(name + ":" + id, { name, id });
  };
  for (const log of data.audit_logs?.values() || []) {
    if (log.action === "outstanding-fund-correction") {
      addContext(log.direction === "pay" ? "outstanding_obligations" : "outstanding_receivables", log.caseId);
      if (isAssessmentEvent(log)) addContext("assessment_charges", log.caseId);
    } else if (log.action === "wallet-transfer-correction") {
      addContext("wallet_transfers", log.transferId);
    }
  }
  await inGroups([...context.values()].map(({ name, id }) => async () => {
    const shot = await getDocFromServer(scope.doc(name, id));
    requireConfirmed(shot);
    if (shot.exists()) registerDoc(name, { ...shot.data(), id: shot.id });
  }), isCurrent);
  if (!isCurrent()) throw new Error("Register request cancelled.");

  // The assessment callable already saves immutable revisions with the actor,
  // reason, date and settings. Reuse those instead of duplicating the history.
  const heads = await getDocsFromServer(query(scope.collection("assessment_configurations"),
    limit(MAX_ASSESSMENTS + 1)));
  requireConfirmed(heads);
  if (heads.size > MAX_ASSESSMENTS) {
    throw new Error("This parish has too many assessment configurations for a complete register. Contact support.");
  }
  await inGroups(heads.docs.map(d => () =>
    readRange("assessment_revisions", collection(scope.doc("assessment_configurations", d.id), "revisions"),
      "changedAt", d.id)), isCurrent);
  const records = Object.fromEntries(Object.entries(data).map(([key, map]) => [key, [...map.values()]]));
  return { rows: buildAuditRegister(records, bounds), truncated: [...truncated] };
}
