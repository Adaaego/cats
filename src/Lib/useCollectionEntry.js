import { useEffect, useMemo, useState } from "react";
import { getDocFromServer } from "firebase/firestore";
import { createWorkspaceScope } from "./firestoreScope";
import { defaultFields, validateCollectionAccounts, resolveMidweekCollections } from "./collectionFormService";

/** Load a fixed configuration revision. Scheduled entries use only the fields for
 * the selected service; both the browser and callable enforce that selection. */
export function useCollectionEntry(workspace, formId, selection = {}) {
  const [config, setConfig] = useState(null);
  const [draft, setDraft] = useState({ key: "", values: {} });
  const [loadError, setLoadError] = useState("");
  const [checked, setChecked] = useState(null);
  const { date, choice } = selection;
  useEffect(() => {
    let active = true;
    setConfig(null); setDraft({key: "", values: {}}); setLoadError(""); setChecked(null);
    getDocFromServer(createWorkspaceScope(workspace).doc("configurations", formId)).then(snap => {
      if (active) setConfig(snap.exists() ? snap.data() : {revision: 0, fields: defaultFields(formId)});
    }).catch(err => { if (active) setLoadError(err.message); });
    return () => { active = false; };
  }, [workspace.organizationId, formId]);

  const resolved = useMemo(() => {
    if (!config) return {fields: []};
    try {
      if (formId === "midweekOfferingForm" && config.serviceForms) throw new Error("The previous template configuration must be preserved before this parish can use the simpler dated fields.");
      const schedule = formId === "midweekOfferingForm" ? resolveMidweekCollections(config.fields, date, choice) : null;
      return {schedule, fields: schedule ? schedule.selected?.fields || [] : config.fields.filter(f => f.isActive)};
    } catch (error) { return {fields: [], error: error.message}; }
  }, [config, formId, date, choice]);
  const { fields, schedule } = resolved;
  // The account check is tied to a specific set of fields, not each selected
  // date. Unrelated services cannot block this entry because of archived accounts.
  const validationKey = config && fields.length
    ? JSON.stringify([workspace.organizationId, formId, config.revision, fields.map(f => [f.id, f.accountItemId])])
    : "";
  useEffect(() => {
    let active = true;
    if (!validationKey) return undefined;
    validateCollectionAccounts(workspace, fields).then(() => {
      if (active) setChecked({ key: validationKey, error: "" });
    }).catch(error => { if (active) setChecked({ key: validationKey, error: error.message }); });
    return () => { active = false; };
  }, [validationKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const draftKey = JSON.stringify([validationKey, formId === "midweekOfferingForm" ? [date, choice, schedule?.selected?.mode] : null]);
  const values = draft.key === draftKey ? draft.values : {};
  const total = fields.reduce((sum, f) => sum + Math.round((Number(values[f.id]) || 0) * 100), 0) / 100;
  const error = loadError || resolved.error || (checked?.key === validationKey ? checked.error : "");
  const ready = Boolean(validationKey && checked?.key === validationKey && !error);
  return { fields, values, total, error, ready, loaded: Boolean(config), schedule,
    change: (id, value) => setDraft(prev => ({key: draftKey, values: {...(prev.key === draftKey ? prev.values : {}), [id]: value}})),
    reset: () => setDraft({key: "", values: {}}),
    payload: () => {
      if (!ready) throw new Error(error || "Choose a service and wait for its collection fields to load.");
      const collections = fields.map(f => {
        const raw = values[f.id] || "0";
        if (!/^\d+(\.\d{0,2})?$/.test(raw) || Number(raw) > 100000000) throw new Error(`Enter a valid amount for ${f.name}.`);
        return {fieldId: f.id, amount: Number(raw)};
      });
      return {configurationRevision: config.revision, collections,
        ...(schedule?.selected ? {collectionScheduleMode: schedule.selected.mode} : {})};
    }};
}
