import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRightLeft, ChevronDown, History, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { httpsCallable } from "firebase/functions";
import { onSnapshot, query, where } from "firebase/firestore";
import { functions } from "../firebase/firebase";
import { createWorkspaceScope } from "../Lib/firestoreScope";
import { subscribeToAccounts } from "../Lib/accountService";

const currency = n => "GH₵ " + Number(n).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);
const dateLabel = date => new Date(date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const timestamp = value => value?.toDate?.().toLocaleString("en-GB") || "—";
const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-40";
const primary = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-40";
const input = "mt-1.5 block w-full min-w-0 max-w-full rounded-lg border border-border bg-card px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30";
const parse = value => /^\d+(\.\d{1,2})?$/.test(String(value)) && Number(value) <= 100000000 ? Math.round(Number(value) * 100) : null;

export function WalletTransferForm({ workspace, wallets, record, onCancel, onSaved }) {
  const correcting = Boolean(record);
  const [from, setFrom] = useState(record?.fromWalletId || "");
  const [to, setTo] = useState(record?.toWalletId || "");
  const [date, setDate] = useState(record?.date || today());
  const [amount, setAmount] = useState(record ? String(record.amount) : "");
  const [charge, setCharge] = useState(record?.charge ? String(record.charge) : "");
  const [note, setNote] = useState("");
  const [accounts, setAccounts] = useState(null);
  const [account, setAccount] = useState(record?.feeAccount?.accountItemId || "");
  const [accountError, setAccountError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const lastRequest = useRef(null);
  const reduced = useReducedMotion();
  const amountCents = parse(amount);
  const feeCents = charge === "" ? 0 : parse(charge);
  const source = wallets.find(w => w.id === from);
  const destination = wallets.find(w => w.id === to);
  const choices = useMemo(() => {
    if (!accounts) return [];
    return accounts.items.filter(item => item.type === "expense" && item.isActive &&
      accounts.categories.some(category => category.id === item.categoryId && category.isActive && category.type === "expense"));
  }, [accounts]);

  useEffect(() => {
    if (!feeCents || record?.feeAccount) return;
    return subscribeToAccounts(workspace, data => { setAccounts(data); setAccountError(""); },
      err => { console.error("Could not load charge accounts", err); setAccountError("Unable to load expense accounts. Close and reopen the form."); });
  }, [workspace.organizationId, Boolean(feeCents), record?.feeAccount]);

  useEffect(() => {
    // The standard Financial Charges COA item is suggested, not hard-coded
    // as a posting destination. Churches can select another active account.
    if (!account && choices.some(item => item.code === "financial-charges")) {
      setAccount(choices.find(item => item.code === "financial-charges").id);
    }
  }, [choices, account]);

  const originalDebit = correcting ? Math.round((record.amount + record.charge) * 100) : 0;
  const originalCredit = correcting ? Math.round(record.amount * 100) : 0;
  const debit = amountCents === null || feeCents === null ? null : amountCents + feeCents;
  const afterSource = source && debit !== null ? Math.round(source.currentBalance * 100) - debit + originalDebit : null;
  const afterDestination = destination && amountCents !== null ? Math.round(destination.currentBalance * 100) + amountCents - originalCredit : null;
  const insufficient = afterSource !== null && afterSource < 0 || afterDestination !== null && afterDestination < 0;
  const changed = !correcting || amountCents !== originalCredit || feeCents !== Math.round(record.charge * 100);
  const valid = from && to && from !== to && source && destination && date && date <= today() &&
    amountCents !== null && (correcting || amountCents > 0) && feeCents !== null && !insufficient && changed &&
    (!feeCents || record?.feeAccount || choices.some(item => item.id === account)) &&
    (!correcting || note.trim()) && !busy;

  async function save(event) {
    event.preventDefault();
    if (!valid || lock.current || !workspace.can(correcting ? "finance.edit" : "finance.create")) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const payload = {
      organizationId: workspace.organizationId,
      action: correcting ? "correct" : "create",
      amount: amountCents / 100, charge: feeCents / 100,
      ...(feeCents && !record?.feeAccount ? {accountItemId: account} : {}),
      ...(correcting ? {transferId: record.id, expectedRevision: record.revision, reason: note.trim()}
        : {fromWalletId: from, toWalletId: to, date, note: note.trim()}),
    };
    // Resubmitting identical form data after a network error must not move
    // funds twice. A deliberately different submission needs a new key.
    const fingerprint = JSON.stringify(payload);
    if (lastRequest.current?.fingerprint !== fingerprint) lastRequest.current = {fingerprint, id: crypto.randomUUID()};
    try {
      await httpsCallable(functions, "manageWalletTransfer")({...payload, operationId: lastRequest.current.id});
      onSaved(correcting ? "Transfer corrected successfully." : "Transfer recorded successfully.");
    } catch (err) {
      setError(err.message || "Unable to save. Check transfer history before recording again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <motion.form initial={reduced ? false : {opacity: 0, y: 6}} animate={{opacity: 1, y: 0}} onSubmit={save} className="min-w-0 space-y-5 rounded-2xl border border-border bg-card p-4 sm:p-6">
    <div className="flex items-start justify-between gap-3"><div>
      <h3 className="text-lg font-semibold">{correcting ? "Correct recorded transfer" : "Transfer funds"}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{correcting ? "Fix a recording error. This does not initiate another transfer." : "Record money already moved between two church wallets."}</p>
    </div><button className={button} type="button" aria-label="Close transfer form" disabled={busy} onClick={onCancel}><X size={16}/></button></div>
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        <label className="min-w-0 text-sm font-medium">From wallet<select className={input} value={from} disabled={correcting} required onChange={e => {setFrom(e.target.value); if (e.target.value === to) setTo("");}}><option value="">Select source wallet</option>{wallets.map(w => <option disabled={w.id === to} value={w.id} key={w.id}>{w.name}</option>)}</select>{source && <span className="mt-1 block text-xs text-muted-foreground">Available: {currency(source.currentBalance)}</span>}</label>
        <label className="min-w-0 text-sm font-medium">To wallet<select className={input} value={to} disabled={correcting} required onChange={e => setTo(e.target.value)}><option value="">Select destination wallet</option>{wallets.map(w => <option disabled={w.id === from} value={w.id} key={w.id}>{w.name}</option>)}</select></label>
      </div>
      <label className="block min-w-0 text-sm font-medium">Transfer date<input type="date" required disabled={correcting} value={date} max={today()} onChange={e => setDate(e.target.value)} className={input} style={{width:"100%", minWidth:0, maxWidth:"100%", WebkitAppearance:"none"}}/></label>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">Amount received by destination (GHS)<input inputMode="decimal" required placeholder="0.00" className={input} value={amount} onChange={e => setAmount(e.target.value)}/></label>
        <label className="text-sm font-medium">Transfer charge (GHS) <span className="font-normal text-muted-foreground">· Optional</span><input inputMode="decimal" placeholder="0.00" className={input} value={charge} onChange={e => setCharge(e.target.value)}/><span className="mt-1 block text-xs text-muted-foreground">Leave blank if no charge was paid.</span></label>
      </div>
      {feeCents > 0 && <label className="block text-sm font-medium">Expense account for charge
        {record?.feeAccount ? <span className="mt-1 block rounded-lg bg-secondary/40 px-3 py-2 text-sm">{record.feeAccount.expenseType}</span> :
          <><select required className={input} value={account} onChange={e => setAccount(e.target.value)}><option value="">{accounts ? "Select expense account" : "Loading accounts…"}</option>{choices.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
            {accountError && <span role="alert" className="mt-1 block text-destructive">{accountError}</span>}
            {accounts && !choices.length && <span className="mt-1 block text-xs text-muted-foreground">Add an active expense account in Configuration first.</span>}</>}
      </label>}
      <label className="block text-sm font-medium">{correcting ? "Reason for correction (required)" : "Reference or note (optional)"}<textarea className={input} rows={2} maxLength={300} required={correcting} placeholder={correcting ? "Explain what was recorded incorrectly" : "e.g. Bank deposit reference"} value={note} onChange={e => setNote(e.target.value)}/></label>
    </fieldset>
    <div className="space-y-2 rounded-xl border border-border bg-secondary/40 p-4 text-sm">
      <div className="flex justify-between gap-2"><span>Amount credited to {destination?.name || "destination"}</span><strong className="tabular-nums">{amountCents === null ? "—" : currency(amountCents / 100)}</strong></div>
      <div className="flex justify-between gap-2"><span>Transfer charge</span><span className="tabular-nums">{feeCents === null ? "—" : currency(feeCents / 100)}</span></div>
      <div className="flex justify-between gap-2 border-t border-border pt-2 font-semibold"><span>Total deducted from {source?.name || "source"}</span><span className="tabular-nums">{debit === null ? "—" : currency(debit / 100)}</span></div>
      {afterSource !== null && <p className="text-xs text-muted-foreground">Source balance after saving: {currency(afterSource / 100)}</p>}
      {correcting && afterDestination !== null && <p className="text-xs text-muted-foreground">Destination balance after correction: {currency(afterDestination / 100)}</p>}
    </div>
    {insufficient && <p role="alert" className="text-sm text-destructive">Insufficient funds in a wallet for this transaction.</p>}
    {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2"><button type="button" disabled={busy} onClick={onCancel} className={button}>Cancel</button><button disabled={!valid} type="submit" className={primary}>{busy ? "Saving…" : correcting ? "Save correction" : "Record transfer"}</button></div>
  </motion.form>;
}

function TransferAudit({workspace, record}) {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const scope = createWorkspaceScope(workspace);
    return onSnapshot(query(scope.collection("audit_logs"), where("transferId", "==", record.id)),
      snap => setEntries(snap.docs.map(doc => ({...doc.data(), id: doc.id})).filter(v => v.action === "wallet-transfer-correction").sort((a,b) => b.revision - a.revision)),
      err => {console.error("Transfer audit unavailable", err); setError(true);});
  }, [workspace.organizationId, record.id]);
  return <div className="space-y-3">
    <h4 className="flex items-center gap-2 text-sm font-semibold"><History size={15}/> Record history</h4>
    {error ? <p role="alert" className="text-sm text-destructive">Unable to load correction history.</p> : !entries ? <p className="text-sm text-muted-foreground">Loading history…</p> : entries.map(entry => <div key={entry.id} className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap justify-between gap-2"><div><p className="text-sm font-semibold">Correction {entry.revision}</p><p className="text-xs text-muted-foreground">{entry.correctedBy} · {timestamp(entry.timestamp)}</p></div></div>
      <div className="rounded-lg bg-secondary/40 p-3"><p className="text-xs font-semibold text-muted-foreground">Reason for correction</p><p className="mt-1 text-sm">{entry.reason}</p></div>
      <table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th>Changed field</th><th className="text-right">Before</th><th className="text-right">After</th></tr></thead><tbody>{[["Amount", "amount"], ["Charge", "charge"]].map(([label,key]) => <tr key={key} className="border-t border-border"><td className="py-2">{label}</td><td className="text-right tabular-nums">{currency(entry.before[key])}</td><td className="text-right font-medium tabular-nums">{currency(entry.after[key])}</td></tr>)}</tbody></table>
      <p className="text-xs text-muted-foreground">{record.fromWalletName}: {currency(entry.fromBalance.before)} → {currency(entry.fromBalance.after)}; {record.toWalletName}: {currency(entry.toBalance.before)} → {currency(entry.toBalance.after)}</p>
    </div>)}
    <div className="rounded-lg bg-secondary/30 p-3"><p className="text-sm font-medium">Original transfer recorded</p><p className="mt-1 text-xs text-muted-foreground">{record.recordedBy} · {timestamp(record.timestamp)}</p></div>
  </div>;
}

export default function WalletTransfers({workspace, wallets, transfers, loading, error}) {
  const [expanded, setExpanded] = useState(null);
  const [editing, setEditing] = useState(null);
  const [limit, setLimit] = useState(10);
  const [notice, setNotice] = useState("");
  const rows = [...transfers].sort((a,b) => b.date.localeCompare(a.date) || (b.timestamp?.toMillis?.() || 0) - (a.timestamp?.toMillis?.() || 0));
  return <section className="space-y-3">
    <div><h2 className="section-heading text-foreground">Transfer history</h2><p className="mt-1 text-sm text-muted-foreground">Money moved between church wallets. Transfer charges are recorded separately as expenses.</p></div>
    {notice && <p role="status" className="rounded-lg border border-primary/20 bg-secondary/40 p-3 text-sm text-primary">{notice}</p>}
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      {error ? <p role="alert" className="p-6 text-sm text-destructive">{error}</p> : loading ? <p className="p-6 text-sm text-muted-foreground">Loading transfers…</p> : !rows.length ? <p className="p-6 text-center text-sm text-muted-foreground">No transfers recorded yet.</p> : <div className="divide-y divide-border">
        {rows.slice(0,limit).map(row => <div key={row.id}>
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
            <div className="min-w-0 flex-1"><p className="flex flex-wrap items-center gap-2 text-sm font-semibold">{row.fromWalletName}<ArrowRightLeft size={15} className="shrink-0 text-primary"/>{row.toWalletName}{row.revision > 0 && <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-normal">Corrected</span>}</p><p className="mt-1 text-xs text-muted-foreground">{dateLabel(row.date)} · {row.recordedBy}</p>{row.note && <p className="mt-1 break-words text-sm text-muted-foreground">{row.note}</p>}</div>
            <div className="text-right"><p className="text-sm font-semibold tabular-nums">{currency(row.amount)}</p><p className="mt-1 text-xs text-muted-foreground">Charge: {currency(row.charge)}</p></div>
            <button type="button" className={button} aria-expanded={expanded === row.id} disabled={editing !== null} onClick={() => setExpanded(expanded === row.id ? null : row.id)}>{expanded === row.id ? "Hide details" : "View details"}<ChevronDown size={14} className={expanded === row.id ? "rotate-180" : ""}/></button>
          </div>
          {expanded === row.id && <div className="space-y-4 border-t border-border bg-secondary/15 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><p>Total source deduction: <strong>{currency(Math.round((row.amount+row.charge)*100)/100)}</strong></p>{workspace.can("finance.edit") && !editing && <button className={button} type="button" onClick={() => {setNotice(""); setEditing(row);}}>Correct transfer</button>}</div>
            {editing?.id === row.id && <WalletTransferForm workspace={workspace} wallets={wallets} record={editing} onCancel={() => setEditing(null)} onSaved={message => {setEditing(null); setNotice(message);}}/>}
            <TransferAudit workspace={workspace} record={row}/>
          </div>}
        </div>)}
      </div>}
      {!error && rows.length > limit && <div className="border-t border-border p-3 text-center"><button className={button} type="button" onClick={() => setLimit(n => n + 10)}>Show more transfers</button></div>}
    </div>
  </section>;
}
