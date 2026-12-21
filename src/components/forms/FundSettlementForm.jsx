import { useEffect, useState } from "react";
import { ArrowLeft, ArrowDownLeft, ArrowUpRight, CheckCircle2 } from "lucide-react";
import { onSnapshot } from "firebase/firestore";
import { useOrganization } from "../../firebase/organizationContext";
import { useAuth } from "../../firebase/authContext";
import { createWorkspaceScope } from "../../Lib/firestoreScope";
import { loadOpenFunds, remainingFunds, useFundOperation } from "../../Lib/outstandingFundsService";
import { money, today } from "../../Lib/obligationService";
import { parseAllocationCents, transactionSplitPayload } from "../../Lib/serviceWallets";
import WalletAllocationField from "./WalletAllocationField";

const field = "block w-full min-w-0 max-w-full rounded-lg border border-border bg-card px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30";

export default function FundSettlementForm({ direction, initialId = "", onBack }) {
  const workspace = useOrganization();
  const { authUser, userProfile } = useAuth();
  const actor = userProfile?.displayName || authUser?.displayName || authUser?.email || "";
  const pay = direction === "pay";
  const [rows, setRows] = useState([]);
  const [caseId, setCaseId] = useState(initialId);
  const [wallets, setWallets] = useState([]);
  const [walletId, setWalletId] = useState("");
  const [splits, setSplits] = useState([]);
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [approvedBy, setApprovedBy] = useState(actor);
  const [paidBy, setPaidBy] = useState(actor);
  const [loading, setLoading] = useState(true);
  const [walletReady, setWalletReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [walletError, setWalletError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [retry, setRetry] = useState(0);
  const run = useFundOperation(workspace);
  const selected = rows.find(row => row.id === caseId);
  const remaining = selected ? remainingFunds(selected) : 0;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    loadOpenFunds(workspace, direction).then(data => {
      if (active) { setRows(data); setLoading(false); }
    }).catch(err => {
      if (active) { setLoadError(err.message); setLoading(false); }
    });
    return () => { active = false; };
  }, [workspace.organizationId, direction, retry]);

  useEffect(() => onSnapshot(createWorkspaceScope(workspace).collection("wallets"), snap => {
    setWallets(snap.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => a.name.localeCompare(b.name)));
    setWalletError(""); setWalletReady(true);
  }, err => { setWalletError(err.message); setWalletReady(false); }), [workspace.organizationId]);

  async function submit(event) {
    event.preventDefault();
    if (busy || saved || !workspace.can("finance.create")) return;
    setError("");
    const value = parseAllocationCents(amount);
    if (!selected || !value || value > Math.round(remaining * 100) || date < selected.date || date > today() ||
      !wallets.some(w => w.id === walletId) || (pay && (!approvedBy.trim() || !paidBy.trim()))) {
      setError("Check the selected record, settlement date, amount and wallet.");
      return;
    }
    setBusy(true);
    try {
      await run({ action: direction, caseId, date, amount: value / 100, walletId,
        ...(pay ? { approvedBy: approvedBy.trim(), paidBy: paidBy.trim() } : {}),
        ...transactionSplitPayload(value / 100, walletId, splits, wallets) });
      setSaved(true);
    } catch (err) { setError(err.message || "Unable to save settlement."); }
    finally { setBusy(false); }
  }

  const Icon = pay ? ArrowUpRight : ArrowDownLeft;
  return <div className="mx-auto w-full max-w-3xl min-w-0 space-y-5 animate-page-enter">
    <button type="button" onClick={onBack} disabled={busy} className="inline-flex items-center gap-2 text-sm font-semibold text-primary"><ArrowLeft size={16}/> Back</button>
    <div className="flex items-center justify-between gap-3">
      <div><h2 className="page-heading">{pay ? "Record obligation payment" : "Record pledge receipt"}</h2>
        <p className="page-description mt-1">{pay ? "Record money actually paid against an existing obligation." : "Record money actually received against an existing pledge."}</p></div>
      <div className={`icon-container shrink-0 ${pay ? "bg-destructive-soft text-destructive" : "bg-success-soft text-success"}`}><Icon size={22}/></div>
    </div>
    {saved ? <section className="surface-card p-6 space-y-4">
      <p role="status" className="flex items-center gap-2 text-success font-semibold"><CheckCircle2 size={20}/> Settlement recorded successfully.</p>
      <button type="button" onClick={onBack} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold">Done</button>
    </section> : <form onSubmit={submit} className="surface-card p-5 sm:p-8 space-y-5">
      <label className="block space-y-2 text-sm font-semibold">{pay ? "Outstanding obligation" : "Outstanding pledge"}
        <select className={field} required value={caseId} disabled={loading || busy || !!loadError}
          onChange={e => {setCaseId(e.target.value); setAmount(""); setSplits([]); setError("");}}>
          <option value="">{loading ? "Loading…" : "Select a record"}</option>
          {rows.map(row => <option key={row.id} value={row.id}>{row.description} · {row.person} · GHS {money(remainingFunds(row))}</option>)}
        </select>
      </label>
      {loadError && <div role="alert" className="text-sm text-destructive">{loadError} <button type="button" className="underline" onClick={() => setRetry(n => n + 1)}>Retry</button></div>}
      {!loading && !loadError && !rows.length && <p className="text-sm text-muted-foreground">No outstanding {pay ? "obligations" : "pledges"}.</p>}
      {!loading && !loadError && initialId && !selected && caseId === initialId && <p className="text-sm text-muted-foreground">This record may already have been settled. Select another open record.</p>}
      {selected && <div className="rounded-xl border border-border bg-secondary/30 p-4 space-y-2">
        <p className="text-sm font-semibold break-words">{selected.description} · {selected.person}</p>
        <p className="text-xs text-muted-foreground">{selected.account}</p>
        <div className="grid grid-cols-2 gap-4">
          <div><p className="text-xs text-muted-foreground">Outstanding</p><p className="financial-value text-lg">GHS {money(remaining)}</p></div>
          <div><p className="text-xs text-muted-foreground">Remaining after settlement</p><p className="financial-value text-lg">GHS {money(Math.max(0, remaining - (Number(amount) || 0)))}</p></div>
        </div>
        <button type="button" disabled={busy} className="text-sm font-semibold text-primary" onClick={() => setAmount(remaining.toFixed(2))}>Settle full balance</button>
      </div>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="min-w-0 space-y-1 text-sm font-semibold">Settlement date<input className={field} type="date" required min={selected?.date} max={today()} value={date} disabled={busy} onChange={e => setDate(e.target.value)}/></label>
        <label className="min-w-0 space-y-1 text-sm font-semibold">{pay ? "Amount paid" : "Amount received"} (GHS)<input className={field} type="number" inputMode="decimal" min="0.01" step="0.01" required placeholder="0.00" value={amount} disabled={busy} onChange={e => setAmount(e.target.value)}/></label>
        <label className="min-w-0 space-y-1 text-sm font-semibold">{pay ? "Source wallet" : "Destination wallet"}<select className={field} required disabled={busy || !walletReady} value={walletId} onChange={e => {setWalletId(e.target.value); setSplits([]);}}><option value="">Select wallet</option>{wallets.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
        {pay && <label className="min-w-0 space-y-1 text-sm font-semibold">Paid by<input className={field} required maxLength={200} disabled={busy} value={paidBy} onChange={e => setPaidBy(e.target.value)}/></label>}
        {pay && <label className="min-w-0 space-y-1 text-sm font-semibold">Approved by<input className={field} required maxLength={200} disabled={busy} value={approvedBy} onChange={e => setApprovedBy(e.target.value)}/></label>}
      </div>
      <WalletAllocationField wallets={wallets} primaryId={walletId} rows={[{fieldId:"amount",name:pay?"Amount paid":"Amount received",amount}]} extras={splits} onChange={setSplits} entryType={pay?"expense":"income"} disabled={busy || !walletReady}/>
      <p className="text-xs text-muted-foreground">Recorded by: {actor}</p>
      {(error || walletError) && <div role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive"><p>{error || walletError}</p>{error && <button type="button" disabled={busy} className="mt-2 underline" onClick={() => setRetry(n => n + 1)}>Refresh outstanding balances</button>}</div>}
      <div className="flex gap-3 border-t border-border pt-4">
        <button type="button" onClick={onBack} disabled={busy} className="flex-1 rounded-lg border border-border px-4 py-3 text-sm font-semibold">Cancel</button>
        <button type="submit" disabled={busy || loading || !!loadError || !walletReady || !selected || !workspace.can("finance.create")} className="flex-[2] rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">{busy ? "Saving…" : pay ? "Record payment" : "Record receipt"}</button>
      </div>
    </form>}
  </div>;
}
