import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Lock, Plus, Trash2 } from "lucide-react";
import { useOrganization } from "../firebase/organizationContext";
import { loadAttendanceConfiguration, saveAttendanceConfiguration } from "../Lib/attendanceConfiguration";
import { MAX_ATTENDANCE_FIELDS, validateAttendanceFields } from "../Lib/attendanceFields";

const button = "rounded-lg border border-border px-3 py-2 text-sm font-medium disabled:opacity-40";
const input = "min-w-0 w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm";
const presets = ["Communion participants", "Number of teenagers"];

export default function AttendanceConfigurationTab() {
  const workspace = useOrganization();
  const reduced = useReducedMotion();
  const canEdit = workspace.can("accounts.manage");
  const [type, setType] = useState("sunday");
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState([]);
  const [sexBreakdown, setSexBreakdown] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setSaved(null); setDraft([]); setSexBreakdown(false); setEditing(false); setError("");
    loadAttendanceConfiguration(workspace, type).then(config => {
      if (active) { setSaved(config); setDraft(config.fields); setSexBreakdown(config.sexBreakdownEnabled); }
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [workspace.organizationId, type, retry]);

  function add(name = "") {
    if (draft.length >= MAX_ATTENDANCE_FIELDS) return;
    setDraft(old => [...old, { id: crypto.randomUUID(), name }]);
  }

  async function save() {
    if (!canEdit || !saved || busy) return;
    setBusy(true); setError("");
    try {
      const next = await saveAttendanceConfiguration(workspace, type, saved.revision, validateAttendanceFields(draft, sexBreakdown), sexBreakdown);
      setSaved(next); setDraft(next.fields); setSexBreakdown(next.sexBreakdownEnabled); setEditing(false);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="text-lg font-semibold">Attendance forms</h3><p className="text-sm text-muted-foreground">Choose the additional headcounts your parish needs.</p></div>
      {saved && canEdit && !editing && <button className={button} onClick={() => setEditing(true)}>Edit fields</button>}
    </div>
    <div className="grid w-full max-w-md grid-cols-2 gap-1 rounded-lg bg-secondary p-1">
      {[["sunday", "Sunday service"], ["midweek", "Midweek / events"]].map(([id, label]) => <button key={id} type="button" disabled={editing || busy} aria-pressed={type === id} onClick={() => setType(id)} className="relative isolate rounded-md px-3 py-2 text-sm font-medium disabled:opacity-70">
        {type === id && <motion.span layoutId="attendance-config-type" transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 450, damping: 38 }} className="absolute inset-0 -z-10 rounded-md bg-card shadow-sm" />}
        {label}
      </button>)}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error} {!saved && <button className="underline" onClick={() => setRetry(n => n + 1)}>Retry</button>}</p>}
    {!saved ? !error && <p className="text-sm text-muted-foreground">Loading attendance settings…</p> : <motion.div key={type} initial={reduced ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} className="grid gap-4 lg:grid-cols-2">
      <section className="space-y-4 rounded-xl border border-border bg-card p-5">
        <h4 className="font-semibold">Standard fields</h4>
        {["Number of adults", "Number of children", "Total attendance"].map(name => <div key={name} className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5 text-sm"><span>{name}</span><Lock size={14} className="text-muted-foreground" aria-label="Fixed field" /></div>)}
        <p className="text-xs text-muted-foreground">Total attendance is always adults plus children. These fields cannot be removed.</p>
        <div className="border-t border-border pt-4">
          <div className="flex items-start justify-between gap-5">
            <span><span className="block text-sm font-semibold">Male and female breakdown</span><span className="mt-1 block text-xs leading-relaxed text-muted-foreground">Automatically counts marked members by sex. Officers enter the breakdown for adult visitors, or all adults when taking a manual headcount. Children remain separate.</span></span>
            <button type="button" role="switch" aria-checked={sexBreakdown} aria-label="Male and female adult attendance breakdown" disabled={!editing || busy} onClick={() => setSexBreakdown(enabled => !enabled)} className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-default ${sexBreakdown ? "bg-primary" : "bg-muted-foreground/30"}`}>
              <motion.span initial={false} animate={{ x: sexBreakdown ? 21 : 3 }} transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 32 }} className="absolute left-0 top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow-sm" />
            </button>
          </div>
          <p className="mt-2 text-xs font-medium text-muted-foreground">{sexBreakdown ? "Enabled" : "Disabled"}</p>
        </div>
        <div className="flex items-center justify-between border-t border-border pt-4"><h4 className="font-semibold">Additional counts</h4><span className="text-xs text-muted-foreground">{draft.length}/{MAX_ATTENDANCE_FIELDS}</span></div>
        {!draft.length && <p className="text-sm text-muted-foreground">No additional counts configured.</p>}
        {draft.map((field, i) => <div key={field.id} className="flex items-center gap-2">
          {editing ? <><input aria-label={`Additional count ${i + 1}`} className={input} disabled={busy} value={field.name} maxLength={80} placeholder="Count name" onChange={e => setDraft(old => old.map(f => f.id === field.id ? { ...f, name: e.target.value } : f))} /><button type="button" aria-label={`Remove ${field.name || "count"}`} disabled={busy} className={button} onClick={() => setDraft(old => old.filter(f => f.id !== field.id))}><Trash2 size={16} /></button></> : <span className="w-full rounded-lg border border-border px-3 py-2.5 text-sm">{field.name}</span>}
        </div>)}
        {editing && <>
          <button type="button" className={`${button} inline-flex items-center gap-2`} disabled={busy || draft.length >= MAX_ATTENDANCE_FIELDS} onClick={() => add()}><Plus size={15} /> Add count</button>
          <div className="flex flex-wrap gap-2">{presets.filter(name => !draft.some(f => f.name.trim().toLowerCase() === name.toLowerCase())).map(name => <button key={name} type="button" className="rounded-full border border-border px-3 py-1.5 text-xs text-primary disabled:opacity-40" disabled={busy || draft.length >= MAX_ATTENDANCE_FIELDS} onClick={() => add(name)}>+ {name}</button>)}</div>
        </>}
        <p className="text-xs text-muted-foreground">Changes apply to future attendance sessions. Existing records keep the fields and names used when recorded.</p>
      </section>
      <section className="space-y-4 rounded-xl border border-border bg-card p-5">
        <h4 className="font-semibold">Form preview</h4>
        <div className="grid grid-cols-2 gap-3">{["Number of adults", "Number of children"].map(name => <label key={name} className="space-y-1 text-sm">{name}<input disabled className={input} placeholder="0" /></label>)}
          <div className="col-span-2 flex items-center justify-between rounded-xl bg-secondary p-4 text-sm font-semibold">Total attendance <span className="text-xl text-primary">0</span></div>
        </div>
        {sexBreakdown && <div className="space-y-3 border-t border-border pt-4">
          <h4 className="text-sm font-medium">Adult attendance breakdown</h4>
          {type === "sunday" && <div className="grid grid-cols-2 gap-2">{["Male members", "Female members"].map(name => <div key={name} className="rounded-lg bg-secondary/50 p-3"><p className="text-xs text-muted-foreground">{name}</p><p className="font-semibold text-primary">Automatic</p></div>)}</div>}
          <div className="grid grid-cols-2 gap-2">{(type === "sunday" ? ["Male visitors", "Female visitors"] : ["Male adults", "Female adults"]).concat("Sex not recorded").map(name => <label key={name} className="space-y-1 text-xs">{name}<input disabled className={input} placeholder="0" /></label>)}</div>
          <p className="text-xs text-muted-foreground">Male, female and unclassified adults add up to the total number of adults.</p>
        </div>}
        {!!draft.length && <><h4 className="border-t border-border pt-4 text-sm font-medium">Additional counts</h4><div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{draft.map(f => <label key={f.id} className="space-y-1 text-sm">{f.name || "Unnamed count"}<input disabled className={input} placeholder="Not recorded" /></label>)}</div><p className="text-xs text-muted-foreground">Additional counts do not change total attendance.</p></>}
      </section>
    </motion.div>}
    {editing && <div className="flex flex-wrap justify-end gap-2"><button className={button} disabled={busy} onClick={() => { setDraft(saved.fields); setSexBreakdown(saved.sexBreakdownEnabled); setEditing(false); setError(""); }}>Cancel</button><button className="rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-40" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save configuration"}</button></div>}
  </div>;
}
