/** Parish-scoped reads and an audited callable write for opening report totals. */
import { useEffect, useState } from "react";
import { onSnapshot } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase/firebase";
import { createWorkspaceScope } from "./firestoreScope";
import { EMPTY_TO_DATE, validToDateSettings } from "./toDateBalances";

const settingsRef = scope => scope.doc("configurations", "toDateBalances");
const accountRef = scope => scope.collection("account_items");
const readSettings = snap => {
  if (!snap.exists()) return EMPTY_TO_DATE;
  const settings = snap.data();
  if (!validToDateSettings(settings)) throw new Error("Historical balance configuration is invalid.");
  return settings;
};
const readAccounts = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));

/**
 * Confirm the snapshot with the server. Only a confirmed absent settings
 * document means the feature is off; permission errors are not defaults.
 */
function useConfirmedSnapshot(workspace, enabled, ref, read) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({});
  const key = workspace.organizationId + ":" + attempt;
  useEffect(() => {
    if (!enabled || !workspace.authorized) {
      setState({});
      return;
    }
    let live = true;
    const fail = error => {
      if (live) setState({ key, error: error.message || "Unable to load historical balance information." });
    };
    const timer = setTimeout(() => fail(new Error("Unable to confirm information. Check your connection and retry.")), 12000);
    let stop;
    try {
      stop = onSnapshot(ref(createWorkspaceScope(workspace)), { includeMetadataChanges: true }, snap => {
        if (!live || snap.metadata.hasPendingWrites) return;
        if (snap.metadata.fromCache) {
          setState(old => old.key === key && old.data ? { key, error: "Information could not be confirmed while offline." } : old);
          return;
        }
        clearTimeout(timer);
        try { setState({ key, data: read(snap) }); }
        catch (error) { fail(error); }
      }, error => { clearTimeout(timer); fail(error); });
    } catch (error) { clearTimeout(timer); fail(error); }
    return () => { live = false; clearTimeout(timer); stop?.(); };
  }, [key, enabled, workspace.authorized, ref, read]);
  return { ...(enabled && state.key === key ? state : {}), retry: () => setAttempt(n => n + 1) };
}

export function useToDateBalances(workspace, enabled = true) {
  const state = useConfirmedSnapshot(workspace, enabled, settingsRef, readSettings);
  return { ...state, settings: state.data };
}

// Read all account items only when a cumulative comparative report needs them.
export function useToDateAccountItems(workspace, enabled) {
  return useConfirmedSnapshot(workspace, enabled, accountRef, readAccounts);
}

export async function saveToDateBalances(workspace, draft) {
  if (!workspace.can("accounts.manage") || !workspace.can("finance.edit")) {
    throw new Error("Only parish administrators with edit access can save historical balances.");
  }
  const result = await httpsCallable(functions, "saveToDateBalances")({
    ...draft, organizationId: workspace.organizationId,
  });
  return result.data;
}
