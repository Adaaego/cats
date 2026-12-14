import { useEffect, useState } from "react";
import { useOrganization } from "../firebase/organizationContext";
import { useAuth } from "../firebase/authContext";
import { members as memberService } from "../Lib/memberService";
import { changeSession, sessionKey, watchSessions } from "../Lib/attendanceService";
import { CheckCircle2, Circle } from "lucide-react";

const today = () => new Date().toLocaleDateString("en-CA", {year:"numeric",month:"2-digit",day:"2-digit"});
const input = "rounded-lg border border-input bg-background p-3 text-sm w-full";
const button = "rounded-lg bg-primary text-primary-foreground px-4 py-3 text-sm font-semibold disabled:opacity-50";
const types = {sunday:"Sunday Service",midweek:"Midweek Service",special:"Special Service"};
export default function AttendanceSessions({ history = false }) {
  const workspace = useOrganization();
  const { authUser } = useAuth();
  const [sessions,setSessions] = useState([]);
  const [members,setMembers] = useState([]);
  const [ready,setReady] = useState(false);
  const [membersReady,setMembersReady] = useState(false);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [search,setSearch] = useState("");
  const [selection,setSelection] = useState(() => ({date:today(),type:new Date().getDay()===0?"sunday":"midweek",number:"1"}));
  useEffect(() => watchSessions(workspace, list => {setSessions(list);setReady(true);}, e => {setReady(false);setError(e.message);}), [workspace.organizationId]);
  useEffect(() => memberService.subscribe(workspace, list => {setMembers(list);setMembersReady(true);}, e => {setMembersReady(false);setError(e.message);}), [workspace.organizationId]);
  const active = members.filter(m => m.status !== "inactive");
  const current = sessions.find(s => s.id === sessionKey(selection.date,selection.type,selection.number));
  const canWrite = workspace.can("attendance.edit");
  const canReopen = workspace.can("members.edit");
  const editable = ready && membersReady && canWrite && current?.status === "open" && !busy;
  async function act(action,value, target=selection) {
    setBusy(true);setError("");
    try { await changeSession(workspace,{date:target.date,type:target.type,number:target.number},action,value,authUser.uid); }
    catch(e) {setError(e.message || "Unable to save attendance. Try again.");}
    finally {setBusy(false);}
  }
  const adults = (current?.presentMemberIds.length || 0)+(current?.adultVisitorCount || 0);
  const children = current?.childrenCount || 0;
  return <section className="space-y-4">
    {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
    {!ready && <p className="text-sm text-muted-foreground">Loading attendance…</p>}
    {history ? <div className="surface-card divide-y divide-border">
      {ready && !sessions.length && <p className="p-4 text-sm">No service sessions recorded yet.</p>}
      {sessions.map(s => <details key={s.id} className="p-4"><summary className="cursor-pointer font-medium">{s.date} · {types[s.type]} {s.number} · {s.status} · {s.presentMemberIds.length+s.adultVisitorCount+s.childrenCount} present</summary><div className="mt-3 space-y-2 text-sm"><p>Adults: {s.presentMemberIds.length+s.adultVisitorCount} · Children: {s.childrenCount} · Visitors: {s.adultVisitorCount}</p><div className="overflow-x-auto"><table className="w-full text-left"><thead><tr><th>Member</th><th>Status</th></tr></thead><tbody>{s.rosterIds.map(id => <tr key={id} className="border-t border-border"><td className="py-2">{members.find(m=>m.id===id)?.fullName || "Unavailable member"}</td><td>{s.presentMemberIds.includes(id)?"Present":s.status==="closed"?"Absent":"Not marked"}</td></tr>)}</tbody></table></div>{canReopen && s.status==="closed" && <button className={button} disabled={busy} onClick={()=>{if(window.confirm("Reopen this attendance session?")) act("reopen",null,s);}}>Reopen attendance</button>}</div></details>)}
    </div> : <>
      <div className="surface-card p-3 grid gap-3 sm:grid-cols-3">
        <label className="text-sm">Date<input type="date" className={input} value={selection.date} disabled={busy} onChange={e=>setSelection({...selection,date:e.target.value})}/></label>
        <label className="text-sm">Service<select className={input} value={selection.type} disabled={busy} onChange={e=>setSelection({...selection,type:e.target.value})}>{Object.entries(types).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label className="text-sm">Service number<select className={input} value={selection.number} disabled={busy} onChange={e=>setSelection({...selection,number:e.target.value})}>{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label>
      </div>
      {!current ? <button className={button} disabled={!ready||!membersReady||!canWrite||busy||!selection.date} onClick={()=>act("start",active.map(m=>m.id))}>Start attendance</button> : <>
        <div className="grid grid-cols-3 gap-2">{[["Adults",adults],["Children",children],["Total",adults+children]].map(([label,n])=><div key={label} className="surface-card p-3 text-center"><div className="text-2xl font-bold text-primary">{n}</div><div className="text-xs text-muted-foreground">{label}</div></div>)}</div>
        <p role="status" className="text-sm text-muted-foreground">{busy?"Saving…":current.status==="closed"?"Attendance closed":error?"Save failed — retry":"Attendance open · saved"}</p>
        <input className={input} placeholder="Search members…" value={search} onChange={e=>setSearch(e.target.value)}/>
        <div className="surface-card divide-y divide-border">{members.filter(m=>(active.includes(m)||current.rosterIds.includes(m.id))&&m.fullName?.toLowerCase().includes(search.toLowerCase())).map(m=>{const present=current.presentMemberIds.includes(m.id);return <button key={m.id} type="button" aria-pressed={present} disabled={!editable} onClick={()=>act("mark",{id:m.id,present:!present})} className={`flex w-full items-center gap-3 p-4 text-left text-sm ${present?"bg-secondary text-primary":""}`}>{present?<CheckCircle2 size={22}/>:<Circle size={22}/>}<span>{m.fullName}</span></button>;})}</div>
        <div className="surface-card p-3 grid grid-cols-2 gap-3">{[["Adult visitors","adultVisitorCount"],["Children","childrenCount"]].map(([label,field])=><Count key={`${current.id}-${field}-${current[field]}`} label={label} value={current[field]} disabled={!editable} save={count=>act("counts",{field,count})}/>)}</div>
        {current.status==="open" && <button className={`${button} w-full`} disabled={!editable} onClick={()=>{if(window.confirm("Close attendance? Only an administrator can reopen it."))act("close");}}>Close attendance</button>}
      </>}
    </>}
  </section>;
}
function Count({label,value,disabled,save}) {
  const [draft,setDraft]=useState(String(value));
  return <label className="text-sm">{label}<input className={input} type="number" min="0" max="100000" step="1" disabled={disabled} value={draft} onChange={e=>setDraft(e.target.value)} onBlur={()=>{const n=Number(draft);if(draft!==""&&Number.isInteger(n)&&n>=0&&n<=100000&&n!==value)save(n);else setDraft(String(value));}}/></label>;
}
