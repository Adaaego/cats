import { describeCounts, usesAge, usesSex, normalizeValues, validateFinal } from "../Lib/attendanceStructure";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, History, Pencil, Search, X } from "lucide-react";
import { httpsCallable } from "firebase/functions";
import { onSnapshot, query, where } from "firebase/firestore";
import { functions } from "../firebase/firebase";
import { createWorkspaceScope } from "../Lib/firestoreScope";
import { members as memberService } from "../Lib/memberService";
import { attendanceRows, getAdultSexBreakdown } from "../Lib/attendanceFields";
import { serviceDay } from "../Lib/serviceDates";
import { formatDisplayDate, formatDisplayTimestamp } from "../Lib/displayFormats";
import AdditionalAttendanceCounts from "./AdditionalAttendanceCounts";

const secondary = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50";
const primary = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50";
const input = "mt-1.5 w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-base tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/30";
const validCount = n => Number.isSafeInteger(n) && n >= 0 && n <= 100000;
const parseCount = value => String(value).trim() !== "" && validCount(Number(value)) ? Number(value) : null;
const valueLabel = value => value == null ? "Not recorded" : Number.isFinite(value) ? value.toLocaleString("en-GH") : String(value);
const canCorrect = workspace => workspace.can("finance.edit") && workspace.can("attendance.edit");

// Use the same concurrency token as the callable, down to the timestamp's
// nanoseconds. No change to a closed session is saved optimistically.
export function attendanceVersion(session) {
  if (!session) return null;
  const ts = session.updatedAt || session.closedAt;
  return [session.attendanceCorrectionRevision ?? 0, ts?.seconds ?? "", ts?.nanoseconds ?? ""].join(":");
}

function CountField({ label, value, onChange, disabled, optional = false }) {
  return <label className="block min-w-0 text-sm font-medium">{label}
    <input type="number" inputMode="numeric" min="0" max="100000" step="1" required={!optional}
      value={value ?? ""} onChange={e=>onChange(e.target.value)} disabled={disabled}
      placeholder="Not recorded" className={input}/>
  </label>;
}

function CorrectionDialog({ record, session, sessionId, workspace, onClose, onSaved }) {
  // Freeze the original values until the editor closes. A remote update must
  // never replace a partially entered draft.
  const [original] = useState(() => ({
    session, version: attendanceVersion(session),
    adults: session ? session.presentMemberIds.length + session.adultVisitorCount : record?.legacyAttendance?.adults ?? record?.numberAdults ?? null,
    children: session ? session.childrenCount : record?.legacyAttendance?.children ?? record?.numberChildren ?? null,
    recordedTotal: session ? session.presentMemberIds.length + session.adultVisitorCount + session.childrenCount : record?.legacyAttendance?.total ?? record?.totalAttendance ?? null,
    sex: session ? getAdultSexBreakdown(session) : null,
    extras: attendanceRows(session),
    ids: session?.presentMemberIds || [], roster: session?.rosterIds || [],
  }));
  const plan = original.session?.attendancePlan;
  const rosterMode = !original.session?.manualHeadcount && (original.roster.length > 0 || (plan && original.session?.type === "sunday"));
  const ageMode = !!plan && usesAge(plan.mode);
  const derivedAdults = ageMode && !rosterMode;
  const derivedChildren = !!plan && (ageMode || usesSex(plan.mode));
  const [ids, setIds] = useState(original.ids);
  const [adultValue, setAdultValue] = useState(() => String(rosterMode ? original.session.adultVisitorCount : original.adults ?? ""));
  const [childrenValue, setChildrenValue] = useState(() => String(original.children ?? ""));
  const [split, setSplit] = useState(() => original.sex ? Object.fromEntries(
    Object.entries(original.sex.visitors).map(([k,v])=>[k,String(v)])) : null);
  const [extras, setExtras] = useState(() => Object.fromEntries(original.extras.map(row=>[row.id,row.value])));
  // Historical nonzero figures remain correctable even when the draft
  // is changed to zero. New records do not require a third sex field.
  const showLegacySplit = Number(original.sex?.visitors.unclassified) > 0;
  const originalExtraValues = Object.fromEntries(original.extras.map(row => [row.id, row.value]));
  const [members, setMembers] = useState([]);
  const [memberReady, setMemberReady] = useState(!rosterMode);
  const [search, setSearch] = useState("");
  const [memberError, setMemberError] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState(false);
  const dialog = useRef(null);
  const pending = useRef(false);
  useEffect(()=>{
    const node=dialog.current;
    node.showModal();
    return ()=>{if(node.open) node.close();};
  },[]);
  useEffect(()=>{
    if (!rosterMode) return;
    return memberService.subscribe(workspace, list=>{setMembers(list);setMemberReady(true);setMemberError("");},
      err=>{setMemberReady(false);setMemberError(err.message || "Unable to load member directory.");});
  },[workspace.organizationId, rosterMode]);
  const names = new Map(members.map(m=>[m.id,m]));
  const selected = new Set(ids);
  const changedMarks = original.roster.filter(id=>selected.has(id) !== original.ids.includes(id));
  const shown = original.roster.map(id=>({id,name:names.get(id)?.fullName || "Member no longer in directory"}))
    .filter(m=>m.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a,b)=>a.name.localeCompare(b.name));
  const detail = plan ? describeCounts(plan, extras) : null;
  const splitCounts = split ? derivedAdults ? detail.adultSex : Object.fromEntries(Object.entries(split).map(([k,v])=>[k,parseCount(v)])) : null;
  const visitors = derivedAdults ? detail.adults : splitCounts ? Object.values(splitCounts).every(v=>v !== null)
    ? Object.values(splitCounts).reduce((a,b)=>a+b,0) : null : parseCount(adultValue);
  const children = derivedChildren ? detail.children : parseCount(childrenValue);
  const adults = visitors === null ? null : ids.length + visitors;
  const rawCounts = original.extras.map(row=>extras[row.id] == null || extras[row.id] === "" ? null : parseCount(extras[row.id]));
  const extrasValid = original.extras.every((row,i)=>extras[row.id] == null || extras[row.id] === "" || rawCounts[i] !== null);
  let counts = rawCounts;
  let structureError = "";
  if (plan && extrasValid && validCount(children) && validCount(adults)) {
    try {
      counts = normalizeValues(plan, rawCounts);
      // Mirror the server's historical classification when previewing a
      // correction. Previously marked members retain their saved sex.
      const b = original.session.adultSexBreakdown;
      const newMarks = ids.filter(id => !original.ids.includes(id));
      validateFinal({ ...original.session, presentMemberIds: ids,
        adultVisitorCount: visitors, childrenCount: children, attendanceCounts: counts,
        ...(b && splitCounts ? { adultSexBreakdown: {
          ...b, maleMemberIds: b.maleMemberIds.filter(id => selected.has(id)).concat(newMarks.filter(id => names.get(id)?.sex === "male")),
          femaleMemberIds: b.femaleMemberIds.filter(id => selected.has(id)).concat(newMarks.filter(id => names.get(id)?.sex === "female")),
          maleVisitors: splitCounts.male, femaleVisitors: splitCounts.female, unclassifiedVisitors: splitCounts.unclassified,
        }} : {}),
      });
    } catch (err) { structureError = err.message; }
  }
  const valid = validCount(adults) && validCount(children) && extrasValid && !structureError &&
    changedMarks.length <= 200;
  const changed = valid && (!original.session || adults !== original.adults || children !== original.children ||
    changedMarks.length > 0 || counts.some((v,i)=>v !== original.extras[i].value) ||
    (splitCounts && Object.keys(splitCounts).some(k=>splitCounts[k] !== original.sex.visitors[k])));
  const stale = attendanceVersion(session) !== original.version;
  const canSave = changed && !stale && !busy && reason.trim().length >= 3 &&
    reason.trim().length <= 500 && memberReady;
  function toggle(id) {
    setIds(prev=>prev.includes(id) ? prev.filter(v=>v!==id) : [...prev,id]);
  }
  async function submit(e) {
    e.preventDefault();
    if (!canSave || pending.current || !canCorrect(workspace)) return;
    if (!review) {setReview(true);return;}
    pending.current=true;setBusy(true);setError("");
    try {
      await httpsCallable(functions,"correctAttendance")({
        organizationId:workspace.organizationId,
        sessionId, ...(record ? {serviceRecordId:record.id} : {}),
        expectedVersion:original.version, reason:reason.trim(),
        presentMemberIds:ids, adultVisitorCount:visitors, childrenCount:children,
        attendanceCounts:counts, ...(splitCounts ? {adultSexCounts:splitCounts} : {}),
      });
      onSaved();
    } catch(err) {setError(err.message || "Unable to save attendance correction.");}
    finally {pending.current=false;setBusy(false);}
  }
  const preview = [
    ["Adults",original.adults,adults],
    ["Children",original.children,children],
    ["Total attendance",original.recordedTotal ?? (original.adults == null || original.children == null ? null : original.adults+original.children), valid ? adults+children : null],
  ];
  return <dialog ref={dialog} aria-labelledby="attendance-correction-title"
    onCancel={e=>{e.preventDefault();if(!pending.current)onClose();}}
    className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/40">
    <form onSubmit={submit}>
      <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
        <div><h2 id="attendance-correction-title" className="text-xl font-semibold">Correct attendance</h2>
          <p className="mt-1 text-sm text-muted-foreground">{formatDisplayDate(record?.date || original.session?.date)} · {({sunday:"Sunday service",midweek:"Midweek service",special:"Special service"})[record?.serviceType || original.session?.type] || "Service"}</p></div>
        <button type="button" onClick={onClose} disabled={busy} aria-label="Close attendance correction" className={secondary}><X size={17}/></button>
      </header>
      <div className="space-y-5 p-5 sm:p-6">
        <p className="rounded-lg border border-border bg-secondary/40 p-3 text-sm">Only attendance will change. Collections, wallets and financial balances will remain unchanged.</p>
        {!original.session && <p className="text-sm text-muted-foreground">No attendance session is available. Any previously saved counts are shown for reference. Saving creates a finalized manual attendance record.</p>}
        {!review && <>
          {rosterMode && <section className="space-y-2">
            <div className="flex justify-between gap-2"><h3 className="font-semibold">Members present</h3><strong className="tabular-nums text-primary">{ids.length}</strong></div>
            <p className="text-sm text-muted-foreground">Correct a member’s attendance here. Only members on this service’s saved register can be selected.</p>
            <label className="relative block"><Search size={17} className="absolute left-3 top-3.5 text-muted-foreground"/>
              <input aria-label="Search saved attendance register" placeholder="Search members" className={`${input} mt-0 pl-10`} value={search} onChange={e=>setSearch(e.target.value)} disabled={busy}/></label>
            <div className="max-h-52 overflow-y-auto rounded-lg border border-border divide-y divide-border">
              {!memberReady ? <p className="p-3 text-sm text-muted-foreground">{memberError || "Loading member names…"}</p> : shown.map(m=><label key={m.id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm">
                <input type="checkbox" className="h-5 w-5 accent-primary" checked={selected.has(m.id)} disabled={busy || (!names.has(m.id) && !selected.has(m.id))} onChange={()=>toggle(m.id)}/>
                <span className="min-w-0 flex-1 break-words">{m.name}</span>
                <span className="text-xs text-muted-foreground">{selected.has(m.id) ? "Present" : "Absent"}</span>
              </label>)}
              {memberReady && !shown.length && <p className="p-3 text-sm text-muted-foreground">No matching members.</p>}
            </div>
            {changedMarks.length > 0 && <p className="text-sm text-primary">{changedMarks.length} member {changedMarks.length===1?"mark":"marks"} changed.</p>}
            {changedMarks.length > 200 && <p role="alert" className="text-sm text-destructive">Correct up to 200 member marks at a time.</p>}
          </section>}
          {!derivedAdults && (split ? <section className="space-y-2">
            <h3 className="font-semibold">{rosterMode ? "Adult visitors" : "Adult headcount"}</h3>
            {rosterMode && <p className="text-sm text-muted-foreground">Marked members are already counted above.</p>}
            <div className={`grid gap-3 ${showLegacySplit ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>{[["Male adults","male"],["Female adults","female"],...(showLegacySplit ? [["Sex not recorded","unclassified"]] : [])].map(([label,k])=>
              <CountField key={k} label={label} value={split[k]} onChange={v=>setSplit(old=>({...old,[k]:v}))} disabled={busy}/>)}</div>
            {!derivedChildren && <CountField label="Children" value={childrenValue} onChange={setChildrenValue} disabled={busy}/>}
          </section> : <div className="grid grid-cols-2 gap-3">
            <CountField label={rosterMode?"Adult visitors":"Adults"} value={adultValue} onChange={setAdultValue} disabled={busy}/>
            {!derivedChildren && <CountField label="Children" value={childrenValue} onChange={setChildrenValue} disabled={busy}/>}
          </div>)}
          {derivedChildren && <p className="text-sm text-muted-foreground">{derivedAdults ? "Update the age groups below to change the adult and child totals." : "Update the breakdown below to correct the children’s total and any age groups."}</p>}
          <AdditionalAttendanceCounts plan={plan} fields={original.extras} values={extras} originalValues={originalExtraValues} onChange={(k,v)=>setExtras(old=>({...old,[k]:v}))} disabled={busy}/>
        </>}
        <section className="overflow-hidden rounded-xl border border-border">
          <h3 className="border-b border-border bg-secondary/40 px-4 py-3 font-semibold text-sm">{review ? "Review correction" : "Attendance totals"}</h3>
          <table className="w-full text-sm"><thead className="text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">Count</th><th className="px-3 py-2 text-right font-medium">Before</th><th className="px-4 py-2 text-right font-medium">After</th></tr></thead>
            <tbody>{preview.map(([label,b,a])=><tr key={label} className={label==="Total attendance"?"border-t border-border bg-secondary/40 font-semibold":"border-t border-border/60"}><td className="px-4 py-2.5">{label}</td><td className="px-3 py-2.5 text-right tabular-nums">{valueLabel(b)}</td><td className="px-4 py-2.5 text-right tabular-nums text-primary">{valueLabel(a)}</td></tr>)}</tbody></table>
          {review && <>
            {splitCounts && <div className="space-y-2 border-t border-border px-4 py-3 text-sm">
              <p className="font-medium">{rosterMode?"Adult visitor breakdown":"Adult breakdown"}</p>
              {[["Male","male"],["Female","female"],...(showLegacySplit || splitCounts.unclassified > 0 ? [["Sex not recorded","unclassified"]] : [])].map(([label,k])=><div key={k} className="flex justify-between gap-2"><span>{label}</span><span className="tabular-nums">{original.sex.visitors[k]} → {splitCounts[k]}</span></div>)}
            </div>}
            {original.extras.some((r,i)=>r.value!==counts[i]) && <ul className="border-t border-border px-4 py-3 text-sm space-y-2">{original.extras.map((r,i)=>r.value!==counts[i]&&<li key={r.id}>{r.name}: {valueLabel(r.value)} → {valueLabel(counts[i])}</li>)}</ul>}
            {changedMarks.length>0 && <ul className="max-h-32 overflow-y-auto border-t border-border px-4 py-3 text-sm space-y-1">{changedMarks.map(id=><li key={id}>{names.get(id)?.fullName || "Member no longer in directory"} · {selected.has(id)?"Mark present":"Mark absent"}</li>)}</ul>}
          </>}
        </section>
        <label className="block text-sm font-semibold">Reason for correction <span className="font-normal text-muted-foreground">(required)</span>
          <textarea rows={3} minLength={3} maxLength={500} required value={reason} readOnly={review} disabled={busy}
            onChange={e=>setReason(e.target.value)} placeholder="e.g. Five children were missed during the count." className={input}/></label>
        {structureError && !review && <p role="alert" className="text-sm text-destructive">{structureError}</p>}
        {stale && <p role="alert" className="text-sm text-destructive">Attendance changed while you were editing. Close and reopen the correction.</p>}
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      </div>
      <footer className="flex flex-wrap justify-end gap-2 border-t border-border p-5">
        <button type="button" className={secondary} disabled={busy} onClick={review?()=>{setReview(false);setError("");}:onClose}>{review?"Back to edit":"Cancel"}</button>
        <button type="submit" className={primary} disabled={!canSave}>{busy?"Saving…":review?"Save correction":"Review correction"}</button>
      </footer>
    </form>
  </dialog>;
}

export function AttendanceCorrectionAction({ record, session: suppliedSession, workspace }) {
  const [editing,setEditing]=useState(false);
  const [success,setSuccess]=useState(false);
  if(!canCorrect(workspace)) return null;
  const session=record ? record.attendanceSession : suppliedSession;
  const sessionId=record ? record.attendanceSessionKey : session?.id;
  const invalid=record ? record.attendanceLinkMismatch || serviceDay(record.date)<0 ||
    !["sunday","midweek","special"].includes(record.serviceType) ||
    !["1","2","3","4","5"].includes(String(record.serviceNumber)) : !session;
  const open=session && session.status!=="closed";
  return <>
    <button type="button" className={secondary} disabled={!sessionId || invalid || open}
      title={open?"Close attendance before correcting it.":invalid?"Attendance identity does not match this service.":undefined}
      onClick={()=>{setEditing(true);setSuccess(false);}}><Pencil size={15}/> Correct attendance</button>
    {invalid && record && <span className="text-xs text-muted-foreground">Attendance could not be matched to this service.</span>}
    {open && <span className="text-xs text-muted-foreground">Close attendance before correcting it.</span>}
    {success && <span role="status" className="inline-flex items-center gap-1.5 text-sm text-primary"><CheckCircle2 size={15}/> Attendance correction saved.</span>}
    {editing && <CorrectionDialog record={record} session={session} sessionId={sessionId} workspace={workspace}
      onClose={()=>setEditing(false)} onSaved={()=>{setEditing(false);setSuccess(true);}}/>}
  </>;
}

// Shared immutable audit cards appear in both the service and attendance
// registers. They deliberately show people/counts, never currency.
export function AttendanceAuditCard({entry}) {
  return <article className="overflow-hidden rounded-xl border border-border bg-card">
    <header className="flex flex-wrap items-start justify-between gap-2 border-b border-border p-4">
      <div><h4 className="font-semibold text-sm">Attendance correction {entry.revision}</h4>
        <p className="mt-1 text-sm text-muted-foreground">Corrected by {entry.editedByName || "Name not recorded"}</p></div>
      <p className="text-xs text-muted-foreground">{formatDisplayTimestamp(entry.editedAt)}</p>
    </header>
    <div className="space-y-4 p-4">
      <div className="rounded-lg bg-secondary/50 p-3"><p className="text-xs font-semibold text-muted-foreground">Reason for correction</p><p className="mt-1 break-words text-sm">{entry.reason || "Not recorded"}</p></div>
      {entry.changes?.length>0 && <table className="w-full text-sm">
        <thead className="text-muted-foreground"><tr><th className="py-2 text-left font-medium">Attendance count</th><th className="px-2 py-2 text-right font-medium">Before</th><th className="py-2 text-right font-medium">After</th></tr></thead>
        <tbody>{entry.changes.map((r,i)=><tr key={i} className="border-t border-border"><td className="py-2.5 break-words">{r.label}</td><td className="px-2 py-2.5 text-right tabular-nums">{valueLabel(r.before)}</td><td className="py-2.5 text-right font-semibold tabular-nums text-primary">{valueLabel(r.after)}</td></tr>)}</tbody></table>}
      {entry.memberChanges?.length>0 && <div className="border-t border-border pt-3"><h5 className="text-sm font-semibold">Member marks changed</h5><ul className="mt-2 space-y-1 text-sm">
        {entry.memberChanges.map(r=><li key={r.memberId} className="flex flex-wrap justify-between gap-2"><span>{r.name}</span><span className="text-muted-foreground">{r.before?"Present":"Absent"} → {r.after?"Present":"Absent"}</span></li>)}</ul></div>}
      {entry.createdSession && <p className="text-sm text-muted-foreground">Finalized manual attendance recorded.</p>}
      <p className="text-xs text-muted-foreground">No financial adjustment.</p>
    </div>
  </article>;
}

export function useAttendanceAudit(workspace, sessionId) {
  const [result,setResult]=useState({id:null,entries:null,error:""});
  const [retry,setRetry]=useState(0);
  const allowed=workspace.can("finance.read");
  const resultKey = workspace.organizationId + "/" + sessionId;
  useEffect(()=>{
    if(!allowed || !sessionId) return;
    let active=true;
    setResult({id:resultKey,entries:null,error:""});
    try {
      const scope=createWorkspaceScope(workspace);
      const stop=onSnapshot(query(scope.collection("audit_logs"),where("attendanceSessionId","==",sessionId)), {includeMetadataChanges:true}, snapshot=>{
        if(snapshot.metadata.fromCache) return;
        if(active)setResult({id:resultKey,error:"",entries:snapshot.docs.map(d=>({id:d.id,...d.data()}))
          .filter(e=>e.action==="attendance-correction").sort((a,b)=>b.revision-a.revision)});
      }, err=>{if(active)setResult({id:resultKey,entries:null,error:err.message || "Unable to load attendance history."});});
      return ()=>{active=false;stop();};
    } catch(err){setResult({id:resultKey,entries:null,error:err.message});}
  },[workspace.organizationId,allowed,sessionId,retry]);
  return {...(allowed && sessionId && result.id===resultKey ? result : {entries:sessionId && allowed?null:[],error:""}), retry:()=>setRetry(v=>v+1)};
}

export function AttendanceCorrectionHistory({workspace,sessionId}) {
  const history=useAttendanceAudit(workspace,sessionId);
  if(!workspace.can("finance.read"))return null;
  return <section className="surface-card space-y-4 p-4 sm:p-5">
    <header className="flex items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-base font-semibold"><History size={18} className="text-primary"/> Attendance correction history</h3>
      {history.entries && <span className="text-xs text-muted-foreground">{history.entries.length} corrections</span>}</header>
    {history.error ? <p role="alert" className="text-sm text-destructive">Unable to load history. <button type="button" className="underline" onClick={history.retry}>Retry</button></p> :
      history.entries===null ? <p className="text-sm text-muted-foreground">Loading history…</p> :
      history.entries.length===0 ? <p className="text-sm text-muted-foreground">No attendance corrections recorded.</p> :
      history.entries.map(entry=><AttendanceAuditCard key={entry.id} entry={entry}/>)}
  </section>;
}
