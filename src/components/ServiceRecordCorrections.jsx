import { useEffect, useRef, useState } from "react";
import { CheckCircle2, History, Pencil, X } from "lucide-react";
import { onSnapshot, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase/firebase";
import { createWorkspaceScope } from "../Lib/firestoreScope";

const money = value => Number(value).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = value => `${value > 0 ? "+" : value < 0 ? "−" : ""}GH₵ ${money(Math.abs(value))}`;
const dateLabel = value => {
  const date = value?.toDate ? value.toDate() : value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString("en-GB") : "—";
};
const cents = value => {
  if (!String(value).trim() || !/^\d+(\.\d{1,2})?$/.test(String(value))) return null;
  const number = Number(value);
  return Number.isFinite(number) && number <= 100000000 ? Math.round(number * 100) : null;
};
const control = "rounded-md border border-border px-3.5 py-2 text-sm font-medium transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50";
const primary = "rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50";

function CorrectionDialog({ record, workspace, onClose, onSaved }) {
  // Freeze the original figures when the editor opens. A live snapshot may
  // change while the user is typing, so never silently replace their draft.
  const [original] = useState(() => ({ revision: record.correctionRevision, rows: record.collections.map(field => ({ ...field })) }));
  const [amounts, setAmounts] = useState(() => original.rows.map(field => String(field.amount)));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef(null);
  const pending = useRef(false);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => { if (node.open) node.close(); };
  }, []);
  const parsed = amounts.map(cents);
  const valid = parsed.every(value => value !== null);
  const previous = original.rows.reduce((sum, field) => sum + Math.round(Number(field.amount) * 100), 0);
  const next = valid ? parsed.reduce((sum, value) => sum + value, 0) : null;
  const hasChanges = valid && original.rows.some((field, index) => Math.round(Number(field.amount) * 100) !== parsed[index]);
  const stale = original.revision !== record.correctionRevision;

  async function save(event) {
    event.preventDefault();
    if (pending.current || stale || !hasChanges || reason.trim().length < 3 || !workspace.can("finance.edit")) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await httpsCallable(functions, "correctServiceRecord")({
        organizationId: workspace.organizationId,
        recordId: record.id,
        expectedRevision: original.revision,
        reason: reason.trim(),
        collections: original.rows.map((field, index) => ({ fieldId: field.collectionFieldId, amount: parsed[index] / 100 })),
      });
      // The register and audit subscriptions receive the committed server data.
      onSaved();
    } catch (err) {
      setError(err.message || "The correction could not be saved. Please try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <dialog ref={dialog} aria-labelledby="correct-service-title" onCancel={event => { event.preventDefault(); if (!pending.current) onClose(); }}
    className="m-auto w-[calc(100%-2rem)] max-w-xl max-h-[90dvh] overflow-y-auto rounded-xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/40">
    <form onSubmit={save} className="min-w-0">
      <header className="flex items-start justify-between gap-3 border-b border-border p-5">
        <div><h2 id="correct-service-title" className="text-lg font-semibold">Correct service record</h2><p className="mt-1 text-sm text-muted-foreground">Correct collection amounts recorded in error.</p></div>
        <button className={control} type="button" aria-label="Close correction" onClick={onClose} disabled={busy}><X size={16}/></button>
      </header>
      <div className="space-y-5 p-5">
        <p className="rounded-lg border border-border bg-secondary/40 px-3 py-2 text-sm text-muted-foreground">This adjusts the recorded balance in <strong className="text-foreground">{record.sourceWalletName || "the original wallet"}</strong>. It does not transfer or collect money. Attendance is managed separately.</p>
        <div className="divide-y divide-border">
          {original.rows.map((field, index) => <div key={field.collectionFieldId} className="grid grid-cols-[minmax(0,1fr)_minmax(0,8rem)] items-center gap-3 py-3">
            <label htmlFor={`correct-amount-${index}`} className="min-w-0 text-sm font-medium break-words">{field.collectionName}<span className="block text-xs font-normal text-muted-foreground">{field.accountName} · Was GH₵ {money(field.amount)}</span></label>
            <input id={`correct-amount-${index}`} type="number" inputMode="decimal" min="0" max="100000000" step="0.01" required value={amounts[index]} disabled={busy} onChange={event => setAmounts(old => old.map((value, i) => i === index ? event.target.value : value))} className="min-w-0 w-full rounded-md border border-border bg-background px-3 py-2 text-right text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/30"/>
          </div>)}
        </div>
        <dl className="space-y-2 rounded-lg border border-border bg-secondary/40 p-4 text-sm">
          <div className="flex justify-between gap-3"><dt>Original total</dt><dd className="tabular-nums">GH₵ {money(previous / 100)}</dd></div>
          <div className="flex justify-between gap-3"><dt>Corrected total</dt><dd className="font-semibold tabular-nums">{next === null ? "—" : `GH₵ ${money(next / 100)}`}</dd></div>
          <div className="flex justify-between gap-3 border-t border-border pt-2"><dt>Wallet adjustment</dt><dd className="font-semibold tabular-nums text-primary">{next === null ? "—" : signed((next - previous) / 100)}</dd></div>
        </dl>
        <div><label htmlFor="correction-reason" className="text-sm font-medium">Reason for correction <span className="text-muted-foreground">(required)</span></label><textarea id="correction-reason" rows={3} maxLength={500} minLength={3} required value={reason} disabled={busy} onChange={event => setReason(event.target.value)} placeholder="e.g. Offering amount entered incorrectly after counting." className="mt-2 w-full rounded-md border border-border bg-background p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"/></div>
        {stale && <p role="alert" className="text-sm text-amber-700">Another correction was saved. Close and reopen this form to review the latest figures.</p>}
        {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      </div>
      <footer className="flex flex-wrap justify-end gap-2 border-t border-border p-5">
        <button type="button" className={control} onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" className={primary} disabled={busy || stale || !hasChanges || reason.trim().length < 3}>{busy ? "Saving…" : "Save correction"}</button>
      </footer>
    </form>
  </dialog>;
}

export function ServiceCorrectionAction({ record, workspace }) {
  const [editing, setEditing] = useState(false);
  const [success, setSuccess] = useState(false);
  if (!workspace.can("finance.edit")) return null;
  return <>
    <button type="button" className={`inline-flex items-center gap-2 ${control}`} disabled={!record.correctionSupported} title={!record.correctionSupported ? "Original ledger links are unavailable for this older record." : undefined} onClick={() => { setSuccess(false); setEditing(true); }}><Pencil size={15}/> Correct record</button>
    {success && <span role="status" className="flex items-center gap-1.5 text-sm text-primary"><CheckCircle2 size={15}/> Correction saved.</span>}
    {editing && <CorrectionDialog record={record} workspace={workspace} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); setSuccess(true); }}/>}
  </>;
}

export function ServiceRecordAudit({ record, workspace }) {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    setEntries(null); setError("");
    if (!workspace.can("finance.read")) return;
    // Scope the audit query to this parish and service. The single-field query
    // needs no composite index; the server revision supplies the timeline order.
    try {
      const scope = createWorkspaceScope(workspace);
      return onSnapshot(query(scope.collection("audit_logs"), where("serviceRecordId", "==", record.id)), snapshot => {
        setEntries(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))
          .filter(entry => entry.action === "service-record-correction")
          .sort((a, b) => b.revision - a.revision));
        setError("");
      }, err => { setError(err.message || "Unable to load correction history."); });
    } catch (err) { setError(err.message); }
  }, [workspace.organizationId, record.id, retry, workspace.authorized, workspace.can("finance.read")]);
  if (!workspace.can("finance.read")) return null;

  return <section className="space-y-4 rounded-xl border border-border bg-card p-5 sm:p-8">
    <div className="flex items-center gap-2"><History size={18} className="text-primary"/><h3 className="font-semibold">Record history</h3></div>
    {!record.correctionSupported && <p className="text-sm text-muted-foreground">This older record cannot be corrected here because its original financial links are unavailable.</p>}
    {error ? <p role="alert" className="text-sm text-red-600">Unable to load history. <button className="underline" onClick={() => setRetry(value => value + 1)}>Retry</button></p> : entries === null ? <p className="text-sm text-muted-foreground">Loading record history…</p> : <>
      {entries.map(entry => <div key={entry.id} className="rounded-lg border border-border p-4 space-y-3">
        <div className="flex flex-wrap justify-between items-start gap-2"><div><p className="text-sm font-semibold">Correction {entry.revision} · {entry.editedByName || entry.editedByUid}</p><p className="text-xs text-muted-foreground mt-1">{dateLabel(entry.editedAt)}</p></div><span className="rounded-md bg-secondary px-2 py-1 text-xs font-medium">Wallet: {signed(entry.walletDelta)}</span></div>
        <p className="text-sm break-words">{entry.reason}</p>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="text-xs text-muted-foreground"><tr><th className="text-left pb-2">Collection</th><th className="text-right pb-2">Before (GHS)</th><th className="text-right pb-2">After (GHS)</th></tr></thead><tbody>{entry.changes.map(change => <tr key={change.collectionFieldId} className="border-t border-border"><td className="py-2 pr-2 break-words">{change.collectionName}</td><td className="py-2 px-2 text-right tabular-nums">{money(change.oldAmount)}</td><td className="py-2 text-right font-medium tabular-nums">{money(change.newAmount)}</td></tr>)}</tbody><tfoot><tr className="border-t border-border font-semibold"><td className="pt-2">Total</td><td className="pt-2 px-2 text-right tabular-nums">{money(entry.previousTotal)}</td><td className="pt-2 text-right tabular-nums">{money(entry.newTotal)}</td></tr></tfoot></table></div>
        <p className="text-xs text-muted-foreground">{entry.walletName || "Original wallet"}: GH₵ {money(entry.previousWalletBalance)} → GH₵ {money(entry.newWalletBalance)}</p>
      </div>)}
      {!entries.length && <p className="text-sm text-muted-foreground">No corrections recorded.</p>}
      <div className="border-l-2 border-border pl-3"><p className="text-sm font-medium">Original record submitted</p><p className="mt-1 text-xs text-muted-foreground">{record.recordedBy || record.approvedBy || "Recorder unavailable"} · {dateLabel(record.timestamp)}</p></div>
    </>}
  </section>;
}
