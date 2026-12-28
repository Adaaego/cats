import { useEffect, useState } from "react";
import { onSnapshot } from "firebase/firestore";
import { createWorkspaceScope } from "./firestoreScope";
import { disposeSubscriptions } from "./disposeSubscriptions";

// Only subscribe to collections needed by the visible tab. All authorization
// remains with existing parish-scoped Firestore rules; analytics never writes.
const sources = {
  finance: ["service-records", "incomes", "expenses", "assessment_charges",
    "outstanding_obligations", "obligation_payments", "unified_ledger",
    "outstanding_receivables", "receivable_receipts", "budget-items", "wallets"],
  congregation: ["attendanceRecords", "service-records", "members"],
  giving: ["attendanceRecords", "service-records"],
};

// Both summaries use the same parish-scoped server-confirmed records.
sources.overview = [...new Set([...sources.finance, ...sources.congregation])];

export function canReadAnalytics(workspace) {
  return Boolean(workspace?.authorized && workspace.workspaceType === "operational" &&
    workspace.can("finance.read") && workspace.can("statistics.read") &&
    workspace.can("members.read") && workspace.can("attendance.read"));
}

export function useParishAnalytics(workspace, tab) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({});
  const allowed = canReadAnalytics(workspace);
  const key = JSON.stringify([workspace.organizationId, workspace.tenantId, tab, attempt, allowed]);
  useEffect(() => {
    if (!allowed || !sources[tab]) return;
    let active = true;
    const data = {}, unavailable = new Set(sources[tab]), failures = new Map();
    const publish = () => {
      if (!active) return;
      const error = [...failures.values()][0];
      setState({ key, data: unavailable.size || error ? null : { ...data }, error });
    };
    // Never present cached data as verified (or a failed read as zero).
    const timer = setTimeout(() => {
      if (unavailable.size) {
        failures.set("timeout", "Unable to confirm all analytics records. Check your connection and retry.");
        publish();
      }
    }, 15000);
    const stops = [];
    try {
      const scope = createWorkspaceScope(workspace);
      for (const name of sources[tab]) {
        stops.push(onSnapshot(scope.collection(name), { includeMetadataChanges: true }, snap => {
          if (!active) return;
          if (snap.metadata?.fromCache || snap.metadata?.hasPendingWrites) {
            if (Object.hasOwn(data,name)) {
              unavailable.add(name);
              failures.set(name, "Waiting for confirmed server records. Check your connection if this persists.");
              publish();
            }
            return;
          }
          data[name] = snap.docs.map(d => ({ ...d.data(), id: d.id }));
          unavailable.delete(name);
          failures.delete(name);
          if (!unavailable.size) { clearTimeout(timer); failures.delete("timeout"); }
          publish();
        }, error => {
          console.error("Analytics source unavailable:", name, error);
          unavailable.add(name);
          failures.set(name, "Unable to load " + name.replace(/[_-]/g," ") + ". Check access and retry.");
          publish();
        }));
      }
    } catch (error) {
      console.error("Analytics subscription failed:", error);
      failures.set("scope", "Unable to open parish analytics.");
      publish();
    }
    return () => { active = false; clearTimeout(timer); disposeSubscriptions(...stops); };
  }, [key, allowed, tab]);
  return { ...(state.key === key ? state : {}), retry: () => setAttempt(n => n + 1) };
}
