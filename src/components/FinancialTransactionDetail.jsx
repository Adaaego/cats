import { useEffect, useRef, useState } from "react";
import { CheckCircle2, History, Pencil, X } from "lucide-react";
import { onSnapshot, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase/firebase";
import { createWorkspaceScope } from "../Lib/firestoreScope";
import { subscribeToAccounts } from "../Lib/accountService";
import { parseAllocationCents } from "../Lib/serviceWallets";

const currency = value => `GH₵ ${Number(value || 0).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signed = value => `${value < 0 ? "−" : value > 0 ? "+" : ""}${currency(Math.abs(value))}`;
const dateLabel = value => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return value || "—";
  const date = new Date(value + "T12:00:00Z");
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
};
const timestampLabel = value => {
  const date = value?.toDate?.() || (value ? new Date(value) : null);
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString("en-GB") : "—";
};
const control = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50 disabled:cursor-not-allowed";
const primary = "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50 disabled:cursor-not-allowed";
const inputClass = "mt-1.5 block min-w-0 w-full rounded-lg border border-border bg-card px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60";
const serviceCodes = ["sunday-service", "children-service", "tithes", "monthly-offering"];

// Keep the reason for a read-only transaction visible. Server validation
// independently rejects these links, even when an API call bypasses this UI.
function readOnlyReason(record) {
  const owns = key => Object.prototype.hasOwnProperty.call(record, key);
  if (["receivableId", "receivableReceiptId"].some(owns)) return "This receipt is linked to a pledge. Correct it in Outstanding Funds → Funds to receive → View receipts & corrections.";
  if (["obligationId", "obligationPaymentId"].some(owns)) return "This payment is linked to an obligation. Correct it in Outstanding Funds → Funds to pay → View payments & corrections.";
  if (["serviceRecordId", "serviceId", "attendanceSessionId", "collectionFieldId"].some(owns)) return "This transaction is linked to a service. Use the Service Records page to correct collections.";
  if (owns("transferId")) return "This expense is a transfer charge. Correct it in Wallets & Balances → Transfer history → View details.";
  if (["pendingFundId", "pendingTransactionId", "settlementId", "reconciliationId", "transferId"].some(owns)) return "This transaction is linked to another financial workflow.";
  if (!record.sourceWalletId || !record.categoryId || !record.accountItemId ||
      !record.submittedByUid || !record.timestamp || !record.date) {
    return "This older transaction lacks original accounting or wallet references.";
  }
  return "";
}

function allocations(record) {
  if (record.walletAllocationVersion === 1 && Array.isArray(record.walletAllocations)) {
    return record.walletAllocations;
  }
  return [{ walletId: record.sourceWalletId || "", walletName: record.sourceWalletName || "—", amount: record.amount }];
}

function WalletTable({ rows, adjustment = false }) {
  return <div className="overflow-x-auto rounded-lg border border-border">
    <table className="w-full text-sm">
      <thead className="bg-secondary/60 text-left text-xs text-muted-foreground">
        <tr><th className="px-3 py-2.5 font-medium">Wallet</th>
          {adjustment ? <>
            <th className="px-3 py-2.5 text-right font-medium">Before</th>
            <th className="px-3 py-2.5 text-right font-medium">After</th>
            <th className="px-3 py-2.5 text-right font-medium">Balance adjustment</th>
          </> : <th className="px-3 py-2.5 text-right font-medium">Amount (GHS)</th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map((row, i) => <tr key={row.walletId || i}>
          <td className="px-3 py-3 font-medium">{row.walletName || "Wallet unavailable"}</td>
          {adjustment ? <>
            <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{currency(row.previousAllocation)}</td>
            <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{currency(row.newAllocation)}</td>
            <td className={`whitespace-nowrap px-3 py-3 text-right font-medium tabular-nums ${row.walletDelta < 0 ? "text-destructive" : row.walletDelta > 0 ? "text-success" : "text-muted-foreground"}`}>{signed(row.walletDelta)}</td>
          </> : <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{currency(row.amount)}</td>}
        </tr>)}
      </tbody>
    </table>
  </div>;
}

function AuditHistory({ record, workspace, kind }) {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setEntries(null);
    setError("");
    // One equality query; use the source collection and revision to separate
    // income and expense histories even if their document IDs coincide.
    try {
      const scope = createWorkspaceScope(workspace);
      return onSnapshot(query(scope.collection("audit_logs"), where("transactionId", "==", record.id)),
        snapshot => {
          setEntries(snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }))
            .filter(entry => entry.action === "financial-transaction-correction" && entry.sourceCollection === kind + "s")
            .sort((a, b) => b.revision - a.revision));
          setError("");
        }, err => setError(err.message || "Unable to load the audit history."));
    } catch (err) {
      setError(err.message);
    }
  }, [workspace.organizationId, record.id, kind]);

  return <section className="space-y-3 border-t border-border pt-5">
    <div className="flex items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 font-semibold"><History size={17} className="text-primary" /> Record history</h3>
      {entries && !error && <span className="text-xs text-muted-foreground">{entries.length} {entries.length === 1 ? "correction" : "corrections"}</span>}
    </div>
    {error ? <p role="alert" className="text-sm text-destructive">Unable to load history: {error}</p>
      : !entries ? <p role="status" className="text-sm text-muted-foreground">Loading history…</p>
      : entries.map(entry => <article key={entry.id} className="space-y-4 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-sm font-semibold">Correction {entry.revision}</p>
            <p className="mt-1 text-xs text-muted-foreground">Corrected by {entry.editedByName || "—"} · {timestampLabel(entry.editedAt)}</p>
          </div>
          <span className="rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">{signed(entry.walletAdjustments?.reduce((sum, row) => sum + Math.round(row.walletDelta * 100), 0) / 100 || 0)} wallet change</span>
        </div>
        <div className="rounded-md border-l-2 border-primary bg-secondary/40 p-3">
          <p className="text-xs font-semibold text-muted-foreground">Reason for correction</p>
          <p className="mt-1 break-words text-sm">{entry.reason}</p>
        </div>
        <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border p-3 text-sm">
          {[["Before", entry.before], ["After", entry.after]].map(([label, data]) => <div key={label} className="min-w-0 space-y-1">
            <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
            <dd className="break-words font-semibold tabular-nums">{currency(data?.amount)}</dd>
            <dd className="text-xs text-muted-foreground">{dateLabel(data?.date)}</dd>
            <dd className="break-words text-xs">{[data?.itemCategory, data?.[kind + "Type"]].filter(Boolean).join(" / ") || "—"}</dd>
          </div>)}
        </dl>
        {!!entry.walletAdjustments?.length && <div><h4 className="mb-2 text-xs font-medium text-muted-foreground">Wallet adjustments</h4><WalletTable rows={entry.walletAdjustments} adjustment /></div>}
      </article>)}
    <div className="flex items-start gap-2 rounded-lg bg-secondary/30 p-3">
      <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-muted-foreground" />
      <div><p className="text-sm font-medium">Original record submitted</p>
        <p className="mt-1 text-xs text-muted-foreground">{timestampLabel(record.timestamp)}{record.recordedBy ? ` · Recorded by ${record.recordedBy}` : record.approvedBy ? ` · Approved by ${record.approvedBy}` : ""}</p>
        {entries?.length > 0 && entries.at(-1)?.before && <p className="mt-1 text-xs text-muted-foreground">Original amount: {currency(entries.at(-1).before.amount)}</p>}
      </div>
    </div>
  </section>;
}

function CorrectionForm({ record, kind, workspace, onCancel, onSaved, onBusy }) {
  // Freeze the opening record so realtime changes never silently overwrite a
  // draft. The revision is also checked inside the server transaction.
  const [original] = useState(() => ({
    ...record, wallets: allocations(record).map(w => ({ ...w })),
  }));
  const [amounts, setAmounts] = useState(() => original.wallets.map(w => String(w.amount ?? "")));
  const [date, setDate] = useState(original.date);
  const [account, setAccount] = useState("");
  const [accounts, setAccounts] = useState(null);
  const [accountError, setAccountError] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitLock = useRef(false);
  const stale = (record.correctionRevision ?? 0) !== (original.correctionRevision ?? 0);

  useEffect(() => {
    try {
      return subscribeToAccounts(workspace, data => {
        setAccounts(data); setAccountError("");
      }, err => { setAccounts(null); setAccountError(err.message || "Unable to load accounts."); });
    } catch (err) { setAccountError(err.message); }
  }, [workspace.organizationId]);

  const options = (accounts?.items || []).filter(item =>
    item.isActive === true && item.type === kind &&
    accounts.categories.some(c => c.id === item.categoryId && c.type === kind && c.isActive === true) &&
    !(kind === "income" && serviceCodes.includes(item.code)) &&
    !(item.id === original.accountItemId && item.categoryId === original.categoryId));
  const selected = options.find(item => item.id === account);
  const parts = amounts.map(value => String(value).trim() === "" ? null : parseAllocationCents(value));
  const total = parts.some(part => part === null) ? null : parts.reduce((sum, part) => sum + part, 0);
  const validTotal = total !== null && total > 0 && total <= 10000000000;
  const changed = date !== original.date || Boolean(selected) ||
    parts.some((part, index) => part !== Math.round(Number(original.wallets[index].amount) * 100));
  const valid = validTotal && date && (!account || selected) && reason.trim().length >= 3 &&
    reason.trim().length <= 500 && changed && !stale;
  async function save(event) {
    event.preventDefault();
    if (!valid || submitLock.current || !workspace.can("finance.edit")) return;
    submitLock.current = true;
    setBusy(true); onBusy(true); setError("");
    try {
      const result = await httpsCallable(functions, "correctFinancialTransaction")({
        organizationId: workspace.organizationId, kind, recordId: original.id,
        expectedRevision: original.correctionRevision ?? 0, date, amount: total / 100,
        categoryId: selected?.categoryId || original.categoryId,
        accountItemId: selected?.id || original.accountItemId,
        reason: reason.trim(),
        ...(original.walletAllocationVersion === 1 ? {
          walletAllocations: original.wallets.map((w, i) => ({ walletId: w.walletId, amount: parts[i] / 100 })),
        } : {}),
      });
      onSaved(result.data.revision);
    } catch (err) { setError(err.message || "Unable to save the correction."); }
    finally { submitLock.current = false; onBusy(false); setBusy(false); }
  }

  return <form onSubmit={save} className="space-y-4 rounded-xl border border-border p-4 sm:p-5">
    <h3 className="font-semibold flex items-center gap-2"><Pencil size={16} className="text-primary" /> Correct {kind}</h3>
    <p className="text-sm text-muted-foreground">Correct the recorded figures, not a movement of money. The original recorder and wallets stay the same.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="min-w-0 text-xs font-medium">Transaction date
        <input type="date" required value={date} onChange={e => setDate(e.target.value)} disabled={busy} className={inputClass} />
      </label>
      <label className="min-w-0 text-xs font-medium">{kind === "income" ? "Income account" : "Expense account"}
        <select value={account} onChange={e => setAccount(e.target.value)} disabled={busy || !accounts} className={inputClass}>
          <option value="">Keep {original[kind + "Type"] || "recorded account"}</option>
          {options.map(item => <option key={item.id} value={item.id}>{accounts.categories.find(c => c.id === item.categoryId)?.name} · {item.name}</option>)}
        </select>
      </label>
    </div>
    {accountError && <p className="text-xs text-muted-foreground">Accounts could not be loaded. You can still keep the original account.</p>}
    <div className="space-y-2">
      {original.wallets.map((w, i) => <div key={w.walletId || i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,8rem)] items-center gap-3 border-b border-border pb-3">
        <label htmlFor={`transaction-allocation-${i}`} className="min-w-0 break-words text-sm font-medium">{original.wallets.length > 1 ? w.walletName : "Corrected amount"}
          <span className="block text-xs font-normal text-muted-foreground">Was {currency(w.amount)}</span>
        </label>
        <input id={`transaction-allocation-${i}`} type="number" inputMode="decimal" min="0" max="100000000" step="0.01" required value={amounts[i]} onChange={e => setAmounts(old => old.map((v, index) => i === index ? e.target.value : v))} disabled={busy} className={`${inputClass} text-right tabular-nums`} />
      </div>)}
    </div>
    <dl className="space-y-2 rounded-lg bg-secondary/40 p-4 text-sm">
      <div className="flex flex-wrap justify-between gap-2"><dt>Previous total</dt><dd className="tabular-nums">{currency(original.amount)}</dd></div>
      <div className="flex flex-wrap justify-between gap-2"><dt>Corrected total</dt><dd className="font-semibold tabular-nums">{total === null ? "—" : currency(total / 100)}</dd></div>
      <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-2"><dt>Net wallet adjustment</dt>
        <dd className="font-semibold tabular-nums text-primary">{total === null ? "—" : signed((kind === "income" ? 1 : -1) * (total - Math.round(original.amount * 100)) / 100)}</dd>
      </div>
      {original.wallets.length > 1 && <div className="space-y-1 border-t border-border pt-2 text-xs text-muted-foreground">
        {original.wallets.map((w, i) => <div className="flex flex-wrap justify-between gap-2" key={w.walletId}><span>{w.walletName}</span><span className="tabular-nums">{parts[i] === null ? "—" : signed((kind === "income" ? 1 : -1) * (parts[i] - Math.round(w.amount * 100)) / 100)}</span></div>)}
      </div>}
    </dl>
    {!validTotal && <p className="text-xs text-destructive">Enter a positive total with no more than two decimal places.</p>}
    <label className="block text-sm font-medium">Reason for correction <span className="text-muted-foreground">(required)</span>
      <textarea value={reason} onChange={e => setReason(e.target.value)} required minLength={3} maxLength={500} rows={3} disabled={busy} className={inputClass} placeholder="Explain why the recorded transaction needs to change." />
    </label>
    {stale && <p role="alert" className="text-sm text-destructive">Another correction was saved. Cancel and reopen the editor to see the latest record.</p>}
    {error && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" onClick={onCancel} disabled={busy} className={control}>Cancel</button>
      <button type="submit" disabled={busy || !valid} className={primary}>{busy ? "Saving…" : "Save correction"}</button>
    </div>
  </form>;
}

export default function FinancialTransactionDetail({ record, kind, workspace, onClose }) {
  const dialog = useRef(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savedRevision, setSavedRevision] = useState(null);
  // Wait for the register's realtime snapshot after a successful correction
  // before letting the user edit again using potentially stale values.
  const waitingForSnapshot = savedRevision !== null && (record.correctionRevision ?? 0) < savedRevision;
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);
  const blocked = readOnlyReason(record);
  const canEdit = workspace.can("finance.edit") && !blocked;
  return <dialog ref={dialog} aria-labelledby="financial-detail-title" onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}
    className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-2xl border border-border bg-card text-foreground shadow-xl backdrop:bg-black/40">
    <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-border bg-card p-4 sm:p-6">
      <div><p className="text-xs font-medium text-muted-foreground capitalize">{kind} transaction</p>
        <h2 id="financial-detail-title" className="mt-1 text-xl font-semibold break-words">{record.description || record[kind + "Type"] || kind}</h2>
      </div>
      <button type="button" onClick={onClose} disabled={busy} aria-label="Close transaction detail" className={control}><X size={17} /></button>
    </header>
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-xs text-muted-foreground">Recorded amount</p><p className={`mt-1 text-2xl font-semibold tabular-nums ${kind === "income" ? "text-success" : "text-destructive"}`}>{currency(record.amount)}</p></div>
        {canEdit && !editing && <button type="button" disabled={waitingForSnapshot} onClick={() => { setSavedRevision(null); setEditing(true); }} className={primary}><Pencil size={14} /> Correct transaction</button>}
      </div>
      {savedRevision !== null && <p role="status" className="flex items-center gap-2 rounded-md bg-success-soft p-3 text-sm text-success"><CheckCircle2 size={16} /> {waitingForSnapshot ? "Correction saved. Updating transaction…" : "Correction saved."}</p>}
      {blocked && <p className="rounded-lg border border-border bg-secondary/40 p-3 text-sm text-muted-foreground">{blocked}</p>}
      <dl className="grid grid-cols-1 gap-3 rounded-xl border border-border p-4 sm:grid-cols-2">
        {[
          ["Transaction date", dateLabel(record.date)],
          ["Account", [record.itemCategory, record[kind + "Type"]].filter(Boolean).join(" / ")],
          [kind === "income" ? "Recorded by" : "Approved by", record[kind === "income" ? "recordedBy" : "approvedBy"]],
          ["Original submission", timestampLabel(record.timestamp)],
        ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm font-medium">{value || "—"}</dd></div>)}
      </dl>
      <section className="space-y-2"><h3 className="text-sm font-semibold">{kind === "income" ? "Destination wallets" : "Source wallets"}</h3><WalletTable rows={allocations(record)} /></section>
      {editing && canEdit && <CorrectionForm record={record} kind={kind} workspace={workspace} onBusy={setBusy} onCancel={() => setEditing(false)} onSaved={revision => { setEditing(false); setSavedRevision(revision); }} />}
      {!["receivableId", "receivableReceiptId", "obligationId", "obligationPaymentId", "transferId"].some(key => Object.prototype.hasOwnProperty.call(record, key)) && <AuditHistory record={record} workspace={workspace} kind={kind} />}
    </div>
  </dialog>;
}
