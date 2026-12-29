/**
 * Parish chart editor. Existing account IDs and historical transactions are
 * preserved; starter accounts are optional choices rather than required defaults.
 */
import ToDateBalancesTab from "./ToDateBalancesTab";
import ReportingPeriodsTab from "./ReportingPeriodsTab";
import AttendanceConfigurationTab from "./AttendanceConfigurationTab";
import AssessmentConfigurationTab from "./AssessmentConfigurationTab";
import { motion, useReducedMotion } from "motion/react";
import ServiceHistoryTab from "./ServiceHistoryTab";
import CollectionFormsTab from "./CollectionFormsTab";
import { useOrganization } from "../firebase/organizationContext";
import { useEffect, useState } from 'react';
import { ListTree, Plus, Search, ChevronDown, ChevronRight, Pencil, Archive, RotateCcw } from 'lucide-react';
import { addStarterAccounts, subscribeToAccounts, createCategory, createItem, renameCategory, renameItem, archiveCategory, archiveItem, restoreCategory, restoreItem } from '../Lib/accountService';
import { STARTER_ACCOUNTS } from '../Lib/accountConfiguration';

const field = 'w-full h-11 px-3 rounded-xl border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/20';
const primary = 'px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50';
const secondary = 'px-3 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted disabled:opacity-50';

export default function ChartOfAccountsTab() {
  // The dashboard remounts when the authenticated workspace changes.
  const workspace = useOrganization();
  const reducedMotion = useReducedMotion();
  // Animate the visible panel without resetting account filters or editor state.
  const panelAnimation = { initial: reducedMotion ? false : { opacity: 0, y: 5 }, animate: { opacity: 1, y: 0 }, transition: { duration: reducedMotion ? 0 : 0.18 } };
  const [tab, setTab] = useState("accounts");
  const [accounts, setAccounts] = useState({ categories: [], items: [] });
  const [type, setType] = useState('income');
  const [status, setStatus] = useState('active');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState({});
  const [starterOpen, setStarterOpen] = useState(false);
  const [selectedStarters, setSelectedStarters] = useState([]);
  const [editor, setEditor] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [confirmationError, setConfirmationError] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);

  // Subscribe without modifying any accounts.
  useEffect(() => {
    let cancelled = false;
    let stop;
    setLoading(true);
    setLoadError('');
    const fail = err => { if (!cancelled) { setLoadError(err.message || 'Unable to load accounts.'); setLoading(false); } };
    Promise.resolve().then(() => {
      if (cancelled) return;
      stop = subscribeToAccounts(workspace, data => {
        if (!cancelled) { setAccounts(data); setLoading(false); }
      }, fail);
    }).catch(fail);
    return () => { cancelled = true; stop?.(); };
  }, [retry]);

  // A separate, opt-in list keeps the church in control of its chart.
  const saveStarters = async () => {
    if (busy || !selectedStarters.length || !workspace.can("accounts.manage")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await addStarterAccounts(workspace, type, selectedStarters);
      setStarterOpen(false); setSelectedStarters([]);
      setNotice(`${result.added} account(s) added. ${result.skipped ? result.skipped + " already exist or belong to an archived or renamed category; unchanged." : ""}`.trim());
    } catch (err) { setError(err.message || "Unable to add selected accounts."); }
    finally { setBusy(false); }
  };

  const openEditor = (kind, record = null, categoryId = null) => {
    if (!workspace.can("accounts.manage")) return;
    setEditor({ kind, record, categoryId, type });
    setName(record?.name || ''); setError(''); setNotice('');
  };
  const save = async event => {
    event.preventDefault();
    if (!workspace.can("accounts.manage") || busy || !editor || !name.trim()) return;
    setBusy(true); setError('');
    try {
      if (editor.kind === 'category') {
        if (editor.record) await renameCategory(workspace, editor.record.id, name);
        else { const id = await createCategory(workspace, { name, type: editor.type }); setExpanded(prev => ({ ...prev, [id]: true })); }
      } else {
        if (editor.record) await renameItem(workspace, editor.record.id, name);
        else await createItem(workspace, { name, categoryId: editor.categoryId });
        setExpanded(prev => ({ ...prev, [editor.categoryId]: true }));
      }
      setEditor(null); setNotice('Account saved successfully.');
    } catch (err) { setError(err.message || 'Unable to save account.'); }
    finally { setBusy(false); }
  };
  const toggleActive = (record, kind) => {
    if (!workspace.can("accounts.manage") || busy || editor) return;
    setConfirmationError('');
    setConfirmation({ record, kind });
  };

  // Keep the existing account service responsible for archive and restore writes.
  // The dialog only confirms intent and keeps errors visible for retry.
  const confirmToggle = async () => {
    if (!workspace.can("accounts.manage") || busy || !confirmation) return;
    const { record, kind } = confirmation;
    setConfirmationError('');
    setBusy(true); setError(''); setNotice('');
    try {
      const fn = kind === 'category' ? (record.isActive ? archiveCategory : restoreCategory) : (record.isActive ? archiveItem : restoreItem);
      await fn(workspace, record.id); setConfirmation(null); setNotice(`${record.name} ${record.isActive ? 'archived' : 'restored'}.`);
    } catch (err) { setConfirmationError(err.message || 'Unable to update account.'); }
    finally { setBusy(false); }
  };

  // Native dialog provides modal focus containment and Escape handling.
  useEffect(() => {
    if (!confirmation) return;
    const dialog = document.getElementById('account-confirmation');
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, [confirmation]);

  const term = search.trim().toLowerCase();
  const matches = row => `${row.name} ${row.code || ''}`.toLowerCase().includes(term);
  const statusMatches = active => status === 'all' || (status === 'active' ? active : !active);
  const groups = accounts.categories.filter(c => c.type === type).map(category => {
    const children = accounts.items.filter(i => i.categoryId === category.id && i.type === type);
    const visible = children.filter(i => statusMatches(category.isActive && i.isActive) && (matches(category) || matches(i)));
    return { category, children, visible };
  }).filter(({ category, visible }) => visible.length || (statusMatches(category.isActive) && matches(category)));
  const actions = (record, kind, categoryId) => <div className="flex gap-1 shrink-0">
    <button type="button" disabled={!workspace.can("accounts.manage") || busy || !!editor || !!confirmation || starterOpen} className={secondary} title={`Rename ${record.name}`} aria-label={`Rename ${record.name}`} onClick={() => openEditor(kind, record, categoryId)}><span className="flex items-center gap-1.5"><Pencil size={14}/> Edit name</span></button>
    <button type="button" disabled={!workspace.can("accounts.manage") || busy || !!editor || !!confirmation || starterOpen} className={secondary} title={record.isActive ? 'Archive' : 'Restore'} aria-label={`${record.isActive ? 'Archive' : 'Restore'} ${record.name}`} onClick={() => toggleActive(record, kind)}><span className="flex items-center gap-1.5">{record.isActive ? <Archive size={14}/> : <RotateCcw size={14}/>} {record.isActive ? "Archive" : "Restore"}</span></button>
  </div>;

  return <div className="page-container animate-page-enter space-y-6">
    <div><p className="eyebrow text-primary mb-2">Parish settings</p><h1 className="page-heading">Configuration</h1><p className="page-description mt-2">Manage your parish's accounting structure and recording preferences.</p></div>
    <div className="flex gap-4 overflow-x-auto border-b border-border" role="tablist" aria-label="Configuration">
      {[["accounts", "Chart of Accounts"], ["assessments", "Assessments"], ["to-date", "To-date balances"], ["collections", "Collection Forms"], ["history", "Service History"], ["attendance", "Attendance"], ["reporting", "Reporting Periods"]].map(([id, label]) => <button key={id} type="button" role="tab" id={`${id}-tab`} aria-selected={tab === id} aria-controls={`${id}-panel`} disabled={busy || !!editor || !!confirmation || starterOpen} onClick={() => setTab(id)} className={`shrink-0 border-b-2 px-2 py-3 text-sm font-semibold ${tab === id ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>{label}</button>)}
    </div>
    {tab === "assessments" && <motion.div {...panelAnimation} id="assessments-panel" role="tabpanel" aria-labelledby="assessments-tab"><AssessmentConfigurationTab accounts={accounts} accountsLoading={loading} accountsError={loadError}/></motion.div>}
    {tab === "to-date" && <motion.div {...panelAnimation} id="to-date-panel" role="tabpanel" aria-labelledby="to-date-tab"><ToDateBalancesTab accounts={accounts}/></motion.div>}
    {tab === "collections" && <motion.div {...panelAnimation} id="collections-panel" role="tabpanel" aria-labelledby="collections-tab"><CollectionFormsTab accounts={accounts} accountsLoading={loading} accountsError={loadError}/></motion.div>}
    {tab === "attendance" && <motion.div {...panelAnimation} id="attendance-panel" role="tabpanel" aria-labelledby="attendance-tab"><AttendanceConfigurationTab/></motion.div>}
    {tab === "reporting" && <motion.div {...panelAnimation} id="reporting-panel" role="tabpanel" aria-labelledby="reporting-tab"><ReportingPeriodsTab/></motion.div>}
    {tab === "history" && <motion.div {...panelAnimation} id="history-panel" role="tabpanel" aria-labelledby="history-tab"><ServiceHistoryTab/></motion.div>}
    <motion.div initial={false} animate={tab === "accounts" ? { opacity: 1, y: 0 } : { opacity: 0, y: reducedMotion ? 0 : 5 }} transition={panelAnimation.transition} hidden={tab !== "accounts"} id="accounts-panel" role="tabpanel" aria-labelledby="accounts-tab" className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div><h2 className="section-heading">Chart of Accounts</h2><p className="page-description mt-2">Manage the categories and items used across budgets and financial entries.</p></div>
      <div className="flex flex-wrap items-center gap-2"><button className={secondary} disabled={!workspace.can("accounts.manage") || busy || loading || !!loadError || !!editor || !!confirmation || starterOpen} onClick={() => { setStarterOpen(true); setSelectedStarters([]); setError(""); setNotice(""); }}>Suggested accounts</button><button className={primary} disabled={!workspace.can("accounts.manage") || busy || loading || !!loadError || !!editor || !!confirmation || starterOpen} onClick={() => openEditor('category')}><span className="flex items-center gap-2"><Plus size={16}/> Add Category</span></button></div>
    </div>
    <div className="surface-card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap gap-2" aria-label="Account type">{['income','expense'].map(value => <button key={value} disabled={busy || !!editor || !!confirmation || starterOpen} aria-pressed={type === value} onClick={() => {setType(value); setNotice(''); setError('');}} className={type === value ? primary : secondary}>{value === 'income' ? 'Income' : 'Expenses'}</button>)}</div>
      <div className="grid sm:grid-cols-[1fr_180px] gap-3"><div className="relative"><Search size={16} className="absolute left-3 top-3.5 text-muted-foreground"/><input aria-label="Search accounts" className={`${field} pl-9`} placeholder="Search names or accounting codes" value={search} onChange={e => setSearch(e.target.value)}/></div><select aria-label="Account status" className={field} value={status} onChange={e => setStatus(e.target.value)}><option value="active">Active</option><option value="archived">Archived</option><option value="all">All accounts</option></select></div>
    </div>
    {loadError && <div role="alert" className="surface-card p-4 text-destructive">{loadError} <button className={secondary} onClick={() => setRetry(n => n+1)}>Retry</button></div>}
    {notice && <p role="status" className="rounded-xl bg-success-soft text-success p-3 text-sm">{notice}</p>}
    {error && <p role="alert" className="rounded-xl bg-destructive-soft text-destructive p-3 text-sm">{error}</p>}
    {starterOpen && <section className="surface-card p-5 space-y-4" aria-label="Suggested accounts">
      <div><h3 className="section-heading">Suggested {type === "income" ? "income" : "expense"} accounts</h3><p className="text-sm text-muted-foreground mt-1">Optional. Select only the accounts your church uses. You can also create your own.</p></div>
      <div className="grid gap-2 sm:grid-cols-2">{STARTER_ACCOUNTS[type].map(choice => <label key={choice.name} className="flex items-start gap-3 rounded-xl border border-border p-3 cursor-pointer">
        <input type="checkbox" className="mt-1 accent-primary" checked={selectedStarters.includes(choice.name)} disabled={busy} onChange={e => setSelectedStarters(prev => e.target.checked ? [...prev, choice.name] : prev.filter(name => name !== choice.name))}/>
        <span><span className="block text-sm font-semibold">{choice.name}</span><span className="text-xs text-muted-foreground">{choice.category}</span></span>
      </label>)}</div>
      <div className="flex flex-wrap gap-2"><button type="button" className={primary} disabled={busy || !selectedStarters.length} onClick={saveStarters}>{busy ? "Adding…" : `Add selected (${selectedStarters.length})`}</button><button type="button" className={secondary} disabled={busy} onClick={() => { setStarterOpen(false); setSelectedStarters([]); setError(""); }}>Cancel</button></div>
    </section>}
    {editor && <form onSubmit={save} className="surface-card p-5 space-y-3"><h2 className="section-heading">{editor.record ? 'Rename' : 'Add'} {editor.kind}</h2><label htmlFor="account-name" className="text-sm font-semibold">Name</label><input id="account-name" autoFocus className={field} value={name} disabled={busy} onChange={e => setName(e.target.value)} required/>{editor.record && <p className="text-xs text-muted-foreground">Existing transaction labels and accounting codes will not change.</p>}<div className="flex gap-2"><button type="submit" className={primary} disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className={secondary} disabled={busy} onClick={() => {setEditor(null);setError('');}}>Cancel</button></div></form>}
    {loading ? <p className="text-sm text-muted-foreground">Loading accounts…</p> : !loadError && (groups.length ? groups.map(({category, children, visible}) => {
      const open = (expanded[category.id] ?? true) || !!term || status === 'archived';
      return <section key={category.id} className="surface-card overflow-hidden"><div className="flex flex-wrap items-center gap-3 p-4"><button type="button" className="flex flex-1 min-w-0 items-center gap-3 text-left" aria-expanded={open} onClick={() => setExpanded(prev => ({...prev,[category.id]: !(prev[category.id] ?? true)}))}>{open ? <ChevronDown size={18}/> : <ChevronRight size={18}/>}<ListTree size={19} className="text-primary shrink-0"/><span className="min-w-0"><span className="block font-semibold break-words">{category.name}</span><span className="text-xs text-muted-foreground">{children.length} {children.length === 1 ? 'item' : 'items'}{!category.isActive ? ' · Archived' : ''}</span></span></button>{actions(category,'category')}{category.isActive && <button className={secondary} disabled={!workspace.can("accounts.manage") || busy || !!editor || !!confirmation || starterOpen} onClick={() => openEditor('item',null,category.id)}>+ Add Item</button>}</div>{open && <div className="border-t border-border divide-y divide-border">{visible.length ? visible.map(item => <div key={item.id} className="flex items-center gap-3 px-4 sm:px-8 py-3"><div className="flex-1 min-w-0"><p className="text-sm font-medium break-words">{item.name}</p><p className="text-xs text-muted-foreground break-all">{!item.isActive ? 'Archived' : !category.isActive ? 'Category archived' : 'Active'}</p></div>{actions(item,'item',category.id)}</div>) : <p className="p-4 text-sm text-muted-foreground">No matching items.</p>}</div>}</section>;
    }) : <div className="surface-card p-8 text-center text-sm text-muted-foreground">{term || status !== "active" ? "No matching accounts." : "No active accounts yet. Add a category or choose suggested accounts."}</div>)}
    <p className="text-xs text-muted-foreground">Archived accounts are hidden from new entries. Historical transactions remain available in reports.</p>
    </motion.div>
    {confirmation && <dialog id="account-confirmation" aria-labelledby="account-confirmation-title" className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-card p-5 text-foreground shadow-xl backdrop:bg-black/40" onCancel={event => { event.preventDefault(); if (!busy) setConfirmation(null); }}>
      <div className="space-y-4">
        <div className="flex items-center gap-3"><span className="rounded-xl bg-muted p-3 text-primary">{confirmation.record.isActive ? <Archive size={22}/> : <RotateCcw size={22}/>}</span><h2 id="account-confirmation-title" className="section-heading">{confirmation.record.isActive ? 'Archive' : 'Restore'} {confirmation.kind}?</h2></div>
        <p className="text-sm">{confirmation.record.isActive ? 'Archive' : 'Restore'} <strong>{confirmation.record.name}</strong>?</p>
        <p className="text-sm text-muted-foreground">{confirmation.record.isActive ? (confirmation.kind === 'category' ? 'This category and its items will be hidden from entry forms until restored. Historical transactions are retained.' : 'This item will be hidden from entry forms. Historical transactions are retained.') : 'This account can be used again when active, subject to its category status.'}</p>
        {confirmationError && <p role="alert" className="text-sm text-destructive">{confirmationError}</p>}
        <div className="flex justify-end gap-2"><button type="button" autoFocus className={secondary} disabled={busy} onClick={() => setConfirmation(null)}>Cancel</button><button type="button" className={primary} disabled={busy} onClick={confirmToggle}>{busy ? 'Saving…' : confirmation.record.isActive ? 'Archive' : 'Restore'}</button></div>
      </div>
    </dialog>}
  </div>;
}
