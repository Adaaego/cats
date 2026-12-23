import { useEffect, useState } from "react";
import { onSnapshot, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/firebase";
import { createWorkspaceScope } from "./firestoreScope";
import { DEFAULT_REPORTING_PERIODS, validReportingPeriods } from "./reportingPeriods";

const refFor = workspace => createWorkspaceScope(workspace).doc("configurations", "reportingPeriods");
const readSettings = snap => {
  if (!snap.exists()) return DEFAULT_REPORTING_PERIODS;
  const data = snap.data();
  if (!validReportingPeriods(data) || data.revision < 1) throw new Error("Reporting period configuration is invalid.");
  return data;
};

/** Wait for a confirmed server read; a missing document means defaults,
 * but a denied or disconnected read must not silently change report ranges. */
export function useReportingPeriods(workspace) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({});
  const key = workspace.organizationId + ":" + attempt;
  useEffect(() => {
    if (!workspace.authorized) return;
    let active = true;
    const timer = setTimeout(() => {
      if (active) setState(old => old.key === key && old.settings ? old :
        {key,error:"Unable to confirm reporting settings. Check your connection and retry."});
    },12000);
    const stop = onSnapshot(refFor(workspace), {includeMetadataChanges:true}, snap => {
      if (!active || snap.metadata.hasPendingWrites) return;
      if (snap.metadata.fromCache) {
        // Keep exports unavailable if the confirmed calendar becomes stale.
        setState(old => old.key === key && old.settings ?
          {key,error:"Reporting settings could not be confirmed while offline."} : old);
        return;
      }
      clearTimeout(timer);
      try { setState({key,settings:readSettings(snap)}); }
      catch (error) { setState({key,error:error.message}); }
    }, error => {
      clearTimeout(timer);
      if (active) setState({key,error:error.message || "Unable to load reporting settings."});
    });
    return () => {active = false; clearTimeout(timer); stop();};
  }, [key, workspace.authorized]);
  return {...(state.key === key ? state : {}), retry: () => setAttempt(i => i+1)};
}

// Revision comparison prevents two administrators from silently overwriting
// one another's settings. Firestore independently enforces parish permissions.
export async function saveReportingPeriods(workspace, draft, expectedRevision) {
  if (!workspace.can("accounts.manage")) throw new Error("Only administrators with edit access can change reporting periods.");
  const ref = refFor(workspace);
  return runTransaction(db, async tx => {
    const current = readSettings(await tx.get(ref));
    if (current.revision !== expectedRevision) throw new Error("Reporting settings changed. Review the latest settings and try again.");
    const data = {schemaVersion:1,revision:current.revision+1,
      weekStartsOn:draft.weekStartsOn,monthStartsOn:draft.monthStartsOn};
    if (!validReportingPeriods(data)) throw new Error("Choose valid reporting dates.");
    tx.set(ref,{...data,updatedAt:serverTimestamp()});
  });
}
