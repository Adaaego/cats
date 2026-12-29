import { usesAge, usesSex } from "../Lib/attendanceStructure";
import { AdultSexCountFields, AdultSexBreakdown } from "./AttendanceSexBreakdown";
import AdditionalAttendanceCounts from "./AdditionalAttendanceCounts";
import { AttendanceCorrectionAction, AttendanceCorrectionHistory } from "./AttendanceCorrection";
import { attendanceRows, parseAttendanceCounts, memberSexLabel, visitorSexCounts, getAdultSexBreakdown, parseAdultSexCounts } from "../Lib/attendanceFields";
import { defaultServiceType, validServiceDate } from "../Lib/serviceDates";
import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { useOrganization } from "../firebase/organizationContext";
import { useAuth } from "../firebase/authContext";
import { members as memberService } from "../Lib/memberService";
import { changeSession, sessionKey, watchSessions } from "../Lib/attendanceService";
import { CheckCircle2, Circle, Search, X } from "lucide-react";

const today = () => new Date().toLocaleDateString("en-CA", {year:"numeric",month:"2-digit",day:"2-digit"});
const input = "rounded-lg border border-input bg-background p-3 text-sm w-full";
const button = "rounded-lg bg-primary text-primary-foreground px-4 py-3 text-sm font-semibold disabled:opacity-50";
const types = {sunday:"Sunday Service",midweek:"Midweek Service",special:"Special Service"};
export default function AttendanceSessions() {
  const workspace = useOrganization();
  const { authUser } = useAuth();
  const [sessions,setSessions] = useState([]);
  const [members,setMembers] = useState([]);
  const [ready,setReady] = useState(false);
  const [membersReady,setMembersReady] = useState(false);
  const [error,setError] = useState("");
  const [confirmation,setConfirmation] = useState(null);
  const [busy,setBusy] = useState(false);
  const [extraDraft,setExtraDraft] = useState(null);
  const [visitorDraft,setVisitorDraft] = useState(null);
  const [search,setSearch] = useState("");
  const [selection,setSelection] = useState(() => ({date:today(),type:defaultServiceType(today()),number:"1"}));
  useEffect(() => watchSessions(workspace, list => {setSessions(list);setReady(true);}, e => {setReady(false);setError(e.message);}), [workspace.organizationId]);
  useEffect(() => memberService.subscribe(workspace, list => {setMembers(list);setMembersReady(true);}, e => {setMembersReady(false);setError(e.message);}), [workspace.organizationId]);
  const active = members.filter(m => m.status !== "inactive");
  const current = sessions.find(s => s.id === sessionKey(selection.date,selection.type,selection.number));
  const extraRows = attendanceRows(current);
  const extraValues = Object.fromEntries(extraRows.map(row => [row.id, row.value]));
  const draft = extraDraft?.sessionId === current?.id && current?.status === "open" ? extraDraft : null;
  const extraDirty = Boolean(draft);
  const sexBreakdown = getAdultSexBreakdown(current);
  const visitors = visitorSexCounts(current);
  const visitorEntry = visitorDraft?.sessionId === current?.id && current?.status === "open" ? visitorDraft : null;
  const visitorDirty = Boolean(visitorEntry);
  const visitorValues = visitorEntry?.values || (visitors && Object.fromEntries(Object.entries(visitors).map(([key, count]) => [key, count === 0 ? "" : String(count)])));
  const editVisitor = (key, value) => setVisitorDraft(prev => ({
    sessionId: current.id,
    expected: prev?.sessionId === current.id ? prev.expected : visitors,
    values: { ...(prev?.sessionId === current.id ? prev.values : visitorValues), [key]: value },
  }));
  async function saveVisitors() {
    try {
      const counts = parseAdultSexCounts(visitorEntry.values);
      if (await act("adultSexCounts", { counts, expected: visitorEntry.expected })) setVisitorDraft(null);
    } catch (error) { setError(error.message); }
  }
  useEffect(() => { setExtraDraft(null); setVisitorDraft(null); }, [current?.id, current?.status]);
  const editExtra = (id, value) => setExtraDraft(prev => ({
    sessionId: current.id,
    expected: prev?.sessionId === current.id ? prev.expected : current.attendanceCounts,
    values: { ...(prev?.sessionId === current.id ? prev.values : extraValues), [id]: value },
  }));
  async function saveExtra() {
    try {
      const counts = parseAttendanceCounts(current.attendanceFields, draft.values);
      if (await act(current.attendancePlan ? "structuredCounts" : "additionalCounts", { counts, expected: draft.expected })) setExtraDraft(null);
    } catch (error) { setError(error.message); }
  }
  const canWrite = workspace.can("attendance.edit");
  const editable = ready && membersReady && canWrite && current?.status === "open" && !busy;
  async function act(action,value, target=selection) {
    setBusy(true);setError("");
    try { await changeSession(workspace,{date:target.date,type:target.type,number:target.number},action,value,authUser.uid); }
    catch(e) {setError(e.message || "Unable to save attendance. Try again."); return false;}
    finally {setBusy(false);}
    return true;
  }
  // Keep previously marked sessions editable without discarding their recorded members.
  const headcountOnly = current?.manualHeadcount === true || (selection.type !== "sunday" && !(current?.presentMemberIds.length || current?.rosterIds.length));
  const plan = current?.attendancePlan;
  const ageMode = !!plan && usesAge(plan.mode);
  const derivedChildren = !!plan && (ageMode || usesSex(plan.mode));
  const derivedAdults = ageMode && headcountOnly;
  const filteredMembers = members.filter(m => (active.includes(m) || current?.rosterIds.includes(m.id)) && (m.fullName || "").toLowerCase().includes(search.trim().toLowerCase()));
  const adults = (current?.presentMemberIds.length || 0)+(current?.adultVisitorCount || 0);
  const children = current?.childrenCount || 0;
  return <section className="space-y-4">
    {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
    {!ready && <p className="text-sm text-muted-foreground">Loading attendance…</p>}
    <>
      <div className="surface-card p-3 grid gap-3 sm:grid-cols-3">
        <label className="text-sm">Date<input type="date" className={input} value={selection.date} disabled={busy || extraDirty || visitorDirty} onChange={e=>setSelection({...selection,date:e.target.value,type:validServiceDate(e.target.value,selection.type)?selection.type:defaultServiceType(e.target.value)})}/></label>
        <label className="text-sm">Service<select className={input} value={selection.type} disabled={busy || extraDirty || visitorDirty} onChange={e=>setSelection({...selection,type:e.target.value})}>{Object.entries(types).map(([k,v])=><option key={k} value={k} disabled={!validServiceDate(selection.date,k) && !sessions.some(s=>s.date===selection.date && s.type===k)}>{v}</option>)}</select></label>
        <label className="text-sm">Service number<select className={input} value={selection.number} disabled={busy || extraDirty || visitorDirty} onChange={e=>setSelection({...selection,number:e.target.value})}>{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label>
      </div>
      {!current ? <button className={button} disabled={!ready||!membersReady||!canWrite||busy||!validServiceDate(selection.date,selection.type)} onClick={()=>act("start",selection.type !== "sunday" ? [] : active.map(m=>m.id))}>Start attendance</button> : <>
        <div className="grid grid-cols-3 gap-2">{[["Adults",adults],["Children",children],["Total",adults+children]].map(([label,n])=><div key={label} className="surface-card p-3 text-center"><div className="text-2xl font-bold text-primary">{n}</div><div className="text-xs text-muted-foreground">{label}</div></div>)}</div>
        <p role="status" className="text-sm text-muted-foreground">{busy?"Saving…":current.status==="closed"?"Attendance closed":error?"Save failed — retry":visitorDirty || extraDirty?"Unsaved counts":"Attendance open · saved"}</p>
        {!headcountOnly && <div className="surface-card overflow-hidden">
          <div className="relative border-b border-border p-3">
            <Search size={18} className="absolute left-6 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input aria-label="Search members to mark present" className={`${input} pl-10 pr-10`} placeholder="Search member to mark present…" value={search} onChange={e=>setSearch(e.target.value)} />
            {search && <button type="button" aria-label="Clear search" className="absolute right-6 top-1/2 -translate-y-1/2" onClick={()=>setSearch("")}><X size={18}/></button>}
          </div>
          {plan && <p className="border-b border-border px-3 py-2 text-xs text-muted-foreground">Mark registered adults present. Count children separately below.</p>}
          <div className="max-h-[45vh] overflow-y-auto divide-y divide-border">
            {filteredMembers.map(m=>{const present=current.presentMemberIds.includes(m.id);return <button key={m.id} type="button" aria-pressed={present} disabled={!editable} onClick={()=>act("mark",{id:m.id,present:!present})} className={`flex w-full items-center gap-3 p-4 text-left text-sm ${present?"bg-secondary text-primary":""}`}>{present?<CheckCircle2 size={22} className="shrink-0"/>:<Circle size={22} className="shrink-0"/>}<span className="flex-1">{m.fullName}{sexBreakdown && <span className="block text-xs text-muted-foreground">{memberSexLabel(present ? current.adultSexBreakdown.maleMemberIds.includes(m.id) ? "male" : current.adultSexBreakdown.femaleMemberIds.includes(m.id) ? "female" : undefined : m.sex)}</span>}</span>{present && <span className="text-xs">Present</span>}</button>;})}
            {!filteredMembers.length && <p className="p-4 text-sm text-muted-foreground">No matching members.</p>}
          </div>
        </div>}
        <div className="surface-card p-4 space-y-4">
          {sexBreakdown && <>
            <AdultSexBreakdown breakdown={sexBreakdown} showMembers={!headcountOnly} />
            {current.status === "open" && !derivedAdults && <div className="space-y-3 border-t border-border pt-4">
              <h4 className="text-sm font-semibold">{headcountOnly ? "Record adult headcount" : "Record adult visitors"}</h4>
              {!headcountOnly && <p className="text-xs text-muted-foreground">Registered members are counted automatically as you mark them present. Enter only the visitors below.</p>}
              <AdultSexCountFields values={visitorValues} onChange={editVisitor} visitors={!headcountOnly} disabled={!editable} />
              {visitorDirty && <div className="flex flex-wrap items-center justify-end gap-2">
                <p className="mr-auto text-xs text-muted-foreground">Save these counts before closing attendance.</p>
                <button type="button" className="rounded-lg border border-border px-3 py-2 text-sm" disabled={busy} onClick={() => { setVisitorDraft(null); setError(""); }}>Discard</button>
                <button type="button" className={button} disabled={!editable} onClick={saveVisitors}>Save adult counts</button>
              </div>}
            </div>}
          </>}
          <div className={sexBreakdown ? "grid grid-cols-1 gap-3" : "grid grid-cols-2 gap-3"}>
            {!sexBreakdown && !derivedAdults && <Count key={`${current.id}-adultVisitorCount-${current.adultVisitorCount}`} label={headcountOnly ? "Total adults" : "Adult visitors"} value={current.adultVisitorCount} disabled={!editable} save={count=>act("counts",{field:"adultVisitorCount",count})}/>}
            {!derivedChildren && <Count key={`${current.id}-childrenCount-${current.childrenCount}`} label="Children" value={current.childrenCount} disabled={!editable} save={count=>act("counts",{field:"childrenCount",count})}/>}
            {derivedChildren && <p className="text-sm text-muted-foreground">{derivedAdults ? "Enter the full headcount using the age groups below." : ageMode ? "Count age groups manually. The adult age groups must match the members marked present plus adult visitors; children are calculated from the age counts." : "Enter children using the breakdown below."}</p>}
          </div>
        </div>
        {!!extraRows.length && <div className="surface-card space-y-3 p-4">
          <AdditionalAttendanceCounts plan={plan} fields={current.attendanceFields} values={draft?.values || extraValues} onChange={editExtra} readOnly={current.status === "closed"} disabled={!editable} />
          {extraDirty && current.status === "open" && <div className="flex flex-wrap items-center justify-end gap-2">
            <p className="mr-auto text-xs text-muted-foreground">Save or discard changes before closing attendance.</p>
            <button type="button" className="rounded-lg border border-border px-3 py-2 text-sm" disabled={busy} onClick={() => { setExtraDraft(null); setError(""); }}>Discard changes</button>
            <button type="button" className={button} disabled={!editable} onClick={saveExtra}>{plan ? "Save breakdown" : "Save additional counts"}</button>
          </div>}
        </div>}
        {/* Closing is final. Subsequent changes must have a reason and audit entry. */}
        {current.status === "closed" && <>
          <div className="flex flex-wrap items-center gap-2"><AttendanceCorrectionAction key={current.id} session={current} workspace={workspace}/></div>
          <AttendanceCorrectionHistory workspace={workspace} sessionId={current.id}/>
        </>}
        {current.status==="open" && <button className={`${button} w-full`} disabled={!editable || extraDirty || visitorDirty} onClick={()=>{setError("");setConfirmation("close");}}>Close attendance</button>}
      </>}
    </>
    {confirmation && createPortal(<div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" onKeyDown={e=>{if(e.key==="Escape"&&!busy)setConfirmation(null);}}><div role="dialog" aria-modal="true" aria-labelledby="attendance-confirm-title" className="surface-card w-full max-w-md rounded-2xl p-6 shadow-xl animate-page-enter"><h2 id="attendance-confirm-title" className="text-xl font-semibold">Close attendance?</h2><p className="mt-3 text-sm text-muted-foreground">After closing, only an administrator can correct attendance, with a recorded reason.</p>{<div className="my-4 grid grid-cols-3 gap-2 text-center">{[["Adults",adults],["Children",children],["Total",adults+children]].map(([label,n])=><div key={label}><p className="text-xl font-bold text-primary">{n}</p><p className="text-xs">{label}</p></div>)}</div>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="mt-5 grid grid-cols-2 gap-3"><button autoFocus type="button" disabled={busy} className="rounded-lg border border-border p-3" onClick={()=>setConfirmation(null)}>Cancel</button><button type="button" className={button} disabled={busy} onClick={async()=>{if(await act("close",{structured:!!plan}))setConfirmation(null);}}>{busy?"Saving…":"Close attendance"}</button></div></div></div>,document.body)}
  </section>;
}
function Count({label,value,disabled,save}) {
  const [draft,setDraft]=useState(value === 0 ? "" : String(value));
  return <label className="text-sm">{label}<input className={input} type="number" placeholder="0" min="0" max="100000" step="1" disabled={disabled} value={draft} onChange={e=>setDraft(e.target.value)} onBlur={()=>{const n=Number(draft);if(Number.isInteger(n)&&n>=0&&n<=100000&&n!==value)save(n);else setDraft(value === 0 ? "" : String(value));}}/></label>;
}
