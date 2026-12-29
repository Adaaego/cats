/**
 * Parish-specific attendance form builder. The saved definitions apply only
 * to new sessions; an older service always retains its original structure.
 */
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useOrganization } from "../firebase/organizationContext";
import { loadAttendanceConfiguration, saveAttendanceConfiguration } from "../Lib/attendanceConfiguration";
import { defaultBands, defaultPlan, usesAge, usesSex, validatePlan } from "../Lib/attendanceStructure";
import AdditionalAttendanceCounts from "./AdditionalAttendanceCounts";

const button = "inline-flex items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium disabled:opacity-40";
const input = "min-w-0 w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm disabled:opacity-70";
const modes = [["total", "Total only"], ["sex", "Male and female"], ["age", "Age groups"], ["ageSex", "Age groups and sex"]];
const blankBand = () => ({ kind: "between", from: 15, to: 35 });

function AgeGroups({ bands, onChange, disabled, childAge }) {
  const update = (index, patch) => onChange(bands.map((band, i) => i === index ? { ...band, ...patch } : band));
  return <div className="space-y-2 rounded-lg border border-border bg-secondary/20 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm font-medium">Age groups</p>
      {!disabled && childAge != null && <button type="button" className="text-xs font-medium text-primary underline" onClick={() => onChange(defaultBands(childAge))}>Use standard ranges</button>}
    </div>
    {bands.map((band, i) => <div key={i} className="grid grid-cols-[minmax(85px,1.3fr)_minmax(52px,1fr)_minmax(52px,1fr)_auto] items-end gap-2">
      <label className="text-xs text-muted-foreground">Range<select className={input} disabled={disabled} value={band.kind} onChange={e => update(i, { kind: e.target.value, to: band.to ?? band.from + 1 })}>
        <option value="below">Below</option><option value="between">Between</option><option value="above">Above</option>
      </select></label>
      <label className="text-xs text-muted-foreground">{band.kind === "between" ? "From" : "Age"}<input aria-label={`Age group ${i + 1} starting age`} type="number" min="0" max="150" className={input} disabled={disabled} value={band.from ?? ""} onChange={e => update(i, { from: e.target.value === "" ? null : Number(e.target.value) })}/></label>
      {band.kind === "between" ? <label className="text-xs text-muted-foreground">To (inclusive)<input aria-label={`Age group ${i + 1} ending age`} type="number" min="0" max="150" className={input} disabled={disabled} value={band.to ?? ""} onChange={e => update(i, { to: e.target.value === "" ? null : Number(e.target.value) })}/></label> : <span className="pb-3 text-xs text-muted-foreground">Age excluded</span>}
      {!disabled && <button type="button" className={button} aria-label={`Remove age group ${i + 1}`} disabled={bands.length <= 1} onClick={() => onChange(bands.filter((_, j) => j !== i))}><Trash2 size={15}/></button>}
    </div>)}
    {!disabled && <button type="button" className={button} disabled={bands.length >= 12} onClick={() => onChange([...bands, blankBand()])}><Plus size={15}/> Add age group</button>}
    <p className="text-xs leading-relaxed text-muted-foreground">{childAge != null
      ? `Cover every age without overlap. Children are below ${childAge}; older groups start at ${childAge}. Between includes both ages.`
      : "Groups cannot overlap. Any remaining ages are recorded under Other ages / age not recorded."}</p>
  </div>;
}

export default function AttendanceConfigurationTab() {
  const workspace = useOrganization();
  const canEdit = workspace.can("accounts.manage");
  const [type, setType] = useState("sunday");
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setSaved(null); setDraft(null); setEditing(false); setError("");
    loadAttendanceConfiguration(workspace, type).then(config => {
      if (active) {
        setSaved(config);
        setDraft(config.attendancePlan || defaultPlan(config));
      }
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [workspace.organizationId, type, retry]);
  const locked = !editing || busy;
  const patch = values => setDraft(old => ({ ...old, ...values }));
  const changeCategory = (id, values) => setDraft(old => ({
    ...old, categories: old.categories.map(c => c.id === id ? { ...c, ...values } : c),
  }));
  function add(name = "") {
    if (draft.categories.length >= 10) return;
    patch({ categories: [...draft.categories, { id: crypto.randomUUID(), name, mode: "total", bands: [] }] });
  }
  async function save() {
    if (!canEdit || !saved || busy) return;
    setBusy(true); setError("");
    try {
      const next = await saveAttendanceConfiguration(workspace, type, saved.revision, validatePlan(draft));
      setSaved(next); setDraft(next.attendancePlan); setEditing(false);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  let preview = null;
  // A draft can be temporarily incomplete while editing a range. Keep the
  // preview from rendering malformed fields until the settings are valid.
  if (draft) {
    try { preview = validatePlan(draft); } catch { /* Show validation on save. */ }
  }

  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="text-lg font-semibold">Attendance forms</h3><p className="text-sm text-muted-foreground">Choose how your parish counts people at each service.</p></div>
      {saved && canEdit && !editing && <button type="button" className={button} onClick={() => setEditing(true)}>Edit configuration</button>}
    </div>
    <div className="grid w-full max-w-md grid-cols-2 gap-1 rounded-lg bg-secondary p-1">
      {[["sunday", "Sunday service"], ["midweek", "Midweek / events"]].map(([id, label]) => <button key={id} type="button" disabled={editing || busy} aria-pressed={type === id} onClick={() => setType(id)} className={`rounded-md px-3 py-2 text-sm font-medium ${type === id ? "bg-card shadow-sm text-primary" : ""}`}>{label}</button>)}
    </div>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error} {!saved && <button type="button" className="underline" onClick={() => setRetry(n => n + 1)}>Retry</button>}</p>}
    {!draft ? !error && <p className="text-sm text-muted-foreground">Loading attendance settings…</p> : <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <section className="space-y-5 rounded-xl border border-border bg-card p-5">
        <div className="space-y-3">
          <h4 className="font-semibold">Total attendance</h4>
          <p className="text-sm text-muted-foreground">Adults and children are always included in the total.</p>
          <label className="block text-sm font-medium">Children are below what age?<div className="mt-1 flex max-w-[180px] items-center gap-2"><input className={input} type="number" min="1" max="30" disabled={locked} value={draft.childAge ?? ""} onChange={e => { const childAge = e.target.value === "" ? null : Number(e.target.value); patch({ childAge }); }}/><span className="text-muted-foreground">years</span></div></label>
          <label className="block space-y-1 text-sm font-medium">How should attendance be broken down?
            <select className={input} disabled={locked} value={draft.mode} onChange={e => patch({ mode: e.target.value, bands: draft.bands.length ? draft.bands : defaultBands(draft.childAge) })}>{modes.map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select>
          </label>
          {usesAge(draft.mode) && <AgeGroups bands={draft.bands} disabled={locked} childAge={draft.childAge} onChange={bands => patch({ bands })}/>}
          {usesSex(draft.mode) && <p className="text-xs leading-relaxed text-muted-foreground">Registered members are counted automatically by sex. Visitors, children and age-group headcounts are entered manually as needed.</p>}
        </div>
        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex items-center justify-between"><h4 className="font-semibold">Additional counts</h4><span className="text-xs text-muted-foreground">{draft.categories.length}/10</span></div>
          <p className="text-sm text-muted-foreground">Track communion, visitors or other groups within the attendance total.</p>
          {!draft.categories.length && <p className="text-sm text-muted-foreground">No additional counts configured.</p>}
          {draft.categories.map(c => <div key={c.id} className="space-y-3 rounded-xl border border-border p-3">
            <div className="flex items-end gap-2"><label className="flex-1 space-y-1 text-sm font-medium">Count name<input className={input} value={c.name} maxLength={80} disabled={locked} placeholder="e.g. Communion participants" onChange={e => changeCategory(c.id, { name: e.target.value })}/></label>
              {editing && <button type="button" className={button} disabled={busy} aria-label={`Remove ${c.name || "count"}`} onClick={() => patch({ categories: draft.categories.filter(f => f.id !== c.id) })}><Trash2 size={16}/></button>}</div>
            <label className="block space-y-1 text-sm font-medium">Breakdown<select aria-label={`${c.name || "Additional count"} breakdown`} className={input} disabled={locked} value={c.mode} onChange={e => changeCategory(c.id, { mode: e.target.value, bands: c.bands.length ? c.bands : defaultBands(draft.childAge) })}>{modes.map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select></label>
            {usesAge(c.mode) && <AgeGroups bands={c.bands} disabled={locked} onChange={bands => changeCategory(c.id, { bands })}/>}
          </div>)}
          {editing && <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy || draft.categories.length >= 10} onClick={() => add()}><Plus size={15}/> Add count</button>
            {["Communion participants", "Visitors"].filter(name => !draft.categories.some(c => c.name.trim().toLowerCase() === name.toLowerCase())).map(name => <button key={name} type="button" disabled={busy || draft.categories.length >= 10} className="rounded-full border border-border px-3 py-2 text-xs text-primary disabled:opacity-40" onClick={() => add(name)}>+ {name}</button>)}</div>}
        </div>
      </section>
      <section className="space-y-4 self-start rounded-xl border border-border bg-card p-5">
        <h4 className="font-semibold">Form preview</h4>
        {saved?.schemaVersion === 1 && <p className="text-xs text-muted-foreground">Save the configuration to use these expanded breakdowns in new sessions.</p>}
        <div className="grid grid-cols-3 divide-x divide-border overflow-hidden rounded-lg border border-border bg-secondary/30">
          {["Adults", `Children (below ${draft.childAge ?? "…"})`, "Total"].map(label => <div key={label} className="p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold text-primary">—</p></div>)}
        </div>
        {type === "sunday" && <div className="rounded-lg bg-secondary/40 p-3 text-sm">Registered members: mark as present. Adult visitors are entered separately.</div>}
        {preview ? <>
          {usesAge(preview.mode) && <p className="text-sm text-muted-foreground">Enter each age group once. The children’s total is calculated from the groups below {preview.childAge}.</p>}
          {usesSex(preview.mode) && !usesAge(preview.mode) && <p className="text-sm text-muted-foreground">Adult males and females are counted automatically from marked members, plus manual visitors.</p>}
          <AdditionalAttendanceCounts plan={preview} values={{}} disabled />
          {!usesAge(preview.mode) && !usesSex(preview.mode) && !preview.categories.length && <p className="text-sm text-muted-foreground">Only adults and children are recorded.</p>}
        </> : <p className="text-sm text-muted-foreground">Complete the group definitions to preview the form.</p>}
        <p className="border-t border-border pt-3 text-xs text-muted-foreground">Settings apply to new sessions. Previously recorded services are unchanged.</p>
      </section>
    </div>}
    {editing && <div className="flex justify-end gap-2">
      <button type="button" className={button} disabled={busy} onClick={() => { setDraft(saved.attendancePlan || defaultPlan(saved)); setEditing(false); setError(""); }}>Cancel</button>
      <button type="button" className="rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save configuration"}</button>
    </div>}
  </div>;
}
