/*
 * Parish collection configuration editor. Draft fields stay local until Save,
 * so previewing or cancelling cannot change the recording configuration.
 * Account creation is the exception: it writes to the shared chart immediately.
 */
import CollectionFormPreview from "./forms/CollectionFormPreview";
import { motion, useReducedMotion } from "motion/react";
import { GripVertical } from "lucide-react";
import { useEffect, useState } from "react";
import { useOrganization } from "../firebase/organizationContext";
import { FORM_IDS, loadCollectionForm, saveCollectionForm } from "../Lib/collectionFormService";
import { createItem } from "../Lib/accountService";

const button = "px-3 py-2 rounded-lg border border-border text-sm disabled:opacity-50";
const primary = "px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50";
const input = "w-full min-w-0 rounded-lg border border-border bg-card p-2 text-sm";
const titles = ["Sunday Service", "Midweek & Special Events"];
export default function CollectionFormsTab({ accounts, accountsLoading, accountsError }) {
  const workspace = useOrganization();
  const reducedMotion = useReducedMotion();
  const [draggedId, setDraggedId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const animation = { initial: reducedMotion ? false : { opacity: 0, y: 5 }, animate: { opacity: 1, y: 0 }, transition: { duration: reducedMotion ? 0 : 0.18 } };
  const editable = workspace.can("accounts.manage");
  const [id, setId] = useState(FORM_IDS[0]);
  const [data, setData] = useState(null);
  const [fields, setFields] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState(false);
  const [retry, setRetry] = useState(0);
  const [category, setCategory] = useState("");
  const [newAccount, setNewAccount] = useState("");
  // Ignore late responses when switching parish or form; they belong to the previous editor.
  useEffect(() => {
    let alive = true;
    setDraggedId(null); setDropTarget(null);
    setData(null); setError(""); setNotice(""); setEditing(false); setPreview(false);
    loadCollectionForm(workspace, id).then(result => { if (alive) { setData(result); setFields(result.fields); } }).catch(err => { if (alive) setError(err.message); });
    return () => { alive = false; };
  }, [id, workspace.organizationId, editable, retry]);
  const categories = accounts.categories.filter(c => c.type === "income" && c.isActive);
  const items = accounts.items.filter(i => i.type === "income" && i.isActive && categories.some(c => c.id === i.categoryId));
  const unavailable = fields.filter(f => f.isActive && !items.some(item => item.id === f.accountItemId));
  // Patch by permanent field ID rather than position so reordering never changes identity.
  const patch = (key, changes) => setFields(old => old.map(f => f.id === key ? { ...f, ...changes } : f));
  const move = (index, delta) => setFields(old => { const next = [...old]; [next[index], next[index + delta]] = [next[index + delta], next[index]]; return next; });
  /*
   * Dragging moves the existing field object rather than rebuilding it from its
   * label or position. This preserves the identity used by historical records
   * and analytics. Like the arrow controls, it changes only the local draft.
   * Native drag events are optional; touch and keyboard users retain the arrows.
   */
  const clearDrag = () => { setDraggedId(null); setDropTarget(null); };
  const dropField = (event, targetId) => {
    event.preventDefault();
    if (editing && !busy && draggedId && draggedId !== targetId) {
      setFields(old => {
        const from = old.findIndex(f => f.id === draggedId);
        const to = old.findIndex(f => f.id === targetId);
        if (from < 0 || to < 0) return old;
        const next = [...old];
        const [field] = next.splice(from, 1);
        next.splice(to, 0, field);
        return next;
      });
    }
    clearDrag();
  };
  // Pass the loaded revision to detect concurrent edits rather than overwrite them.
  const save = async () => {
    setBusy(true); setError("");
    try { const result = await saveCollectionForm(workspace, id, data.revision, fields); setData(result); setFields(result.fields); setEditing(false); setNotice("Collection form saved."); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const addAccount = async () => {
    setBusy(true); setError("");
    try { await createItem(workspace, { name: newAccount, categoryId: category }); setNewAccount(""); setNotice("Income account created. Select it from the linked account list."); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return <section className="space-y-4">
    <div><h2 className="section-heading">Collection Forms</h2><p className="page-description mt-2">Manage the collections recorded during parish services.</p></div>
    <div className="flex flex-wrap gap-2">{FORM_IDS.map((key,i) => <button key={key} disabled={editing || busy} className={id === key ? primary : button} onClick={() => setId(key)}>{titles[i]}</button>)}</div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="text-sm text-primary">{notice}</p>}
    {!data ? <div>{error ? <button className={button} onClick={() => setRetry(n => n+1)}>Retry</button> : "Loading collection form…"}</div> : <motion.div key={id} {...animation} className="surface-card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{titles[FORM_IDS.indexOf(id)]}</h3><div className="flex gap-2"><button className={button} onClick={() =>  { clearDrag(); setPreview(v => !v); }}>{preview ? "Back to fields" : "Preview form"}</button>{editable && !editing && <button className={primary} onClick={() => { setEditing(true); setPreview(false); setNotice(""); }}>{data.revision === 0 ? "Set up form" : "Edit fields"}</button>}</div></div>
      {data.revision === 0 && <p className="rounded-xl bg-secondary/40 p-3 text-sm">Choose the collections your church records and save this form. No default accounts will be created automatically.</p>}
      {!accountsLoading && !accountsError && unavailable.length > 0 && <p role="alert" className="rounded-xl bg-secondary/40 p-3 text-sm">Link these fields to an active income account or archive the fields you do not use: <strong>{unavailable.map(f => f.name).join(", ")}</strong>.</p>}
      {accountsError && <p role="alert" className="text-destructive text-sm">{accountsError}</p>}
      {/* Only the view wrapper animates; draft state stays in this editor. */}
      <motion.div key={preview ? "preview" : editing ? "edit" : "read"} {...animation}>
      {preview ? <CollectionFormPreview key={id} fields={fields} midweek={id === FORM_IDS[1]} onBack={() => setPreview(false)} /> : <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
        <div className="hidden md:grid grid-cols-[2fr_2fr_1fr] gap-4 bg-secondary/50 px-4 py-3 text-xs font-semibold text-muted-foreground">
          <span>Collection field</span><span>Linked income account</span><span>Status / actions</span>
        </div>
        {fields.map((f,i) => <motion.div layout={reducedMotion ? false : "position"} key={f.id}
          onDragOver={event => { if (editing && !busy && draggedId) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; setDropTarget(f.id); } }}
          onDrop={event => dropField(event, f.id)}
          className={`grid grid-cols-1 md:grid-cols-[2fr_2fr_1fr] gap-3 md:gap-4 items-center px-4 py-3 ${dropTarget === f.id && draggedId !== f.id ? "bg-primary/10 ring-1 ring-inset ring-primary" : ""} ${draggedId === f.id ? "opacity-50" : ""}`}>

          <div className="min-w-0">
            {editing ? <div className="flex items-center gap-2"><span draggable={!busy} title="Drag to reorder" aria-hidden="true" className="shrink-0 cursor-grab active:cursor-grabbing text-muted-foreground" onDragStart={event => { if (busy) { event.preventDefault(); return; } event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", f.id); setDraggedId(f.id); }} onDragEnd={clearDrag}><GripVertical size={20}/></span><input aria-label={`Field ${i+1} name`} className={input} value={f.name} disabled={busy} onChange={e => patch(f.id,{name:e.target.value})}/></div> : <p className="text-sm font-medium break-words">{f.name}</p>}
            {f.semanticKey === "offering" && <p className="text-xs text-muted-foreground mt-1">Primary collection · name and account can be changed</p>}
          </div>
          <div className="min-w-0">
            <span className="md:hidden text-xs text-muted-foreground">Linked income account</span>
            {editing ? <select aria-label={`Income account for ${f.name}`} className={input} value={f.accountItemId} disabled={busy || accountsLoading || !!accountsError} onChange={e => patch(f.id,{accountItemId:e.target.value})}><option value="">Select income account</option>{f.accountItemId && !items.some(a => a.id===f.accountItemId) && <option value={f.accountItemId}>Unavailable: {f.accountItemId}</option>}{items.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select> : <p className="text-sm break-words">{items.find(a => a.id === f.accountItemId)?.name || `Unavailable: ${f.accountItemId || "Not linked"}`}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-xs ${f.isActive ? "text-success" : "text-muted-foreground"}`}>{f.isActive ? "Active" : "Archived"}</span>
            {editing && <div className="flex flex-wrap gap-1"><button className={button} disabled={busy || i===0} onClick={() => move(i,-1)}>Up</button><button className={button} disabled={busy || i===fields.length-1} onClick={() => move(i,1)}>Down</button><button className={button} disabled={busy || f.semanticKey === "offering"} onClick={() => patch(f.id,{isActive:!f.isActive})}>{f.isActive ? "Archive" : "Restore"}</button></div>}
          </div>
        </motion.div>)}
      </div>}
      </motion.div>
      {editing && !preview && <><button className={button} disabled={busy || fields.length>=40} onClick={() => setFields(old => [...old,{id:crypto.randomUUID(),name:"",accountItemId:"",semanticKey:null,isActive:true}])}>+ Add collection field</button><button className={button} disabled={busy} onClick={() => { setFields(data.fields); }}>Reset unsaved changes</button><div className="border border-border rounded-xl p-3 space-y-2"><h4 className="font-medium text-sm">Create an income account if needed</h4><select className={input} value={category} onChange={e=>setCategory(e.target.value)} disabled={busy}><option value="">Select income category</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><input className={input} placeholder="Account name" value={newAccount} onChange={e=>setNewAccount(e.target.value)} disabled={busy}/><button className={button} disabled={busy || !category || !newAccount.trim()} onClick={addAccount}>Create account</button><p className="text-xs text-muted-foreground">Account creation is saved immediately, separately from form edits.</p></div></>}
      {editing && <div className="flex gap-2"><button className={primary} disabled={busy || accountsLoading || !!accountsError || unavailable.length > 0} onClick={save}>{busy ? "Saving…" : "Save changes"}</button><button className={button} disabled={busy} onClick={() => {setFields(data.fields);setEditing(false);setPreview(false);setError("");}}>Cancel</button></div>}
    </motion.div>}
  </section>;
}
