import { useEffect, useState } from "react";
import { getDocFromServer } from "firebase/firestore";
import { functions } from "../firebase/firebase";
import { httpsCallable } from "firebase/functions";
import { validatePlan, planFields, sameFields, usesSex } from "./attendanceStructure";
import { createWorkspaceScope } from "./firestoreScope";
import { attendanceFormId, emptyAttendanceConfiguration, validateAttendanceFields } from "./attendanceFields";

export function readAttendanceConfiguration(snapshot) {
  if (!snapshot.exists()) return emptyAttendanceConfiguration();
  const data = snapshot.data();
  if (![1, 2].includes(data.schemaVersion) || !Number.isInteger(data.revision) || data.revision < 1) {
    throw new Error("Invalid attendance configuration. Ask an administrator to review it.");
  }
  if (data.sexBreakdownEnabled !== undefined && typeof data.sexBreakdownEnabled !== "boolean") {
    throw new Error("Invalid adult sex breakdown setting.");
  }
  if (data.schemaVersion === 2) {
    const plan = validatePlan(data.attendancePlan);
    if (!sameFields(data.fields, planFields(plan)) || data.sexBreakdownEnabled !== usesSex(plan.mode)) {
      throw new Error("Invalid attendance configuration. Ask an administrator to review it.");
    }
    return { ...data, attendancePlan: plan };
  }
  const sexBreakdownEnabled = data.sexBreakdownEnabled === true;
  return { ...data, sexBreakdownEnabled, fields: validateAttendanceFields(data.fields, sexBreakdownEnabled) };
}

const configRef = (workspace, type) => createWorkspaceScope(workspace).doc("configurations", attendanceFormId(type));

export async function loadAttendanceConfiguration(workspace, type) {
  return readAttendanceConfiguration(await getDocFromServer(configRef(workspace, type)));
}

export async function saveAttendanceConfiguration(workspace, type, revision, plan) {
  if (!workspace.can("accounts.manage")) throw new Error("Configuration management permission is required.");
  const result = await httpsCallable(functions, "manageAttendanceStructure")({
    action: "configure", organizationId: workspace.organizationId, type, revision, plan: validatePlan(plan),
  });
  return result.data;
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
