import { useEffect, useState, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { GripVertical, ChevronUp, ChevronDown } from 'lucide-react';
import { useOrganization } from '../firebase/organizationContext';
import { loadServiceHistory, saveServiceHistory } from '../Lib/serviceHistoryService';
import { resolveColumns, historyHeaders, DEFAULT_COLUMNS } from '../Lib/serviceHistoryColumns';

export default function ServiceHistoryTab() {
  const workspace = useOrganization();
  const reduced = useReducedMotion();
  const canEdit = workspace.can('accounts.manage');
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState([]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const drag = useRef(null);
  useEffect(() => {
    let active = true;
    setSaved(null); setError('');
    loadServiceHistory(workspace).then(data => { if (active) { setSaved(data); setDraft(data.columns); } }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [workspace.organization?.id, retry]);
  // Both input methods move the same IDs; names and account mappings are untouched.
  function move(from, to) {
    if (!editing || busy || from < 0 || to < 0 || from === to) return;
    setDraft(old => { if (from >= old.length || to >= old.length) return old; const next = [...old]; next.splice(to, 0, next.splice(from, 1)[0]); return next; });
  }
  async function save() {
    if (!canEdit || busy) return;
    setBusy(true); setError('');
    try { const next = await saveServiceHistory(workspace, saved.revision, draft); setSaved({...saved, ...next}); setEditing(false); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  if (!saved) return <div className="p-5 text-sm">{error || 'Loading service history settings…'} {error && <button onClick={() => setRetry(n => n + 1)} className="underline">Retry</button>}</div>;
  const columns = resolveColumns(draft, saved.options);
  // Archived fields can remain selected for historical reporting, but their
  // successors have different IDs and will not populate those columns.
  const archivedColumns = columns.filter(column =>
    saved.options.find(field => field.id === column.id)?.isActive === false
  );
  const unavailableColumns = columns.filter(column =>
    !saved.options.some(field => field.id === column.id)
  );
  const button = 'rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-40';
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-lg font-semibold">Service History</h3><p className="text-sm text-muted-foreground">Choose up to three additional collection columns. Totals always include every collection.</p></div>{canEdit && !editing && <button className={button} onClick={() => setEditing(true)}>Edit columns</button>}</div>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {archivedColumns.length > 0 && <div className="rounded-lg border border-border bg-secondary/30 p-3 text-sm">
      <p className="font-semibold">Archived collection columns: {archivedColumns.map(column => column.name).join(', ')}</p>
      <p className="mt-1 text-muted-foreground">These columns show only records made using the archived fields. To show a replacement collection, edit columns, deselect the archived field and select its replacement. Saved collections and totals are not changed.</p>
    </div>}
    {unavailableColumns.length > 0 && <div className="rounded-lg border border-border p-3 text-sm">
      <p className="font-semibold">Some selected fields are no longer available</p>
      <p className="mt-1 text-muted-foreground">Edit columns and remove the unavailable fields before saving.</p>
      {editing && <button type="button" className={button + ' mt-2'} disabled={busy} onClick={() => setDraft(old => old.filter(id => !unavailableColumns.some(column => column.id === id)))}>Remove unavailable columns</button>}
    </div>}
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-xl border border-border bg-card p-4 space-y-3"><h4 className="font-semibold">Available collections</h4>{saved.options.map(f => <label key={f.id} className="flex items-center gap-3 text-sm"><input type="checkbox" checked={draft.includes(f.id)} disabled={!editing || busy || (!draft.includes(f.id) && draft.length >= 3)} onChange={e => setDraft(old => e.target.checked ? [...old, f.id] : old.filter(id => id !== f.id))}/><span>{f.name}{!f.isActive && ' (Archived)'}</span></label>)}</div>
      <div className="rounded-xl border border-border bg-card p-4 space-y-3"><h4 className="font-semibold">Column order · {draft.length}/3</h4>{columns.map((f,i) => <motion.div layout={!reduced} key={f.id} onDragOver={e => { if (editing && !busy) e.preventDefault(); }} onDrop={e => { e.preventDefault(); if (drag.current !== null) move(draft.indexOf(drag.current), i); drag.current = null; }} className="flex items-center gap-2 rounded-lg border border-border p-2"><span draggable={editing && !busy} onDragStart={e => { drag.current = f.id; e.dataTransfer.setData('text/plain', f.id); }} onDragEnd={() => { drag.current = null; }} className={editing ? 'cursor-grab' : ''}><GripVertical size={16}/></span><span className="flex-1 text-sm">{f.name}</span>{editing && <><button type="button" aria-label={`Move ${f.name} up`} disabled={busy || i===0} onClick={() => move(i,i-1)} className={button}><ChevronUp size={14}/></button><button type="button" aria-label={`Move ${f.name} down`} disabled={busy || i===draft.length-1} onClick={() => move(i,i+1)} className={button}><ChevronDown size={14}/></button></>}</motion.div>)}{!columns.length && <p className="text-sm text-muted-foreground">No additional columns selected.</p>}</div>
    </div>
    <div className="rounded-xl border border-border bg-card p-4"><h4 className="font-semibold mb-3">Table preview</h4><div className="overflow-x-auto"><table className="w-full text-sm whitespace-nowrap"><thead><tr className="bg-primary/10">{historyHeaders(columns).map((name,i) => <th key={i} className="p-3 text-left">{name}</th>)}</tr></thead><tbody><tr>{['13 Dec 2026','Sunday','30','29','2,550.00',...columns.map(()=>'—'),'59','5,856.00'].map((v,i)=><td key={i} className="p-3">{v}</td>)}</tr></tbody></table></div><p className="text-xs text-muted-foreground mt-2">Illustrative record only.</p></div>
    {editing && <div className="flex flex-wrap justify-end gap-2"><button className={button} disabled={busy} onClick={() => setDraft(DEFAULT_COLUMNS.filter(id => saved.options.some(f => f.id === id)))}>Restore defaults</button><button className={button} disabled={busy} onClick={() => {setDraft(saved.columns);setEditing(false);setError('');}}>Cancel</button><button className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm disabled:opacity-40" disabled={busy} onClick={save}>{busy?'Saving…':'Save configuration'}</button></div>}
  </div>;
}
