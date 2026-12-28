import {useEffect, useMemo, useRef, useState} from "react";
import {Plus, Pencil, Search, History, ChevronDown, Calculator, CheckCircle2, RefreshCw} from "lucide-react";
import {useOrganization} from "../firebase/organizationContext";
import {
  ASSESSMENT_BASES, ASSESSMENT_FREQUENCIES, assessmentAccountOptions,
  assessmentRateBps, assessmentRateLabel, assessmentDateLabel, nextDate,
  todayAssessmentDate, assessmentBasisLabel, assessmentCalendarLabel, effectiveAssessmentRevisionIds,
  assessmentFrequencyLabel, assessmentScheduleLabel, matchesAssessmentBasis,
} from "../Lib/assessmentConfiguration";
import {
  subscribeToAssessments, createAssessmentId, saveAssessmentConfiguration,
  loadAssessmentHistory, synchronizeAssessments,
} from "../Lib/assessmentService";
import {useReportingPeriods} from "../Lib/reportingPeriodsService";

const field = "w-full min-h-11 px-3 py-2 rounded-xl border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60";
const primary = "inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50";
const secondary = "inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-border bg-card text-sm font-medium hover:bg-muted disabled:opacity-50";
const money = amount => "GH₵ " + amount.toLocaleString("en-GH", {minimumFractionDigits:2, maximumFractionDigits:2});
const errorText = error => error?.message || "Something went wrong. Please try again.";

function Field({label, children}) {
  return <label className="block min-w-0"><span className="block mb-1.5 text-sm font-medium">{label}</span>{children}</label>;
}

function createDraft(workspace, record) {
  const today = todayAssessmentDate();
  const pending = !!record && record.effectiveFrom > today;
  return {
    id:record?.id || createAssessmentId(workspace),
    revision:record?.revision || 0,
    name:record?.name || "",
    rate:record ? String(record.rateBps / 100) : "",
    basis:record?.basis || "items",
    selectedIds:record?.selectedIds || [],
    frequency:record?.frequency || "weekly",
    expenseAccountItemId:record?.expenseAccountItemId || "",
    status:record?.status || "active",
    timing:"current_period",
    effectiveFrom:pending ? record.effectiveFrom : nextDate(today),
    pending,
    previousAccounts:record?.selectedAccounts || [],
    reason:"",
  };
}

// Bulk selection operates on the visible search results; hidden selections
// stay intact. Switching between include/exclude modes clears the selection
// so an inclusion list can never accidentally become an exclusion list.
function IncomeSelector({draft, options, onChange}) {
  const [query, setQuery] = useState("");
  const selected = new Set(draft.selectedIds);
  const categoryMode = draft.basis === "categories";
  const candidates = categoryMode ? options.incomeCategories : options.incomeItems;
  const matching = text => text.toLowerCase().includes(query.trim().toLowerCase());
  const groups = categoryMode
    ? [{name:"Income categories", id:"categories", rows:candidates.filter(c => matching(c.name))}]
    : options.incomeCategories.map(category => ({
      id:category.id,
      name:category.name,
      rows:options.incomeItems.filter(item => item.categoryId === category.id && matching([category.name,item.name,item.code || ""].join(" "))),
    })).filter(group => group.rows.length);
  const visibleIds = groups.flatMap(group => group.rows.map(row => row.id));
  const setIds = ids => onChange({selectedIds:[...ids]});
  const toggle = (ids, checked) => {
    const next = new Set(selected);
    ids.forEach(id => checked ? next.add(id) : next.delete(id));
    setIds(next);
  };
  const missing = draft.selectedIds.filter(id => !candidates.some(row => row.id === id));
  const eligible = options.incomeItems.filter(item => matchesAssessmentBasis(item,draft.basis,draft.selectedIds)).length;
  if (draft.basis === "all_income") return <div className="rounded-xl border border-border bg-muted/30 p-3 text-sm"><strong>{eligible} active income items</strong> are included, including items added later.</div>;
  return <div className="rounded-xl border border-border overflow-hidden">
    <div className="p-3 space-y-3 bg-muted/20 border-b border-border">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">{draft.basis === "all_except" ? "Select items to exclude" : "Select " + (categoryMode ? "categories" : "items") + " to assess"}</p>
        <span className="text-xs text-primary font-semibold">{selected.size} {draft.basis === "all_except" ? "excluded" : "selected"} · {eligible} items included</span>
      </div>
      <div className="relative"><Search size={16} className="absolute left-3 top-3 text-muted-foreground pointer-events-none"/><input aria-label="Search income accounts" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search income accounts" className={field+" pl-9"}/></div>
      <div className="flex flex-wrap gap-4 text-sm"><button type="button" className="font-medium text-primary disabled:opacity-50" disabled={!visibleIds.length} onClick={() => toggle(visibleIds,true)}>Select all visible</button><button type="button" className="text-muted-foreground disabled:opacity-50" disabled={!selected.size} onClick={() => setIds([])}>Clear selection</button></div>
    </div>
    <div className="max-h-72 overflow-y-auto">
      {!visibleIds.length && <p className="p-4 text-sm text-muted-foreground">No matching active income accounts.</p>}
      {groups.filter(group => group.rows.length).map(group => {
        const ids = group.rows.map(row => row.id);
        const checked = ids.every(id => selected.has(id));
        return <div key={group.id} className="border-b border-border last:border-b-0">
          {!categoryMode && <div className="flex items-center justify-between gap-2 bg-muted/20 px-3 py-2 text-xs font-semibold"><span>{group.name}</span><button type="button" className="text-primary shrink-0" onClick={() => toggle(ids,!checked)}>{checked ? "Clear visible" : "Select visible"}</button></div>}
          {group.rows.map(row => <label key={row.id} className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-muted/30">
            <input type="checkbox" className="h-4 w-4 accent-primary shrink-0" checked={selected.has(row.id)} onChange={event => toggle([row.id],event.target.checked)}/>
            <span className="text-sm min-w-0 break-words">{row.name}</span>
          </label>)}
        </div>;
      })}
    </div>
    {missing.length > 0 && <div className="p-3 border-t border-border text-sm space-y-2"><p className="text-amber-800">Some saved accounts are archived or unavailable. Remove them before saving an active revision.</p>{missing.map(id => <div key={id} className="flex justify-between gap-2"><span>{draft.previousAccounts.find(row => row.id === id)?.name || id}</span><button type="button" className="text-primary" onClick={() => toggle([id],false)}>Remove</button></div>)}</div>}
  </div>;
}

function AssessmentEditor({workspace, draft, setDraft, options, calendar, onClose, onSaved}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef(null);
  const today = todayAssessmentDate();
  const rateBps = assessmentRateBps(draft.rate);
  const inactive = draft.status === "inactive";
  const onChange = patch => setDraft(current => ({...current,...patch}));
  const eligible = options.incomeItems.filter(item => matchesAssessmentBasis(item,draft.basis,draft.selectedIds)).length;
  const basisDescription = ASSESSMENT_BASES.find(option => option.id === draft.basis)?.description;

  async function save(event) {
    event.preventDefault();
    if (busy || !workspace.can("accounts.manage")) return;
    setError("");
    if (!inactive) {
      if (!draft.name.trim() || rateBps === null) return setError("Enter a name and a percentage from 0.01 to 100.");
      if (!eligible || (draft.basis !== "all_income" && !draft.selectedIds.length)) return setError("Select at least one applicable income item.");
      if (!options.expenseItems.some(item => item.id === draft.expenseAccountItemId)) return setError("Choose an active expense account.");
      const candidates = draft.basis === "categories" ? options.incomeCategories : options.incomeItems;
      if (draft.selectedIds.some(id => !candidates.some(item => item.id === id))) return setError("Remove unavailable income accounts before saving.");
    }
    if (draft.revision && !draft.reason.trim()) return setError("Enter a reason for this change.");
    const values = {
      name:draft.name.trim(), rateBps, basis:draft.basis,
      selectedIds:draft.basis === "all_income" ? [] : [...draft.selectedIds].sort(),
      frequency:draft.frequency, timing:draft.timing,
      expenseAccountItemId:draft.expenseAccountItemId,
      status:draft.status,effectiveFrom:draft.timing === "specific_date" ? draft.effectiveFrom : null,reason:draft.reason.trim(),
    };
    // Reuse the request identity on identical retries after network failure.
    const signature = JSON.stringify(values);
    if (attempt.current?.signature !== signature) attempt.current = {signature, id:createAssessmentId(workspace)};
    setBusy(true);
    try {
      const result = await saveAssessmentConfiguration(workspace,draft.id,draft.revision,values,attempt.current.id);
      onSaved((draft.revision ? "Assessment revised." : "Assessment created.") + " Effective " + assessmentDateLabel(result.effectiveFrom) + ".");
    } catch (err) {setError(errorText(err));}
    finally {setBusy(false);}
  }

  return <form onSubmit={save} className="rounded-2xl border border-border bg-card p-4 sm:p-6 space-y-5">
    <div><h3 className="text-base font-semibold">{draft.revision ? "Edit assessment" : "Create assessment"}</h3>{draft.revision > 0 && <p className="text-sm text-muted-foreground mt-1">Completed assessment periods and payments stay unchanged when editing the rule.</p>}</div>
    <fieldset disabled={busy} className="min-w-0 space-y-5">
      {draft.revision > 0 && <Field label="Assessment status"><select className={field} value={draft.status} onChange={event => onChange({status:event.target.value})}><option value="active">Active</option><option value="inactive">Pause assessment</option></select></Field>}
      {inactive ? <div className="rounded-xl bg-muted/40 p-4 text-sm">Pause <strong>{draft.name}</strong> from the chosen period or date. If paused for the current period, its unposted charge may be cancelled. Completed charges and payments remain.</div> : <>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Assessment name"><input className={field} required maxLength={100} value={draft.name} onChange={event => onChange({name:event.target.value})} placeholder="e.g. Diocesan assessment"/></Field>
          <Field label="Assessment rate (%)"><input className={field} required type="number" min="0.01" max="100" step="0.01" value={draft.rate} onChange={event => onChange({rate:event.target.value})} placeholder="35"/></Field>
          <Field label="Frequency"><select className={field} value={draft.frequency} onChange={event => onChange({frequency:event.target.value})}>{ASSESSMENT_FREQUENCIES.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</select></Field>
          <div className="rounded-xl border border-border bg-muted/20 px-3 py-2.5"><p className="text-xs text-muted-foreground">Reporting calendar</p><p className="text-sm font-semibold mt-1">{assessmentCalendarLabel(draft.frequency,calendar)}</p><p className="text-xs text-muted-foreground mt-1">Change in Reporting Periods. Closes at 9 PM Ghana time.</p></div>
        </div>
        <div className="space-y-2">
          <Field label="Calculate assessment on"><select className={field} value={draft.basis} onChange={event => onChange({basis:event.target.value,selectedIds:[]})}>{ASSESSMENT_BASES.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</select></Field>
          <p className="text-xs text-muted-foreground">{basisDescription}</p>
          <IncomeSelector key={draft.basis} draft={draft} options={options} onChange={onChange}/>
          <p className="text-xs text-muted-foreground">{draft.basis === "items" ? "Only these selected account items will be assessed." : "Items added later are included if they match this rule."} Collections linked to the same income account item follow the same rule.</p>
        </div>
        <Field label="Assessment expense account"><select className={field} required value={draft.expenseAccountItemId} onChange={event => onChange({expenseAccountItemId:event.target.value})}>
          <option value="">Select expense account</option>
          {options.categories.filter(category => category.type === "expense").map(category => <optgroup key={category.id} label={category.name}>{options.expenseItems.filter(item => item.categoryId === category.id).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>)}
        </select></Field>
      </>}
      <div className="space-y-2">
        <Field label="When should this take effect?"><select className={field} value={draft.timing} onChange={event => onChange({timing:event.target.value})}><option value="current_period">Current open period</option><option value="next_period">Next period</option><option value="specific_date">Choose a future date</option></select></Field>
        {draft.timing === "specific_date" && <Field label="Effective from"><input className={field} type="date" required min={nextDate(today)} value={draft.effectiveFrom} onChange={event => onChange({effectiveFrom:event.target.value})}/></Field>}
        <p className="text-xs text-muted-foreground">{draft.timing === "current_period" ? "Includes eligible income already recorded in the open period. Closed periods are protected." : draft.timing === "next_period" ? "The existing rule remains until the next assessment period begins." : "The rule starts on your chosen date."} Changing the frequency or calendar may create a short transition period.</p>
        {draft.pending && <p className="text-xs text-muted-foreground">Saving replaces unstarted scheduled changes. Changes already due in the open period are preserved unless revised for that period.</p>}
      </div>
      {draft.revision > 0 && <Field label="Reason for change"><textarea className={field} required maxLength={250} rows={2} value={draft.reason} onChange={event => onChange({reason:event.target.value})} placeholder="Why are you changing this assessment?"/></Field>}
      {!inactive && rateBps !== null && eligible > 0 && <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 flex flex-wrap items-center justify-between gap-3"><div className="flex gap-3 items-center"><Calculator size={20} className="text-primary shrink-0"/><div><p className="text-sm font-medium">Calculation example</p><p className="text-xs text-muted-foreground">{money(1000)} eligible income × {assessmentRateLabel(rateBps)}</p></div></div><strong className="text-lg text-primary tabular-nums">{money(rateBps / 10)}</strong></div>}
    </fieldset>
    {error && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-lg p-3">{error}</p>}
    <div className="flex flex-wrap items-center justify-end gap-2"><button className={secondary} disabled={busy} type="button" onClick={onClose}>Cancel</button><button className={primary} disabled={busy} type="submit">{busy ? "Saving…" : draft.revision ? "Save changes" : "Create assessment"}</button></div>
  </form>;
}

function AssessmentCard({record, canEdit, onEdit, workspace}) {
  const [history, setHistory] = useState(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error,setError] = useState("");
  const effectiveIds = effectiveAssessmentRevisionIds(history || []);
  const schedule = assessmentScheduleLabel(record);
  const active = schedule === "Active";
  async function toggleHistory() {
    if (open) {setOpen(false);return;}
    setOpen(true);setError("");setLoading(true);
    try {setHistory(await loadAssessmentHistory(workspace,record.id));}
    catch (err) {setError(errorText(err));} finally {setLoading(false);}
  }
  const selectedLabel = (record.selectedAccounts || []).map(item => item.name).join(", ");
  return <article className="bg-card rounded-2xl border border-border p-4 sm:p-5 space-y-4">
    <div className="flex flex-wrap justify-between gap-3 items-start">
      <div className="min-w-0"><h3 className="font-semibold break-words">{record.name}</h3><p className="text-xs text-muted-foreground mt-1">Effective {assessmentDateLabel(record.effectiveFrom)} · Revision {record.revision}</p></div>
      <span className={"text-xs px-2.5 py-1 rounded-full font-medium "+(active ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>{schedule}</span>
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-xl bg-muted/30 p-3">
      <div><p className="text-xs text-muted-foreground">Rate</p><p className="text-xl text-primary font-semibold tabular-nums">{assessmentRateLabel(record.rateBps)}</p></div>
      <div><p className="text-xs text-muted-foreground">Frequency</p><p className="font-medium">{assessmentFrequencyLabel(record.frequency)}</p><p className="text-xs text-muted-foreground">{assessmentCalendarLabel(record.frequency,record)}</p></div>
      <div><p className="text-xs text-muted-foreground">Expense account</p><p className="text-sm font-medium break-words">{record.expenseAccount?.name || "—"}</p></div>
    </div>
    <div><p className="text-xs text-muted-foreground">Income basis</p><p className="text-sm font-medium">{assessmentBasisLabel(record.basis)}</p>{selectedLabel && <p className="text-sm text-muted-foreground mt-1 break-words">{selectedLabel}</p>}</div>
    {record.effectiveFrom > todayAssessmentDate() && record.previousEffectiveRevision != null && <p className="text-xs text-muted-foreground">Revision {record.previousEffectiveRevision} continues to apply until this change takes effect.</p>}
    <div className="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-border"><button className={secondary} type="button" disabled={loading} aria-expanded={open} onClick={toggleHistory}><History size={15}/> {open ? "Hide history" : "View history"} <ChevronDown size={14}/></button>{canEdit && <button className={secondary} type="button" onClick={() => onEdit(record)}><Pencil size={15}/> Edit assessment</button>}</div>
    {open && <div className="space-y-3 border-t border-border pt-3">
      {loading ? <p className="text-sm text-muted-foreground">Loading history…</p> : error ? <p role="alert" className="text-sm text-red-700">{error}</p> : history?.map(row => <div key={row.revision} className="border-b border-border last:border-b-0 pb-3 last:pb-0 space-y-1">
        <div className="flex flex-wrap justify-between gap-2"><strong className="text-sm">Revision {row.revision} · {row.status === "active" ? assessmentRateLabel(row.rateBps) : "Paused"}</strong><span className="text-xs text-muted-foreground">{effectiveIds.has(row.revision) ? "Effective" : "Superseded · originally effective"} {assessmentDateLabel(row.effectiveFrom)}</span></div>
        <p className="text-sm">{row.name} · {assessmentFrequencyLabel(row.frequency)} · {assessmentBasisLabel(row.basis)}</p>
        {!!row.selectedAccounts?.length && <p className="text-xs text-muted-foreground break-words">{row.selectedAccounts.map(item => item.name).join(", ")}</p>}
        <p className="text-xs text-muted-foreground">Expense account: {row.expenseAccount?.name || "—"}</p>
        {row.reason && <p className="text-sm"><strong>Reason:</strong> {row.reason}</p>}
        <p className="text-xs text-muted-foreground">Recorded by {row.changedBy || "—"}{row.changedAt?.toDate && " · "+row.changedAt.toDate().toLocaleString("en-GB",{timeZone:"UTC"})}</p>
      </div>)}
    </div>}
  </article>;
}

export default function AssessmentConfigurationTab({accounts, accountsLoading, accountsError}) {
  const workspace = useOrganization();
  const [records,setRecords] = useState([]);
  const [loading,setLoading] = useState(true);
  const [cache,setCache] = useState(true);
  const [error,setError] = useState("");
  const [retry,setRetry] = useState(0);
  const [draft,setDraft] = useState(null);
  const [notice,setNotice] = useState("");
  const [syncBusy,setSyncBusy] = useState(false);
  const [syncError,setSyncError] = useState("");
  const [syncResult,setSyncResult] = useState(null);
  const syncIdentity = useRef(0);
  const reporting = useReportingPeriods(workspace);
  const options = useMemo(() => assessmentAccountOptions(accounts || {}),[accounts]);
  const canEdit = workspace.can("accounts.manage") && !loading && !cache && !error && !accountsLoading && !accountsError && !!reporting.settings && !reporting.error;
  useEffect(() => {
    // Never continue showing another parish's configuration during a switch.
    syncIdentity.current++;
    setRecords([]);setDraft(null);setLoading(true);setCache(true);setError("");setNotice("");
    setSyncResult(null);setSyncError("");setSyncBusy(false);
    if (!workspace.authorized) return;
    let alive = true;
    const onError = err => {if (alive) {setError(errorText(err));setLoading(false);}};
    let stop;
    try {
      stop = subscribeToAssessments(workspace,(items,fromCache) => {
        if (!alive) return;
        setRecords(items.slice().sort((a,b)=>a.name.localeCompare(b.name)));
        setLoading(false);setCache(fromCache);setError("");
      },onError);
    } catch (err) {onError(err);}
    return () => {alive=false;stop?.();};
  },[workspace.organizationId,workspace.authorized,retry]);

  const openEditor = record => {setNotice("");setDraft(createDraft(workspace,record));};
  async function refreshAssessments() {
    if (!canEdit || syncBusy || draft) return;
    const identity = ++syncIdentity.current;
    setSyncBusy(true);setSyncError("");setSyncResult(null);
    try {
      const result = await synchronizeAssessments(workspace);
      if (identity === syncIdentity.current) setSyncResult(result);
    } catch (err) {
      if (identity === syncIdentity.current) setSyncError(errorText(err));
    } finally {
      if (identity === syncIdentity.current) setSyncBusy(false);
    }
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap justify-between items-center gap-3">
      <div><h2 className="section-heading">Assessments</h2><p className="page-description mt-1">Configure the share of parish income payable to another authority.</p></div>
      {workspace.can("accounts.manage") && <div className="flex flex-wrap gap-2">
        <button className={secondary} type="button" disabled={!canEdit || !!draft || syncBusy || !records.length} onClick={refreshAssessments}><RefreshCw size={15} className={syncBusy ? "animate-spin motion-reduce:animate-none" : ""}/> {syncBusy ? "Calculating…" : "Refresh assessments"}</button>
        <button className={primary} type="button" disabled={!canEdit || !!draft || syncBusy} onClick={() => openEditor(null)}><Plus size={16}/> Add assessment</button>
      </div>}
    </div>
    <p className="text-sm text-muted-foreground rounded-xl border border-border bg-card px-4 py-3">Assessments follow your reporting calendar and close at 9 PM Ghana time on the last day of each period. Existing income corrections recalculate the affected completed period. Select Refresh assessments to see the latest estimate or reconcile outstanding changes.</p>
    {reporting.error ? <p role="alert" className="text-sm text-red-700">{reporting.error} <button type="button" className="underline" onClick={reporting.retry}>Retry reporting settings</button></p> : !reporting.settings ? <p className="text-sm text-muted-foreground">Confirming reporting calendar…</p> : null}
    {syncError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{syncError}</p>}
    {syncResult && <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
      <div role="status" className="flex flex-wrap items-start gap-2">
        <CheckCircle2 className="text-primary mt-0.5 shrink-0" size={18}/>
        <div><h3 className="font-semibold">Assessment refresh complete</h3><p className="text-sm text-muted-foreground">{syncResult.created} generated · {syncResult.revised} revised. No wallet balances changed.</p>
          {syncResult.remainingChanges > 0 && <p className="text-sm text-warning mt-1">{syncResult.remainingChanges} changes remaining. Refresh again to finish.</p>}</div>
      </div>
      {!!syncResult.preview?.length && <div className="space-y-2"><h4 className="text-sm font-semibold">Current period estimates</h4><p className="text-xs text-muted-foreground">Not yet owed. Amounts become obligations when the period ends.</p>
        <div className="overflow-x-auto rounded-xl border border-border"><table className="w-full text-sm"><thead className="bg-secondary text-muted-foreground"><tr><th className="text-left p-3 font-medium">Assessment / period</th><th className="text-right p-3 font-medium whitespace-nowrap">Eligible income</th><th className="text-right p-3 font-medium whitespace-nowrap">Estimated charge</th></tr></thead><tbody className="divide-y divide-border">{syncResult.preview.map(row => <tr key={row.id}><td className="p-3"><p className="font-medium">{row.label}</p><p className="text-xs text-muted-foreground">{assessmentDateLabel(row.periodStart)} – {assessmentDateLabel(row.periodEnd)}</p></td><td className="p-3 text-right tabular-nums whitespace-nowrap">{money(row.basisAmount)}</td><td className="p-3 text-right tabular-nums font-semibold text-primary whitespace-nowrap">{money(row.amount)}</td></tr>)}</tbody></table></div>
      </div>}
    </section>}
    {notice && <p role="status" className="flex items-center gap-2 text-sm text-primary"><CheckCircle2 size={16}/>{notice}</p>}
    {loading ? <p className="text-sm text-muted-foreground">Loading assessments…</p> : error ? <div role="alert" className="rounded-xl border border-border bg-card p-4 text-sm"><p>{error}</p><button className={secondary+" mt-3"} onClick={() => setRetry(n=>n+1)}>Retry</button></div> : <>
      {cache && <p className="text-sm text-muted-foreground">Waiting for the server to confirm settings. Editing is unavailable offline.</p>}
      {accountsError && <p role="alert" className="text-sm text-red-700">Account options could not be loaded. {accountsError}</p>}
      {draft && canEdit && <AssessmentEditor key={draft.id} workspace={workspace} draft={draft} setDraft={setDraft} options={options} calendar={reporting.settings} onClose={()=>setDraft(null)} onSaved={message=>{setDraft(null);setNotice(message);setSyncResult(null);}}/>}
      {records.length ? <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">{records.map(record => <AssessmentCard key={record.id+"-"+record.revision} record={record} workspace={workspace} canEdit={canEdit && !draft && !syncBusy} onEdit={openEditor}/>)}</div> : !draft && <div className="rounded-2xl border border-border bg-card p-8 text-center"><Calculator size={24} className="mx-auto text-primary mb-3"/><h3 className="font-semibold">No assessments configured</h3><p className="text-sm text-muted-foreground mt-1">Add an assessment to define its rate, income basis and payment obligation schedule.</p></div>}
    </>}
  </section>;
}
