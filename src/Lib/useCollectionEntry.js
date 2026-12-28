import { useEffect, useState } from "react";
import { getDocFromServer } from "firebase/firestore";
import { createWorkspaceScope } from "./firestoreScope";
import { defaultFields, validateCollectionAccounts } from "./collectionFormService";

/** Load a fixed revision for the entry session. The server rejects stale drafts;
 * replacing fields live could otherwise discard amounts already entered. */
export function useCollectionEntry(workspace, formId) {
  const [config, setConfig] = useState(null);
  const [values, setValues] = useState({});
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setConfig(null); setValues({}); setError("");
    getDocFromServer(createWorkspaceScope(workspace).doc("configurations", formId)).then(async snap => {
      // Legacy forms still work when every referenced account exists. A new
      // parish must configure its collection form instead of posting to invented accounts.
      const next = snap.exists() ? snap.data() : {revision: 0, fields: defaultFields(formId)};
      await validateCollectionAccounts(workspace, next.fields);
      if (active) setConfig(next);
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [workspace.organizationId, formId]);
  const fields = config?.fields.filter(f => f.isActive) ?? [];
  const total = fields.reduce((sum, f) => sum + Math.round((Number(values[f.id]) || 0) * 100), 0) / 100;
  return {fields, values, total, error, ready: Boolean(config),
    change: (id, value) => setValues(prev => ({...prev, [id]: value})),
    reset: () => setValues({}),
    payload: () => {
      if (!config) throw new Error("Wait for collection fields to load.");
      const collections = fields.map(f => {
        const raw = values[f.id] || "0";
        if (!/^\d+(\.\d{0,2})?$/.test(raw) || Number(raw) > 100000000) throw new Error(`Enter a valid amount for ${f.name}.`);
        return {fieldId: f.id, amount: Number(raw)};
      });
      return {configurationRevision: config.revision, collections};
    }};
}
