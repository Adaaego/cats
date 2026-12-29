/** Optional historical income and expense totals for comparative reports. */
import { useState } from "react";
import { Search, Pencil, CalendarDays } from "lucide-react";
import { useOrganization } from "../firebase/organizationContext";
import { formatCurrency, formatDisplayDate } from "../Lib/displayFormats";
import { ghanaToday, validBaselineDate, parseBaselineAmount, MAX_BASELINE_ITEMS } from "../Lib/toDateBalances";
import { useToDateBalances, useToDateAccountItems, saveToDateBalances } from "../Lib/toDateBalancesService";

const primary = "rounded-xl bg-primary text-primary-foreground px-4 py-2.5 text-sm font-semibold disabled:opacity-50";
const secondary = "rounded-xl border border-border px-4 py-2.5 text-sm font-medium hover:bg-muted disabled:opacity-50";
const field = "rounded-lg border border-border bg-card px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30";
const sum = (rows, type) => rows.filter(r => r.type === type).reduce((n, r) => n + r.amountCents, 0) / 100;

function BalanceSummary({ rows }) {
  return <div className="grid sm:grid-cols-2 gap-3">
    {["income", "expense"].map(type => <div key={type} className="rounded-xl border border-border bg-muted/40 p-4">
      <p className="text-sm text-muted-foreground">{type === "income" ? "Historical income" : "Historical expenditure"}</p>
      <p className={`mt-1 text-2xl financial-value ${type === "income" ? "text-success" : "text-destructive"}`}>{formatCurrency(sum(rows, type))}</p>
    </div>)}
  </div>;
}

export default function ToDateBalancesTab({ accounts }) {
  const workspace = useOrganization();
  const state = useToDateBalances(workspace);
  const { settings } = state;
  const canEdit = workspace.can("accounts.manage") && workspace.can("finance.edit");
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState("");
  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="section-heading">To-date balances</h2><p className="page-description mt-2">Bring forward income and expenditure totals from your church’s previous accounts.</p></div>
      {settings && canEdit && !editing && <button className={primary} onClick={() => { setEditing(settings); setNotice(""); }}>
        {settings.revision ? <span className="inline-flex items-center gap-2"><Pencil size={15}/>Edit settings</span> : "Set up to-date balances"}
      </button>}
    </div>
    {state.error ? <div role="alert" className="surface-card p-4 text-destructive">{state.error} <button className={secondary} onClick={state.retry}>Retry</button></div> :
      !settings ? <p className="text-muted-foreground text-sm">Loading historical balances…</p> :
      !editing && <div className="surface-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">{settings.enabled ? "To-date reporting is on" : "To-date reporting is off"}</h3><span className={`text-xs font-medium rounded-full px-3 py-1 ${settings.enabled ? "bg-success-soft text-success" : "bg-muted text-muted-foreground"}`}>{settings.enabled ? "Enabled" : "Disabled"}</span></div>
        {settings.revision > 0 ? <>
          <div className="flex items-center gap-3 text-sm"><CalendarDays size={19} className="text-primary shrink-0"/><div><p className="font-medium">Historical period</p><p className="text-muted-foreground">{formatDisplayDate(settings.startDate)} – {formatDisplayDate(settings.throughDate)}</p></div></div>
          <BalanceSummary rows={settings.balances}/>
          {!settings.enabled && <p className="text-sm text-muted-foreground">Your saved figures are retained. They will not appear in comparative reports until enabled.</p>}
          {settings.balances.length > 0 && <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-secondary"><tr><th className="p-3 text-left">Account</th><th className="p-3 text-left">Type</th><th className="p-3 text-right">Historical amount (GH₵)</th></tr></thead><tbody className="divide-y divide-border">{settings.balances.map(r => <tr key={r.accountItemId}><td className="p-3">{accounts.items.find(i => i.id === r.accountItemId)?.name || r.name}</td><td className="p-3">{r.type === "income" ? "Income" : "Expense"}</td><td className="p-3 text-right tabular-nums">{formatCurrency(r.amountCents / 100)}</td></tr>)}</tbody></table></div>}
        </> : <p className="text-sm text-muted-foreground">Optional. If your church has no previous totals to carry forward, leave this off.</p>}
        <p className="text-sm text-muted-foreground">Historical totals appear only in comparative reports. They do not change cash, assessments or recorded transactions.</p>
      </div>}
    {notice && <p role="status" className="rounded-xl bg-success-soft text-success p-3 text-sm">{notice}</p>}
    {editing && <Editor workspace={workspace} settings={editing} current={settings}
      accounts={accounts} canEdit={canEdit} onCancel={() => setEditing(null)}
      onSaved={() => { setEditing(null); setNotice("To-date balance settings saved."); }}/>}
  </section>;
}

function Editor({ workspace, settings, current, accounts, canEdit, onCancel, onSaved }) {
  const [enabled, setEnabled] = useState(settings.revision ? settings.enabled : true);
  const [startDate, setStartDate] = useState(settings.startDate);
  const [throughDate, setThroughDate] = useState(settings.throughDate);
  const [values, setValues] = useState(() => new Map(settings.balances.map(r => [r.accountItemId, (r.amountCents / 100).toFixed(2)])));
  const [type, setType] = useState("income");
  const [search, setSearch] = useState("");
  const [reason, setReason] = useState("");
  const [review, setReview] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Use the confirmed chart so an offline or partial list cannot accidentally
  // wipe balances. Removed accounts are included from the saved snapshot.
  const chart = useToDateAccountItems(workspace, enabled);
  const categories = new Map(accounts.categories.map(c => [c.id, c]));
  const items = new Map((chart.data || []).filter(i => ["income", "expense"].includes(i.type)).map(i => [i.id, i]));
  settings.balances.forEach(r => {
    if (!items.has(r.accountItemId)) items.set(r.accountItemId, { ...r, id: r.accountItemId, removed: true });
  });
  const stale = !current || current.revision !== settings.revision;
  const visible = [...items.values()].filter(i => i.type === type &&
    (i.name + " " + (categories.get(i.categoryId)?.name || "") + " " + (i.code || "")).toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => (categories.get(a.categoryId)?.name || "").localeCompare(categories.get(b.categoryId)?.name || "") || a.name.localeCompare(b.name));
  const reviewDraft = e => {
    e.preventDefault(); setError("");
    try {
      if (!canEdit || stale) throw new Error("Settings changed. Cancel and reopen the editor.");
      if (reason.trim().length < 3) throw new Error("Enter a reason for the change.");
      let balances = settings.balances;
      if (enabled) {
        if (!chart.data || chart.error) throw new Error("Confirm the chart of accounts before saving.");
        if (!validBaselineDate(startDate) || !validBaselineDate(throughDate) || startDate > throughDate || throughDate > ghanaToday()) {
          throw new Error("Choose a valid start date and last date included, not in the future.");
        }
        balances = [];
        for (const [id, value] of values) {
          const item = items.get(id);
          let cents;
          try { cents = parseBaselineAmount(value); }
          catch (err) { throw new Error((item?.name || id) + ": " + err.message); }
          if (!cents) continue;
          if (!item) throw new Error("The chart changed. Cancel and reopen the editor.");
          balances.push({ accountItemId: id, name: item.name, type: item.type, amountCents: cents });
        }
        if (balances.length > MAX_BASELINE_ITEMS) throw new Error("Enter up to 500 nonzero historical balances.");
      }
      setReview({ enabled, startDate, throughDate, balances, reason: reason.trim(), expectedRevision: settings.revision });
      setConfirmed(false);
    } catch (err) { setError(err.message); }
  };
  const save = async () => {
    if (busy || !review || stale || !canEdit || (review.enabled && (!confirmed || !chart.data || chart.error))) return;
    setBusy(true); setError("");
    try {
      await saveToDateBalances(workspace, { ...review, confirmed,
        balances: review.balances.map(({ accountItemId, amountCents }) => ({ accountItemId, amountCents })) });
      onSaved();
    } catch (err) { setError(err.message || "Unable to save historical balances."); }
    finally { setBusy(false); }
  };
  return <form onSubmit={reviewDraft} className="surface-card p-5 space-y-5">
    <h3 className="section-heading">{review ? "Review historical balances" : "Historical balance settings"}</h3>
    {stale && <p role="alert" className="text-destructive text-sm">Settings changed or are unavailable. Cancel and reopen the editor.</p>}
    {review ? <>
      <p className="text-sm">{review.enabled ? "Enable to-date reporting" : "Disable to-date reporting and retain saved figures"}</p>
      {review.enabled && <>
        <p className="text-sm font-medium">{formatDisplayDate(review.startDate)} – {formatDisplayDate(review.throughDate)}</p>
        <BalanceSummary rows={review.balances}/>
        <label className="flex items-start gap-3 rounded-xl border border-border p-4 text-sm cursor-pointer">
          <input type="checkbox" className="mt-1 accent-primary" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)}/>
          <span>These figures cover the entire historical period, including any transactions already recorded in EMBLE through the last date included. Only later transactions should be added to them.</span>
        </label>
      </>}
      <div><p className="text-sm font-medium">Reason for change</p><p className="text-sm text-muted-foreground mt-1 break-words">{review.reason}</p></div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={busy || stale || !canEdit || (review.enabled && (!confirmed || !chart.data || !!chart.error))} onClick={save}>{busy ? "Saving…" : "Save balances"}</button>
        <button type="button" className={secondary} disabled={busy} onClick={() => {setReview(null); setError("");}}>Back</button>
      </div>
    </> : <>
      <label className="flex items-center gap-3 text-sm font-medium"><input type="checkbox" className="accent-primary" checked={enabled} onChange={e => setEnabled(e.target.checked)}/>Enable to-date reporting</label>
      {enabled && <>
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1 text-sm font-medium">Historical start date<input className={field} type="date" min="1900-01-01" max={throughDate || ghanaToday()} value={startDate} onChange={e => setStartDate(e.target.value)} required/></label>
          <label className="flex flex-col gap-1 text-sm font-medium">Last date included<input className={field} type="date" min={startDate || "1900-01-01"} max={ghanaToday()} value={throughDate} onChange={e => setThroughDate(e.target.value)} required/></label>
        </div>
        <p className="text-sm text-muted-foreground">Enter the total for each account from the start date through the last date included. Leave accounts with no historical amount blank. Earlier corrections require updating these totals.</p>
        {chart.error ? <p role="alert" className="text-destructive text-sm">{chart.error} <button className={secondary} type="button" onClick={chart.retry}>Retry</button></p> : !chart.data ? <p className="text-sm text-muted-foreground">Confirming chart of accounts…</p> : <>
          <div className="flex flex-wrap gap-3 items-center">
            <div className="flex gap-2">{["income", "expense"].map(t => <button key={t} type="button" aria-pressed={type === t} className={type === t ? primary : secondary} onClick={() => {setType(t); setSearch("");}}>{t === "income" ? "Income" : "Expenses"}</button>)}</div>
            <div className="relative flex-1 min-w-[180px]"><Search size={16} className="absolute left-3 top-3 text-muted-foreground"/><input aria-label="Search historical accounts" className={`w-full pl-9 ${field}`} placeholder="Search accounts" value={search} onChange={e => setSearch(e.target.value)}/></div>
          </div>
          <div className="rounded-xl border border-border divide-y divide-border">
            <div className="flex items-center justify-between gap-3 bg-secondary p-3 rounded-t-xl text-sm font-medium"><span>Account</span><span>Historical total (GH₵)</span></div>
            {visible.map(item => <div key={item.id} className="flex items-center gap-3 p-3 sm:p-4">
              <div className="flex-1 min-w-0"><p className="text-sm font-medium break-words">{item.name}</p><p className="text-xs text-muted-foreground">{categories.get(item.categoryId)?.name || item.code}{item.removed ? " · No longer in chart" : item.isActive === false || categories.get(item.categoryId)?.isActive === false ? " · Archived" : ""}</p></div>
              {item.removed ? <div className="text-right"><p className="text-sm tabular-nums">{values.get(item.id) || "0.00"}</p><button type="button" className="text-xs text-primary underline" onClick={() => setValues(old => new Map(old).set(item.id, ""))}>Clear balance</button></div> :
                <input aria-label={item.name + " historical amount"} className={`w-32 sm:w-44 text-right tabular-nums ${field}`} inputMode="decimal" placeholder="0.00" value={values.get(item.id) || ""} onChange={e => setValues(old => new Map(old).set(item.id, e.target.value))}/>}
            </div>)}
            {!visible.length && <p className="p-5 text-sm text-muted-foreground text-center">No matching accounts.</p>}
          </div>
        </>}
      </>}
      <label className="flex flex-col gap-1 text-sm font-medium">Reason for change<textarea className={field} rows={2} maxLength={500} required value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Bringing forward approved accounts"/></label>
      <div className="flex gap-2"><button type="submit" className={primary} disabled={stale || !canEdit || (enabled && !chart.data) || (!enabled && !settings.enabled)}>Review and save</button><button type="button" className={secondary} onClick={onCancel}>Cancel</button></div>
    </>}
    {error && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">{error}</p>}
  </form>;
}
