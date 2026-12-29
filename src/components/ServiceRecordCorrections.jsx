import { formatMoneyNumber as money, formatCurrency, formatDisplayTimestamp as dateLabel } from "../Lib/displayFormats";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, History, Pencil, Wallet, X } from "lucide-react";
import { onSnapshot, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase/firebase";
import { createWorkspaceScope } from "../Lib/firestoreScope";
import { calculateWalletAllocations } from "../Lib/serviceWallets";
import WalletAllocationField from "./forms/WalletAllocationField";
import { AttendanceAuditCard, useAttendanceAudit } from "./AttendanceCorrection";
import { actionMillis } from "../Lib/auditRegister";

const signed = value => formatCurrency(value, true);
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
  const [original] = useState(() => ({
    revision: record.correctionRevision,
    rows: record.collections.map(field => ({ ...field })),
    wallets: record.walletAllocationVersion === 1 ? record.walletAllocations.map(wallet => ({
      id: wallet.walletId, name: wallet.walletName,
    })) : [],
    primaryId: record.sourceWalletId,
  }));
  const split = original.wallets.length > 1;
  // A correction may reallocate recorded money amongst the original wallets;
  // it may not introduce a new destination or change the service identity.
  const [walletSplits, setWalletSplits] = useState(() => original.wallets.slice(1).map(wallet => ({
    walletId: wallet.id,
    values: Object.fromEntries(original.rows.map(field => [
      field.collectionFieldId,
      String(field.walletAllocations?.find(allocation => allocation.walletId === wallet.id)?.amount ?? 0),
    ])),
  })));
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
  const allocationRows = original.rows.map((field, index) => ({
    fieldId: field.collectionFieldId, name: field.collectionName, amount: amounts[index],
  }));
  const allocation = split ? calculateWalletAllocations(allocationRows, original.primaryId, walletSplits, false) : null;
  const changedAmount = original.rows.some((field, index) => Math.round(Number(field.amount) * 100) !== parsed[index]);
  const changedAllocation = split && allocation.collections.some((row, index) =>
    row.walletAllocations.some(part => Math.round(Number(part.amount) * 100) !==
      Math.round(Number(original.rows[index].walletAllocations?.find(old => old.walletId === part.walletId)?.amount) * 100)));
  const hasChanges = valid && (!split || allocation.valid) && (changedAmount || changedAllocation);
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
        collections: split ? allocation.collections : original.rows.map((field, index) => ({
          fieldId: field.collectionFieldId, amount: parsed[index] / 100,
        })),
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
        <div><h2 id="correct-service-title" className="text-lg font-semibold">Correct collections</h2><p className="mt-1 text-sm text-muted-foreground">Correct collection amounts recorded in error.</p></div>
        <button className={control} type="button" aria-label="Close correction" onClick={onClose} disabled={busy}><X size={16}/></button>
      </header>
      <div className="space-y-5 p-5">
        <p className="rounded-lg border border-border bg-secondary/40 px-3 py-2 text-sm text-muted-foreground">This adjusts the recorded balance in <strong className="text-foreground">{split ? "the original destination wallets" : record.sourceWalletName || "the original wallet"}</strong>. It does not transfer or collect money. Attendance is managed separately.</p>
        <div className="divide-y divide-border">
          {original.rows.map((field, index) => <div key={field.collectionFieldId} className="grid grid-cols-[minmax(0,1fr)_minmax(0,8rem)] items-center gap-3 py-3">
            <label htmlFor={`correct-amount-${index}`} className="min-w-0 text-sm font-medium break-words">{field.collectionName}<span className="block text-xs font-normal text-muted-foreground">{field.accountName} · Was GH₵ {money(field.amount)}</span></label>
            <input id={`correct-amount-${index}`} type="number" inputMode="decimal" min="0" max="100000000" step="0.01" required value={amounts[index]} disabled={busy} onChange={event => setAmounts(old => old.map((value, i) => i === index ? event.target.value : value))} className="min-w-0 w-full rounded-md border border-border bg-background px-3 py-2 text-right text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/30"/>
          </div>)}
        </div>
        {split && <WalletAllocationField wallets={original.wallets} primaryId={original.primaryId}
          rows={allocationRows} extras={walletSplits} onChange={setWalletSplits} disabled={busy} locked />}
        <dl className="space-y-2 rounded-lg border border-border bg-secondary/40 p-4 text-sm">
          <div className="flex justify-between gap-3"><dt>Original total</dt><dd className="tabular-nums">GH₵ {money(previous / 100)}</dd></div>
          <div className="flex justify-between gap-3"><dt>Corrected total</dt><dd className="font-semibold tabular-nums">{next === null ? "—" : `GH₵ ${money(next / 100)}`}</dd></div>
          <div className="flex justify-between gap-3 border-t border-border pt-2"><dt>{split ? "Net adjustment across wallets" : "Wallet adjustment"}</dt><dd className="font-semibold tabular-nums text-primary">{next === null ? "—" : signed((next - previous) / 100)}</dd></div>
          {split && allocation.valid && original.wallets.map(wallet => {
            const before = original.rows.reduce((sum, field) => sum + Math.round(Number(field.walletAllocations?.find(part => part.walletId === wallet.id)?.amount ?? 0) * 100), 0);
            return <div key={wallet.id} className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground"><dt>{wallet.name}</dt><dd className="tabular-nums"><AuditDelta value={(allocation.totals.get(wallet.id) - before) / 100} currency /></dd></div>;
          })}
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
    <button type="button" className={`inline-flex items-center gap-2 ${control}`} disabled={!record.correctionSupported} title={!record.correctionSupported ? "Original ledger links are unavailable for this older record." : undefined} onClick={() => { setSuccess(false); setEditing(true); }}><Pencil size={15}/> Correct collections</button>
    {success && <span role="status" className="flex items-center gap-1.5 text-sm text-primary"><CheckCircle2 size={15}/> Correction saved.</span>}
    {editing && <CorrectionDialog record={record} workspace={workspace} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); setSuccess(true); }}/>}
  </>;
}

export function ServiceRecordAudit({ record, workspace }) {
  const [financialEntries, setEntries] = useState(null);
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
  // Both sources share a single chronological history, including corrections
  // performed in the Attendance tab without a financial record reference.
  const attendanceHistory = useAttendanceAudit(workspace,
    record.attendanceLinkMismatch ? null : record.attendanceSessionKey);
  const entries = financialEntries === null || attendanceHistory.entries === null ? null :
    [...financialEntries, ...attendanceHistory.entries].sort((a, b) =>
      (actionMillis(b.editedAt) ?? 0) - (actionMillis(a.editedAt) ?? 0) || b.revision - a.revision);
  const historyError = error || attendanceHistory.error;
  if (!workspace.can("finance.read")) return null;

  return (
    <section aria-labelledby="record-history-title" className="min-w-0 rounded-xl border border-border bg-card p-5 shadow-sm sm:p-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <h3 id="record-history-title" className="flex items-center gap-2.5 text-base font-semibold tracking-tight">
          <History size={19} className="shrink-0 text-primary" aria-hidden="true" />
          Record history
        </h3>
        {!historyError && entries !== null && (
          <span className="text-xs font-medium text-muted-foreground">
            {entries.length} {entries.length === 1 ? "correction" : "corrections"}
          </span>
        )}
      </header>

      {!record.correctionSupported && (
        <p className="mb-5 rounded-lg border border-border bg-secondary/30 px-4 py-3 text-sm text-muted-foreground">
          Collection amounts cannot be corrected here because their original financial links are unavailable.
        </p>
      )}

      {historyError ? (
        <p role="alert" className="text-sm text-red-600">
          Unable to load history.{" "}
          <button type="button" className="font-medium underline" onClick={() => { setRetry(value => value + 1); attendanceHistory.retry(); }}>Retry</button>
        </p>
      ) : entries === null ? (
        <p role="status" className="text-sm text-muted-foreground">Loading record history…</p>
      ) : (
        // Most recent correction first. The original submission is the last point on
        // the timeline and remains separate from each administrator's correction.
        <ol aria-label="Service record timeline" className="relative ml-3 space-y-5 border-l border-border/90 pl-6 sm:ml-4 sm:pl-8">
          {entries.map(entry => (
            <li key={entry.id} className="relative min-w-0">
              <span aria-hidden="true" className="absolute -left-[39px] top-4 flex h-7 w-7 items-center justify-center rounded-full border border-primary/20 bg-card text-primary ring-4 ring-card sm:-left-[47px]">
                <Pencil size={13} />
              </span>
              {entry.action === "attendance-correction" ? <AttendanceAuditCard entry={entry}/> : <AuditCorrection entry={entry}/>}
            </li>
          ))}

          <li className="relative min-w-0 py-2">
            <span aria-hidden="true" className="absolute -left-[39px] top-2 flex h-7 w-7 items-center justify-center rounded-full border border-border bg-card text-muted-foreground ring-4 ring-card sm:-left-[47px]">
              <CheckCircle2 size={15} />
            </span>
            <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-2">
              <div className="min-w-0">
                <h4 className="text-sm font-semibold">Original record submitted</h4>
                <p className="mt-1 text-sm text-muted-foreground">
                  Recorded by{" "}
                  <span className="font-medium text-foreground break-words">
                    {record.recordedBy || record.approvedBy || "Recorder unavailable"}
                  </span>
                </p>
              </div>
              <p className="text-xs text-muted-foreground sm:pt-0.5">{dateLabel(record.timestamp)}</p>
            </div>
          </li>
        </ol>
      )}
    </section>
  );
}

// Audit display only. Use the historical values saved at the time of correction;
// the current wallet balance may have changed since then.
const auditMoney = value => typeof value === "number" && Number.isFinite(value) ? money(value) : "—";
const auditDifference = (before, after) => typeof before === "number" && Number.isFinite(before) &&
  typeof after === "number" && Number.isFinite(after) ? (Math.round(after * 100) - Math.round(before * 100)) / 100 : null;

function AuditDelta({ value, currency = false }) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return <span className="text-muted-foreground">—</span>;
  }
  const tone = value > 0 ? "text-emerald-700 dark:text-emerald-400" : value < 0 ? "text-red-600 dark:text-red-400" : "text-muted-foreground";
  const label = currency ? signed(value) : `${value > 0 ? "+" : value < 0 ? "−" : ""}${money(Math.abs(value))}`;
  return <span className={`font-semibold tabular-nums ${tone}`}>{label}</span>;
}

function AuditCorrection({ entry }) {
  const rows = Array.isArray(entry.changes) ? entry.changes : [];
  const totalChange = auditDifference(entry.previousTotal, entry.newTotal);

  return (
    <article className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-x-5 gap-y-2 border-b border-border px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold tracking-tight">Collection correction {entry.revision}</h4>
          <p className="mt-1 text-sm text-muted-foreground">
            Corrected by{" "}
            <span className="font-medium text-foreground break-words">
              {entry.editedByName || entry.editedByUid || "Editor unavailable"}
            </span>
          </p>
        </div>
        <p className="text-xs text-muted-foreground sm:pt-0.5">{dateLabel(entry.editedAt)}</p>
      </header>

      <div className="space-y-5 p-4 sm:p-5">
        <div className="rounded-r-lg border-l-[3px] border-primary/50 bg-secondary/35 px-4 py-3">
          <h5 className="text-xs font-semibold text-foreground">Reason for correction</h5>
          <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
            {entry.reason || "Reason not recorded"}
          </p>
        </div>

        <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-2.5">
            <h5 className="text-sm font-semibold">Collection changes <span className="font-normal text-muted-foreground">(GHS)</span></h5>

            {/* Tables stay compact on wider screens; small screens use labeled
                rows so the user can read every figure without horizontal scrolling. */}
            <div className="hidden overflow-x-auto rounded-lg border border-border lg:block">
              <table className="w-full border-collapse text-sm">
                <thead className="bg-secondary/50 text-xs font-medium text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-3 text-left font-medium">Collection</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium whitespace-nowrap">Before</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium whitespace-nowrap">After</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium whitespace-nowrap">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(change => (
                    <tr key={change.ledgerId || change.collectionFieldId + "-" + (change.walletId || "")} className="border-t border-border">
                      <th scope="row" className="px-3 py-3 text-left font-medium break-words">{change.collectionName}{change.walletName && <span className="mt-1 block text-xs font-normal text-muted-foreground">{change.walletName}</span>}</th>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-muted-foreground">{auditMoney(change.oldAmount)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-medium tabular-nums">{auditMoney(change.newAmount)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-right"><AuditDelta value={auditDifference(change.oldAmount, change.newAmount)} /></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-border bg-secondary/30 font-semibold">
                  <tr>
                    <th scope="row" className="px-3 py-3 text-left">Total collections</th>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{auditMoney(entry.previousTotal)}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{auditMoney(entry.newTotal)}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-right"><AuditDelta value={totalChange} /></td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <dl className="divide-y divide-border overflow-hidden rounded-lg border border-border lg:hidden">
              {rows.map(change => (
                <div key={change.ledgerId || change.collectionFieldId + "-" + (change.walletId || "")} className="space-y-3 p-3.5">
                  <dt className="break-words text-sm font-medium">{change.collectionName}{change.walletName && <span className="mt-1 block text-xs font-normal text-muted-foreground">{change.walletName}</span>}</dt>
                  <dd><AuditAmounts before={change.oldAmount} after={change.newAmount} delta={auditDifference(change.oldAmount, change.newAmount)} /></dd>
                </div>
              ))}
              <div className="space-y-3 bg-secondary/30 p-3.5">
                <dt className="text-sm font-semibold">Total collections</dt>
                <dd><AuditAmounts before={entry.previousTotal} after={entry.newTotal} delta={totalChange} /></dd>
              </div>
            </dl>
          </div>

          <div className="min-w-0 space-y-2.5">
            <h5 className="text-sm font-semibold">Wallet reconciliation</h5>
            {(Array.isArray(entry.walletAdjustments) ? entry.walletAdjustments : [entry]).map((adjustment, index) => (
            <div key={adjustment.walletId || index} className="overflow-hidden rounded-lg border border-border bg-secondary/20">
              <div className="flex items-start gap-2.5 border-b border-border px-4 py-3">
                <Wallet size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium">{adjustment.walletName || "Original wallet"}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Recorded balance at this correction</p>
                </div>
              </div>
              <dl className="space-y-3 px-4 py-3.5 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <dt className="text-muted-foreground">Balance before</dt>
                  <dd className="font-medium tabular-nums">GH₵ {auditMoney(adjustment.previousWalletBalance)}</dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <dt className="text-muted-foreground">Balance after</dt>
                  <dd className="font-semibold tabular-nums">GH₵ {auditMoney(adjustment.newWalletBalance)}</dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-border pt-3">
                  <dt className="font-medium">Net adjustment</dt>
                  <dd><AuditDelta value={adjustment.walletDelta} currency /></dd>
                </div>
              </dl>
            </div>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}

function AuditAmounts({ before, after, delta }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
      <div>
        <span className="block text-xs text-muted-foreground">Before</span>
        <span className="mt-0.5 block break-words tabular-nums text-muted-foreground">{auditMoney(before)}</span>
      </div>
      <div className="text-right">
        <span className="block text-xs text-muted-foreground">After</span>
        <span className="mt-0.5 block break-words font-semibold tabular-nums">{auditMoney(after)}</span>
      </div>
      <div className="col-span-2 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs text-muted-foreground">Change</span>
        <AuditDelta value={delta} />
      </div>
    </div>
  );
}
