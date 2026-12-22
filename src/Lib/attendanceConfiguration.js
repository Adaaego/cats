import { useEffect, useState } from "react";
import { getDocFromServer, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/firebase";
import { createWorkspaceScope } from "./firestoreScope";
import { attendanceFormId, emptyAttendanceConfiguration, validateAttendanceFields } from "./attendanceFields";

export function readAttendanceConfiguration(snapshot) {
  if (!snapshot.exists()) return emptyAttendanceConfiguration();
  const data = snapshot.data();
  if (data.schemaVersion !== 1 || !Number.isInteger(data.revision) || data.revision < 1) {
    throw new Error("Invalid attendance configuration. Ask an administrator to review it.");
  }
  if (data.sexBreakdownEnabled !== undefined && typeof data.sexBreakdownEnabled !== "boolean") {
    throw new Error("Invalid adult sex breakdown setting.");
  }
  const sexBreakdownEnabled = data.sexBreakdownEnabled === true;
  return { ...data, sexBreakdownEnabled, fields: validateAttendanceFields(data.fields, sexBreakdownEnabled) };
}

const configRef = (workspace, type) => createWorkspaceScope(workspace).doc("configurations", attendanceFormId(type));

export async function loadAttendanceConfiguration(workspace, type) {
  return readAttendanceConfiguration(await getDocFromServer(configRef(workspace, type)));
}

export async function saveAttendanceConfiguration(workspace, type, revision, fields, sexBreakdownEnabled = false) {
  if (!workspace.can("accounts.manage")) throw new Error("Configuration management permission is required.");
  const checked = validateAttendanceFields(fields, sexBreakdownEnabled);
  const ref = configRef(workspace, type);
  // Compare revision inside the transaction to avoid overwriting another administrator.
  return runTransaction(db, async tx => {
    const current = readAttendanceConfiguration(await tx.get(ref));
    if (current.revision !== revision) throw new Error("Configuration changed. Reload it before saving.");
    const next = { schemaVersion: 1, revision: revision + 1, fields: checked, sexBreakdownEnabled: sexBreakdownEnabled === true };
    tx.set(ref, { ...next, updatedAt: serverTimestamp() });
    return next;
  });
}

/**
 * Load the saved settings for the selected service, whether attendance is
 * being entered manually or through the attendance register. Never reuse a
 * different service's revision after the date/number changes.
 */
export function useAttendanceConfiguration(workspace, type, serviceKey = "") {
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([workspace.organizationId, attendanceFormId(type), serviceKey, attempt]);
  const [state, setState] = useState({ key: "", config: null, error: "" });
  useEffect(() => {
    if (!workspace.organizationId) return;
    let active = true;
    // Keep a consistent revision while the form is being filled. The callable
    // rejects stale manual submissions rather than remapping entered values.
    loadAttendanceConfiguration(workspace, type).then(config => {
      if (active) setState({ key, config, error: "" });
    }).catch(error => { if (active) setState({ key, config: null, error: error.message }); });
    return () => { active = false; };
  }, [key]);
  const current = state.key === key ? state : { config: null, error: "" };
  return { ...current, retry: () => setAttempt(n => n + 1) };
}
