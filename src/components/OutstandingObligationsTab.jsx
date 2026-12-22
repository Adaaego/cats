import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Plus, ClipboardList, CheckCircle2, ChevronDown, Search, History, X, Pencil, ArrowDownLeft, ArrowUpRight, AlertCircle, RotateCcw } from "lucide-react";
import { useOrganization } from "../firebase/organizationContext";
import { disposeSubscriptions } from "../Lib/disposeSubscriptions";
import {
  subscribeToReceivables,
  subscribeToReceipts,
  remainingFunds,
  subscribeToFundCorrections,
  useFundOperation,
} from "../Lib/outstandingFundsService";
import {
  subscribeToObligations,
  subscribeToObligationPayments,
  outstanding,
  money,
  today,
} from "../Lib/obligationService";
import ObligationForm from "./forms/ObligationForm";
import IncomeForm from "./forms/IncomeForm";
import FundSettlementForm from "./forms/FundSettlementForm";

// Both registers use the same presentation while retaining their own
// Firestore collections, settlement forms and permissions.
const DIRECTIONS = {
  receive: {
    title: "Funds to receive",
    subtitle: "Pledges and promised contributions. Only receipts affect income and wallets.",
    register: "Pledge register",
    record: "Pledge",
    person: "Donor",
    amount: "Pledged",
    settled: "Received",
    balance: remainingFunds,
    amountField: "receivedAmount",
    dateField: "date",
    dateLabel: "Recorded",
    dueLabel: "Expected by",
    personField: "donor",
    accountField: "incomeType",
    historyId: "receivableId",
    historyTitle: "Receipt history",
    lastLabel: "Last receipt",
    action: "Record money received",
    detailsAction: "View receipts & corrections",
    historyAction: "View receipt history",
    correctAction: "Correct this receipt",
    correctTotal: "Correct pledged amount",
    add: "Record pledge",
    addPermission: "finance.create",
    subscribe: subscribeToReceivables,
    subscribeHistory: subscribeToReceipts,
    statuses: { unpaid: "Not received", partial: "Partially received", paid: "Fulfilled", waived: "Cancelled balance" },
  },
  pay: {
    title: "Funds to pay",
    subtitle: "Track amounts owed and payments made.",
    register: "Obligations register",
    record: "Obligation",
    person: "Payee",
    amount: "Committed",
    settled: "Paid",
    balance: outstanding,
    amountField: "paidAmount",
    dateField: "incurredDate",
    dateLabel: "Incurred",
    dueLabel: "Due date",
    personField: "payee",
    accountField: "expenseType",
    historyId: "obligationId",
    historyTitle: "Payment history",
    lastLabel: "Last payment",
    action: "Record payment made",
    detailsAction: "View payments & corrections",
    historyAction: "View payment history",
    correctAction: "Correct this payment",
    correctTotal: "Correct amount owed",
    add: "New obligation",
    addPermission: "obligations.manage",
    subscribe: subscribeToObligations,
    subscribeHistory: subscribeToObligationPayments,
    statuses: { unpaid: "Unpaid", partial: "Partially paid", paid: "Paid in full", waived: "Cancelled balance" },
  },
};

const fieldClass =
  "mt-1 block w-full min-w-0 rounded-lg border border-border bg-card px-3 py-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30";
const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2";
const amountClass = "tabular-nums whitespace-nowrap";

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value + "T12:00:00Z");
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function timestampLabel(value) {
  const date = value?.toDate?.();
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString("en-GB") : "";
}

function paymentAmount(row, config) {
  return Number(row[config.amountField] || 0);
}

/** Group by the remaining balance, not a stored status string. Live updates
 * move fully completed records to Settled without archiving or deleting data. */
function settlement(row, config, currentDate) {
  const balance = config.balance(row);
  const paid = paymentAmount(row, config);
  const waived = Number(row.waivedAmount || 0);
  const status = balance === 0 ? (waived > 0 ? "waived" : "paid") : paid > 0 ? "partial" : "unpaid";
  const overpaid = row.assessmentChargeId ? Math.max(0, Math.round((paid - Number(row.amount)) * 100) / 100) : 0;
  const zeroCharge = Boolean(row.assessmentChargeId) && Number(row.amount) === 0 && paid === 0;
  const overdue = balance > 0 && Boolean(row.dueDate) && row.dueDate < currentDate;
  // Never round a nearly settled balance up to a misleading 100%.
  const progress = status === "paid" ? 100 :
    Math.max(0, Math.min(99, Math.floor(paid / Number(row.amount) * 100) || 0));
  return { balance, paid, waived, status, overdue, progress, overpaid, zeroCharge };
}

function statusClass(status) {
  if (status === "paid") return "bg-success-soft text-success";
  if (status === "partial") return "bg-warning-soft text-warning";
  return "bg-secondary text-muted-foreground";
}

function Status({ item, config }) {
  return <div className="flex flex-wrap items-center gap-1.5">
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ${item.overpaid ? "bg-warning-soft text-warning" : statusClass(item.status)}`}>
      {item.status === "paid" && !item.overpaid && !item.zeroCharge && <CheckCircle2 size={12} aria-hidden="true" />}
      {item.overpaid ? "Overpaid" : item.zeroCharge ? "No amount due" : config.statuses[item.status]}
    </span>
    {item.overpaid > 0 && <span className="text-xs text-warning whitespace-nowrap">Overpaid GHS {money(item.overpaid)}</span>}
    {item.waived > 0 && <span className="text-xs text-muted-foreground whitespace-nowrap">Cancelled GHS {money(item.waived)}</span>}
    {item.overdue && <span className="inline-flex rounded-full bg-destructive-soft px-2.5 py-1 text-xs font-medium text-destructive">Overdue</span>}
  </div>;
}

function Progress({ item, config }) {
  return <div className="min-w-[112px] space-y-1.5">
    <div className="flex items-baseline justify-between gap-2">
      <span className={`${amountClass} font-medium ${item.paid > 0 ? "text-success" : "text-muted-foreground"}`}>{money(item.paid)}</span>
      <span className="text-xs text-muted-foreground tabular-nums">{item.progress}%</span>
    </div>
    <div
      role="progressbar"
      aria-label={`${config.settled} percentage`}
      aria-valuenow={item.progress}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-1.5 overflow-hidden rounded-full bg-secondary"
    >
      <div className={`h-full rounded-full transition-[width] motion-reduce:transition-none ${item.status === "paid" ? "bg-success" : "bg-primary"}`} style={{ width: `${item.progress}%` }} />
    </div>
  </div>;
}

function RecordIdentity({ row, config }) {
  return <div className="min-w-0 space-y-1 break-words">
    <p className="font-semibold text-foreground">{row.description || "—"}</p>
    {row.assessmentChargeId ? <p className="text-xs text-primary font-medium">Assessment · {formatDate(row.assessmentPeriodStart)} – {formatDate(row.assessmentPeriodEnd)}</p>
      : <p className="text-xs text-muted-foreground">{row[config.personField] || "—"}</p>}
    {row[config.accountField] && <p className="text-xs text-muted-foreground">{row[config.accountField]}</p>}
  </div>;
}

function RecordDates({ row, item, config, lastDate }) {
  return <div className="space-y-1">
    <p className={`whitespace-nowrap font-medium ${item.overdue ? "text-destructive" : "text-foreground"}`}>
      {row.dueDate ? formatDate(row.dueDate) : "No due date"}
    </p>
    <p className="text-xs text-muted-foreground whitespace-nowrap">{config.dateLabel}: {formatDate(row[config.dateField])}</p>
    {item.status === "paid" && lastDate && <p className="text-xs text-success whitespace-nowrap">{config.lastLabel}: {formatDate(lastDate)}</p>}
  </div>;
}

// The filled button is only for an actual incoming/outgoing payment.
// Corrections are opened through the history of the original record.
function Actions({ row, item, config, receive, expanded, toggle, onSettle, canRecord, canEdit }) {
  const Icon = receive ? ArrowDownLeft : ArrowUpRight;
  return <div className="flex w-full flex-col gap-2 xl:min-w-[212px]">
    {canRecord && item.balance > 0 && <button
      type="button"
      onClick={() => onSettle(row.id)}
      className={`${primaryButton} min-h-[44px] w-full justify-center whitespace-nowrap px-3`}
    ><Icon size={17} className="shrink-0" aria-hidden="true" /> {config.action}</button>}
    <button
      type="button"
      onClick={toggle}
      aria-expanded={expanded}
      aria-label={`${expanded ? "Close details" : canEdit ? config.detailsAction : config.historyAction} for ${row.description || config.record}`}
      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition hover:border-primary/30 hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <History size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />
      <span>{expanded ? "Close details" : canEdit ? config.detailsAction : config.historyAction}</span>
      <ChevronDown size={15} aria-hidden="true" className={`shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`} />
    </button>
  </div>;
}

function HistoryPanel({ row, item, entries, config, receive, ready, error, canEdit, openCorrection, corrections, auditError }) {
  const editable = canEdit && ready && !error;
  return <div className="rounded-xl border border-border bg-card p-4 sm:p-5 space-y-6 text-sm">
    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
      <div className="min-w-0">
        <p className="text-base font-semibold">{config.record} details</p>
        <p className="mt-1 text-xs text-muted-foreground">{config.record} recorded: {formatDate(row[config.dateField])}{row.recordedBy ? ` · ${row.recordedBy}` : ""}</p>
        <p className="mt-1 text-xs text-muted-foreground">{[row.itemCategory, row[config.accountField], row.frequency].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="rounded-lg bg-secondary/40 px-3 py-2">
        <p className="text-xs text-muted-foreground">{receive ? "Total pledged" : "Total owed"}</p>
        <p className="mt-1 font-semibold tabular-nums">GHS {money(row.amount)}</p>
      </div>
    </header>

    {row.assessmentChargeId && <section className="rounded-lg border border-border bg-secondary/30 p-4 space-y-2">
      <h4 className="font-semibold">Assessment calculation</h4>
      <p className="text-xs text-muted-foreground">{formatDate(row.assessmentPeriodStart)} – {formatDate(row.assessmentPeriodEnd)} · Configuration revision {row.assessmentConfigurationRevision}</p>
      <div className="flex flex-wrap justify-between items-center gap-2"><span>Eligible income GHS {money(row.assessmentBasisAmount)} × {row.assessmentRateBps / 100}%</span><strong className="tabular-nums">GHS {money(row.amount)}</strong></div>
      {item.overpaid > 0 && <p className="text-sm text-warning font-medium">GHS {money(item.overpaid)} was paid above the recalculated amount. Review with the receiving authority; no refund or credit has been recorded.</p>}
      <p className="text-xs text-muted-foreground">To correct the charge, correct the source income and refresh assessments. The paid amount is corrected using the payment history below.</p>
    </section>}
    <section className="space-y-3">
      <div>
        <h4 className="text-base font-semibold">{receive ? "Receipts already recorded" : "Payments already recorded"}</h4>
        {canEdit && <p className="mt-1 text-sm text-muted-foreground">{receive
          ? "Fix a previous receipt only if it was entered incorrectly."
          : "Fix a previous payment only if it was entered incorrectly."}</p>}
      </div>
      {error ? <p role="alert" className="text-destructive text-sm">Unable to load history: {error}</p>
        : !ready ? <p role="status" className="text-muted-foreground text-sm">Loading history…</p>
        : entries.length === 0 ? <p className="rounded-lg border border-border p-4 text-sm text-muted-foreground">No {receive ? "receipts" : "payments"} recorded yet.</p>
        : <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {entries.map((entry, index) => {
            const wallets = Array.isArray(entry.walletAllocations) ? entry.walletAllocations : [];
            const recordedAt = timestampLabel(entry.createdAt);
            return <li key={entry.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-success-soft text-success"><CheckCircle2 size={17} aria-hidden="true" /></div>
                <div className="min-w-0 space-y-1 break-words">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">{receive ? `Receipt ${index + 1}` : `Payment ${index + 1}`}
                    {receive && entry.initialReceipt && <span className="text-xs font-normal text-muted-foreground">Initial receipt</span>}
                    {entry.lastFundCorrectionId && <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">Corrected</span>}</p>
                  <p className="text-sm text-muted-foreground">{formatDate(entry.date)} · {entry.walletName || "Wallet not recorded"}</p>
                  {wallets.length > 1 && <ul className="space-y-0.5 text-xs text-muted-foreground">
                    {wallets.map((wallet, i) => <li key={wallet.walletId || i}>{wallet.walletName || "Wallet"} · GHS {money(wallet.amount)}</li>)}
                  </ul>}
                  {!receive && <p className="text-xs text-muted-foreground">Paid by: {entry.paidBy || "Not recorded"} · Approved by: {entry.approvedBy || "—"}</p>}
                  <p className="text-xs text-muted-foreground">Recorded by: {(receive ? entry.receivedBy : entry.recordedBy) || "Not recorded"}</p>
                  {recordedAt && <p className="text-xs text-muted-foreground">Recorded on: {recordedAt}</p>}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 sm:shrink-0 sm:flex-col sm:items-end">
                <p className={`font-semibold tabular-nums text-base ${receive ? "text-success" : "text-foreground"}`}>GHS {money(entry.amount)}</p>
                {editable && <button type="button" className={controlButton}
                  aria-label={`${config.correctAction}: ${formatDate(entry.date)}, GHS ${money(entry.amount)}`}
                  onClick={() => openCorrection("correct_settlement", row, entry)}>
                  <Pencil size={15} aria-hidden="true" /> {config.correctAction}
                </button>}
              </div>
            </li>;
          })}
        </ol>}
    </section>

    {canEdit && !row.assessmentChargeId && <section className="space-y-3 border-t border-border pt-5" aria-label="Other record changes">
      <h4 className="text-base font-semibold">Other record changes</h4>
      <div className="grid gap-3 xl:grid-cols-2">
        <div className="flex flex-col justify-between gap-3 rounded-lg border border-border p-4">
          <div>
            <p className="font-semibold">{receive ? "Wrong pledged amount?" : "Wrong amount owed?"}</p>
            <p className="mt-1 text-sm text-muted-foreground">Change the total {receive ? "promised by the donor" : "owed to the payee"}. This does not record money or change wallet balances.</p>
          </div>
          <button type="button" className={`${controlButton} self-start`} disabled={!editable} onClick={() => openCorrection("amend_commitment", row)}>
            <Pencil size={15} aria-hidden="true" /> {config.correctTotal}
          </button>
        </div>
        {(item.balance > 0 || item.waived > 0) && <div className="space-y-3 rounded-lg border border-border p-4">
          {item.balance > 0 && <div className="space-y-3">
            <div>
              <p className="font-semibold">Remaining balance no longer {receive ? "expected" : "owed"}?</p>
              <p className="mt-1 text-sm text-muted-foreground">Cancel GHS {money(item.balance)} only if it will not be {receive ? "received" : "paid"}. This is not a settlement.</p>
            </div>
            <button type="button" disabled={!editable} className={`${controlButton} border-destructive/30 text-destructive hover:bg-destructive-soft`} onClick={() => openCorrection("waive_remaining", row)}>
              <AlertCircle size={16} aria-hidden="true" /> Cancel unpaid balance
            </button>
          </div>}
          {item.waived > 0 && <div className={`space-y-3 ${item.balance > 0 ? "border-t border-border pt-3" : ""}`}>
            <div>
              <p className="font-semibold">Need to reopen a cancelled balance?</p>
              <p className="mt-1 text-sm text-muted-foreground">Restore GHS {money(item.waived)} as outstanding, without recording any money.</p>
            </div>
            <button type="button" disabled={!editable} className={controlButton} onClick={() => openCorrection("restore_waiver", row)}>
              <RotateCcw size={15} aria-hidden="true" /> Restore cancelled balance
            </button>
          </div>}
        </div>}
      </div>
    </section>}
    <CorrectionHistory corrections={corrections} auditError={auditError} config={config} />
  </div>;
}

const actionNames = {
  assessment_generated: "Assessment generated",
  assessment_recalculated: "Assessment recalculated",
  amend_commitment: "Correct pledged or owed amount",
  correct_settlement: "Correct recorded settlement",
  waive_remaining: "Cancel unpaid balance",
  restore_waiver: "Restore cancelled balance",
};
const controlButton = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold transition-colors hover:bg-secondary disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

function FundCorrectionDialog({ workspace, direction, config, draft, liveRow, onClose, onSaved }) {
  const { row, entry, action } = draft;
  const ref = useRef(null);
  const lock = useRef(false);
  const submit = useFundOperation(workspace);
  const wallets = entry ? (entry.walletAllocations?.length ? entry.walletAllocations :
    [{ walletId: entry.walletId, walletName: entry.walletName, amount: entry.amount }]) : [];
  const [amount, setAmount] = useState(String(row.amount));
  const [parts, setParts] = useState(() => wallets.map(wallet => String(wallet.amount)));
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const revision = row.fundRevision ?? 0;
  const stale = !liveRow || (liveRow.fundRevision ?? 0) !== revision;
  const parse = value => /^\d+(?:\.\d{1,2})?$/.test(value.trim()) && Number(value) <= 100000000
    ? Math.round(Number(value) * 100) : null;
  const paid = Math.round(paymentAmount(row, config) * 100);
  const waived = Math.round(Number(row.waivedAmount || 0) * 100);
  const committed = Math.round(Number(row.amount) * 100);
  const values = parts.map(parse);
  const total = values.reduce((sum, value) => sum + (value ?? 0), 0);
  const isCash = action === "correct_settlement";
  const isAmount = action === "amend_commitment";
  const isWaive = action === "waive_remaining";
  const nextCommitted = isAmount ? parse(amount) : committed;
  const nextPaid = isCash ? paid - Math.round(Number(entry.amount) * 100) + total : paid;
  const nextWaived = isWaive ? committed - paid : action === "restore_waiver" ? 0 : waived;
  const rawBalance = nextCommitted === null ? null : nextCommitted - nextPaid - nextWaived;
  const assessment = Boolean(row.assessmentChargeId);
  const nextBalance = assessment && rawBalance !== null ? Math.max(0, rawBalance) : rawBalance;
  const permittedOverpayment = !assessment || nextPaid <= Math.max(committed, paid);
  // Releasing a balance is not a payment; require explicit acknowledgement.
  const changed = isCash ? values.every(v => v !== null) && wallets.every(w => w.walletId) &&
    values.some((v, i) => v !== Math.round(wallets[i].amount * 100)) :
    isAmount ? nextCommitted > 0 && nextCommitted !== committed :
    isWaive ? committed - paid - waived > 0 : waived > 0;
  const valid = !stale && changed && total <= 10000000000 && nextBalance !== null &&
    nextBalance >= 0 && permittedOverpayment && nextPaid >= 0 && reason.trim().length >= 3 && reason.trim().length <= 500 && (!isWaive || confirmed);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  async function save(event) {
    event.preventDefault();
    if (!valid || lock.current || !workspace.can("finance.edit")) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await submit({ action, direction, caseId: row.id, expectedRevision: revision,
        reason: reason.trim(), ...(isAmount ? { amount: nextCommitted / 100 } : {}),
        ...(isCash ? { settlementId: entry.id, amount: total / 100,
          walletAllocations: wallets.map((wallet, i) => ({ walletId: wallet.walletId, amount: values[i] / 100 })) } : {}) });
      onSaved();
    } catch (err) {
      setError(err.message || "Unable to save correction.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <dialog ref={ref} aria-labelledby="fund-correction-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-xl overflow-y-auto rounded-xl border border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/40">
    <form onSubmit={save} className="space-y-5 p-5 sm:p-6">
      <header className="flex items-start justify-between gap-3">
        <div><h3 id="fund-correction-title" className="text-lg font-semibold">{isCash ? `Correct existing ${direction === "pay" ? "payment" : "receipt"}` : isAmount ? config.correctTotal : actionNames[action]}</h3>
          <p className="mt-1 text-sm text-muted-foreground break-words">{row.description} · {row[config.personField]}</p></div>
        <button type="button" disabled={busy} onClick={onClose} aria-label="Close correction" className={controlButton}><X size={16} /></button>
      </header>
      <div className={`rounded-lg border p-3 text-sm ${isWaive ? "border-destructive/20 bg-destructive-soft text-destructive" : "border-border bg-secondary/40 text-foreground"}`}>
        <p className="font-semibold">{isCash ? "This edits a previous transaction, not a new payment." : isAmount ? "This changes the total commitment only." : isWaive ? "No money will be recorded." : "This reopens the outstanding balance."}</p>
        <p className="mt-1">{isCash ? `Use "${config.action}" instead if more money has actually changed hands. This correction adjusts the original ledger and wallets.` :
          isAmount ? "Receipts, payments and wallet balances stay unchanged." :
          isWaive ? `GHS ${money((committed - paid - waived) / 100)} will no longer be outstanding. Only continue if the amount will not be ${direction === "pay" ? "paid" : "received"}.` :
          "Wallet balances and the ledger stay unchanged."}</p>
      </div>
      {isCash && <div className="rounded-lg border border-border p-3">
        <p className="text-xs text-muted-foreground">Original {direction === "pay" ? "payment" : "receipt"} · {formatDate(entry.date)}</p>
        <p className="mt-1 text-base font-semibold tabular-nums">GHS {money(entry.amount)}</p>
        <p className="mt-1 text-xs text-muted-foreground">Recorded by: {(direction === "pay" ? entry.recordedBy : entry.receivedBy) || "Not recorded"}</p>
      </div>}
      {isAmount && <label className="block text-sm font-medium">Corrected {config.amount.toLowerCase()} (GHS)
        <input required inputMode="decimal" type="text" value={amount} onChange={e => setAmount(e.target.value)} className={fieldClass} disabled={busy} />
      </label>}
      {isCash && <div className="space-y-3">
        <p className="text-sm font-medium">Original wallets · {formatDate(entry.date)}</p>
        {wallets.map((wallet, i) => <label key={wallet.walletId || i} className="block rounded-lg border border-border p-3 text-sm font-medium">{wallet.walletName || "Original wallet"}
          <span className="ml-2 text-xs font-normal text-muted-foreground">Previously GHS {money(wallet.amount)}</span>
          <input required inputMode="decimal" type="text" value={parts[i]} onChange={e => setParts(old => old.map((v, j) => i === j ? e.target.value : v))} className={fieldClass} disabled={busy} aria-label={`${wallet.walletName || "Wallet"} corrected amount`} />
        </label>)}
        <p className="flex justify-between gap-3 text-sm font-semibold"><span>Corrected {direction === "pay" ? "payment" : "receipt"}</span><span>GHS {values.every(v => v !== null) ? money(total / 100) : "—"}</span></p>
        {total === 0 && values.every(v => v !== null) && <p className="text-xs text-destructive">A zero correction removes the mistakenly recorded amount from cash totals; it does not represent a real refund.</p>}
      </div>}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-secondary/60 text-xs text-muted-foreground"><tr><th className="p-2.5 text-left font-medium">Balance preview (GHS)</th><th className="p-2.5 text-right font-medium">Before</th><th className="p-2.5 text-right font-medium">After</th></tr></thead>
          <tbody className="divide-y divide-border">{[
            [config.amount, committed, nextCommitted], [config.settled, paid, nextPaid],
            ["Cancelled", waived, nextWaived], ["Outstanding", assessment ? Math.max(0, committed - paid - waived) : committed - paid - waived, nextBalance],
            ...(assessment ? [["Overpaid", Math.max(0, paid - committed), rawBalance === null ? null : Math.max(0, -rawBalance)]] : []),
          ].map(([name, before, after]) => <tr key={name}><td className="p-2.5 font-medium">{name}</td><td className="p-2.5 text-right tabular-nums">{money(before / 100)}</td><td className="p-2.5 text-right tabular-nums">{after === null ? "—" : money(after / 100)}</td></tr>)}</tbody>
        </table>
      </div>
      {assessment && rawBalance < 0 && <p className="text-sm text-warning">Overpayment after correction: GHS {money(-rawBalance / 100)}.{!permittedOverpayment && " A correction cannot increase an overpayment."}</p>}
      {nextBalance !== null && nextBalance < 0 && <p role="alert" className="text-sm text-destructive">The corrected total cannot be less than amounts already settled and waived.</p>}
      <label className="block text-sm font-medium">Reason for {isWaive ? "cancellation" : action === "restore_waiver" ? "restoring balance" : "correction"}
        <textarea required minLength={3} maxLength={500} rows={3} value={reason} onChange={e => setReason(e.target.value)} disabled={busy} className={fieldClass} placeholder="Explain why this record needs to change…" />
      </label>
      {isWaive && <label className="flex items-start gap-3 rounded-lg border border-destructive/20 p-3 text-sm">
        <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} disabled={busy} className="mt-0.5 h-5 w-5 shrink-0 accent-primary" />
        <span>I confirm that this unpaid amount is no longer {direction === "pay" ? "owed" : "expected"}. No payment has been recorded by this action.</span>
      </label>}
      {stale && <p role="alert" className="text-sm text-destructive">This record has changed. Close and reopen the editor.</p>}
      {error && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
        <button type="button" disabled={busy} onClick={onClose} className={controlButton}>Cancel</button>
        <button type="submit" disabled={busy || !valid} className={`${isWaive ? "inline-flex items-center justify-center gap-2 rounded-lg bg-destructive px-4 py-2.5 text-sm font-semibold text-destructive-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40" : primaryButton} min-h-[44px] disabled:opacity-40 disabled:cursor-not-allowed`}>{busy ? "Saving…" : isWaive ? "Confirm cancellation" : action === "restore_waiver" ? "Restore balance" : isAmount ? "Save amount correction" : direction === "pay" ? "Save payment correction" : "Save receipt correction"}</button>
      </div>
    </form>
  </dialog>;
}

function CorrectionHistory({ corrections, auditError, config }) {
  return <section className="space-y-3 border-t border-border pt-4">
    <div className="flex items-center justify-between gap-3"><h4 className="flex items-center gap-2 font-semibold"><History size={16} className="text-primary" /> Audit history</h4>
      {corrections && <span className="text-xs text-muted-foreground">{corrections.length} changes</span>}</div>
    {auditError ? <p role="alert" className="text-xs text-destructive">{auditError}</p> : !corrections ? <p className="text-xs text-muted-foreground">Loading audit history…</p> : !corrections.length ? <p className="text-xs text-muted-foreground">No corrections recorded.</p> :
      corrections.map(event => <article key={event.id} className="space-y-3 rounded-lg border border-border p-3 sm:p-4">
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div><p className="font-semibold">{actionNames[event.actionType] || "Record correction"}</p>
            <p className="mt-1 text-xs text-muted-foreground">{event.editedBy || "—"} · {timestampLabel(event.editedAt) || "—"}</p></div>
          <span className="rounded-md bg-secondary px-2 py-1 text-xs text-muted-foreground">{event.settlementId ? "Cash correction" : "No cash movement"}</span>
        </header>
        <div className="rounded-md border-l-2 border-primary bg-secondary/40 p-3"><p className="text-xs font-semibold text-muted-foreground">Reason for change</p><p className="mt-1 break-words">{event.reason}</p></div>
        <div className="overflow-x-auto"><table className="w-full text-xs sm:text-sm">
          <thead><tr className="text-muted-foreground"><th className="p-2 text-left">Amount (GHS)</th><th className="p-2 text-right">Before</th><th className="p-2 text-right">After</th></tr></thead>
          <tbody className="divide-y divide-border">{[[config.amount, "amount"], [config.settled, "settled"], ["Cancelled", "waived"], ["Outstanding", "remaining"], ["Overpaid", "overpaid"]]
            .filter(([, key]) => event.before?.[key] !== event.after?.[key] || key === "remaining")
            .map(([name, key]) => <tr key={key}><td className="p-2 font-medium">{name}</td><td className="p-2 text-right tabular-nums">{money(event.before?.[key])}</td><td className="p-2 text-right tabular-nums">{money(event.after?.[key])}</td></tr>)}
          {event.basisAfter !== undefined && <tr><td className="p-2 font-medium">Eligible income</td><td className="p-2 text-right tabular-nums">{money(event.basisBefore)}</td><td className="p-2 text-right tabular-nums">{money(event.basisAfter)}</td></tr>}
          {event.settlementId && <tr><td className="p-2 font-medium">{config.settled} on {formatDate(event.settlementDate)}</td><td className="p-2 text-right tabular-nums">{money(event.settlementBefore)}</td><td className="p-2 text-right tabular-nums">{money(event.settlementAfter)}</td></tr>}</tbody>
        </table></div>
        {!!event.wallets?.length && <div className="space-y-1.5 rounded-lg bg-secondary/40 p-3"><p className="text-xs font-semibold text-muted-foreground">Wallet balance adjustments (GHS)</p>
          {event.wallets.filter(w => w.delta !== 0).map(w => <div key={w.walletId} className="flex flex-wrap justify-between gap-2 text-xs"><div><p className="font-medium">{w.walletName}</p><p className="mt-0.5 text-muted-foreground">Allocation: {money(w.amountBefore)} → {money(w.amountAfter)}</p><p className="text-muted-foreground">Wallet balance: {money(w.before)} → {money(w.after)}</p></div><span className={`font-semibold tabular-nums ${w.delta < 0 ? "text-destructive" : "text-success"}`}>{w.delta > 0 ? "+" : "−"}{money(Math.abs(w.delta))}</span></div>)}
        </div>}
      </article>)}
  </section>;
}

function FundsRegister({ workspace, direction, onAdd, onSettle }) {
  const config = DIRECTIONS[direction];
  const receive = direction === "receive";
  const [rows, setRows] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [historyReady, setHistoryReady] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [scope, setScope] = useState("outstanding");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("");
  const [due, setDue] = useState("");
  const [expanded, setExpanded] = useState("");
  const canRecord = workspace.can("finance.create");
  const canEdit = workspace.can("finance.edit");
  const [draft, setDraft] = useState(null);
  const [notice, setNotice] = useState("");
  const [corrections, setCorrections] = useState(null);
  const [auditError, setAuditError] = useState("");
  useEffect(() => {
    setCorrections(null);
    setAuditError("");
    if (!expanded) return;
    return subscribeToFundCorrections(workspace, expanded, direction, setCorrections,
      err => setAuditError(err.message || "Unable to load audit history."));
  }, [workspace.organizationId, expanded, direction]);

  function openCorrection(action, row, entry) {
    if (!canEdit) return;
    setNotice("");
    setDraft({ action, row, entry });
  }

  // Subscribe at parish scope; switching registers detaches both listeners.
  useEffect(() => {
    let active = true;
    setRows([]);
    setHistory([]);
    setLoading(true);
    setHistoryReady(false);
    setError("");
    setHistoryError("");
    const stop = config.subscribe(workspace, data => {
      if (active) { setRows(data); setLoading(false); setError(""); }
    }, err => {
      if (active) { setError(err.message); setLoading(false); }
    });
    const stopHistory = config.subscribeHistory(workspace, data => {
      if (active) { setHistory(data); setHistoryReady(true); setHistoryError(""); }
    }, err => {
      if (active) { setHistoryError(err.message); setHistoryReady(false); }
    });
    return () => {
      active = false;
      disposeSubscriptions(stop, stopHistory);
    };
  }, [workspace.organizationId, config]);

  const currentDate = today();
  const items = useMemo(() => rows.map(row => ({
    row, ...settlement(row, config, currentDate),
  })), [rows, config, currentDate]);

  // Aggregate the entire register, not just the currently filtered table.
  // Work in pesewas to avoid floating-point differences in summary balances.
  const totals = useMemo(() => {
    const sum = fn => items.reduce((n, item) => n + Math.round(fn(item) * 100), 0) / 100;
    return {
      committed: sum(item => Number(item.row.amount)),
      paid: sum(item => item.paid),
      balance: sum(item => item.balance),
      overdue: sum(item => item.overdue ? item.balance : 0),
      openCount: items.filter(item => item.balance > 0).length,
      settledCount: items.filter(item => item.balance === 0).length,
      paidCount: items.filter(item => item.status === "paid" && !item.overpaid && !item.zeroCharge).length,
      waived: sum(item => item.waived),
      overdueCount: items.filter(item => item.overdue).length,
    };
  }, [items]);

  const historyByRecord = useMemo(() => {
    const grouped = new Map();
    for (const entry of history) {
      const key = entry[config.historyId];
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(entry);
    }
    for (const entries of grouped.values()) {
      entries.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")) ||
        (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
    }
    return grouped;
  }, [history, config]);

  const categories = useMemo(() => [...new Map(rows
    .filter(row => row.categoryId)
    .map(row => [row.categoryId, row.itemCategory || row[config.accountField] || row.categoryId])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1])), [rows, config]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    // A record can be partially settled AND overdue. The overdue filter is
    // independent of progress, so neither fact hides the other.
    const filtered = items.filter(item => {
      const { row } = item;
      const matchesScope = scope === "settled" ? item.balance === 0 : item.balance > 0;
      const matchesStatus = scope === "settled" || status === "all" ||
        (status === "overdue" ? item.overdue : item.status === status);
      const matchesSearch = [row.description, row[config.personField], row.itemCategory, row[config.accountField]]
        .join(" ").toLowerCase().includes(q);
      return matchesScope && matchesStatus && matchesSearch &&
        (!category || row.categoryId === category) &&
        (!due || (row.dueDate && row.dueDate <= due));
    });
    const lastDate = row => historyReady ? historyByRecord.get(row.id)?.at(-1)?.date : undefined;
    return filtered.sort((a, b) => scope === "settled"
      ? String(lastDate(b.row) || b.row[config.dateField] || "").localeCompare(String(lastDate(a.row) || a.row[config.dateField] || ""))
      : Number(b.overdue) - Number(a.overdue) ||
        String(a.row.dueDate || "9999").localeCompare(String(b.row.dueDate || "9999")) ||
        String(b.row[config.dateField] || "").localeCompare(String(a.row[config.dateField] || "")));
  }, [items, config, scope, status, search, category, due, historyReady, historyByRecord]);

  function changeScope(next) {
    setScope(next);
    setStatus("all");
    setExpanded("");
  }

  function clearFilters() {
    setSearch("");
    setStatus("all");
    setCategory("");
    setDue("");
  }

  function rowProps(item) {
    const { row } = item;
    const entries = historyByRecord.get(row.id) || [];
    return {
      row, item, config, receive, entries,
      expanded: expanded === row.id,
      toggle: () => setExpanded(old => old === row.id ? "" : row.id),
      onSettle, canRecord, canEdit, openCorrection, corrections, auditError,
      lastDate: historyReady ? entries.at(-1)?.date : undefined,
      ready: historyReady, error: historyError,
    };
  }

  const cards = [
    [receive ? "Outstanding to receive" : "Outstanding to pay", totals.balance, "text-primary", `${totals.openCount} outstanding`],
    ["Overdue amount", totals.overdue, totals.overdue ? "text-destructive" : "text-foreground", `${totals.overdueCount} overdue`],
    [receive ? "Total received" : "Total paid", totals.paid, "text-success", `${totals.paidCount} fully settled`],
    [receive ? "Total pledged" : "Total obligations", totals.committed, "text-foreground", totals.waived > 0 ? `GHS ${money(totals.waived)} cancelled` : "All recorded commitments"],
  ];

  return <div className="space-y-5 animate-page-enter">
    {draft && <FundCorrectionDialog workspace={workspace} direction={direction} config={config} draft={draft}
      liveRow={rows.find(row => row.id === draft.row.id)} onClose={() => setDraft(null)}
      onSaved={() => { setDraft(null); setNotice("Change saved. The commitment and its audit history have been updated."); }} />}
    {notice && <p role="status" className="rounded-lg bg-success-soft p-3 text-sm text-success">{notice}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="section-heading">{config.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{config.subtitle}</p>
      </div>
      {workspace.can(config.addPermission) && <button type="button" onClick={onAdd} className={primaryButton}><Plus size={16} /> {config.add}</button>}
    </div>

    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(([label, value, color, subtitle], i) => <div key={label} className={`surface-card min-w-0 p-4 sm:p-5 ${i === 0 ? "ring-1 ring-primary/20" : ""}`}>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className={`financial-value mt-2 break-words text-xl ${color}`}>{loading || error ? "—" : `GHS ${money(value)}`}</p>
        {!loading && !error && <p className="mt-1.5 text-xs text-muted-foreground">{subtitle}</p>}
      </div>)}
    </div>

    <section className="surface-card min-w-0 overflow-hidden">
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="section-heading flex items-center gap-2"><ClipboardList size={18} className="text-primary" /> {config.register}</h3>
          {!loading && !error && <p className="text-xs text-muted-foreground">{visible.length} {visible.length === 1 ? "record" : "records"} · Amounts in GHS</p>}
        </div>
        <nav aria-label="Settlement status" className="flex gap-2 border-b border-border">
          {[["outstanding", "Outstanding", totals.openCount], ["settled", "Settled / closed", totals.settledCount]].map(([key, label, count]) =>
            <button type="button" key={key} aria-pressed={scope === key} onClick={() => changeScope(key)}
              className={`flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${scope === key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-primary"}`}>
              {label}<span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${scope === key ? "bg-primary/10 text-primary" : "bg-secondary text-muted-foreground"}`}>{loading || error ? "—" : count}</span>
            </button>)}
        </nav>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="min-w-0 text-xs font-medium text-muted-foreground">Search
            <div className="relative"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
              <input type="search" value={search} placeholder={`${config.person} or description`} className={`${fieldClass} pl-9`} onChange={e => setSearch(e.target.value)} />
            </div>
          </label>
          {scope === "outstanding" && <label className="min-w-0 text-xs font-medium text-muted-foreground">Status
            <select value={status} className={fieldClass} onChange={e => setStatus(e.target.value)}>
              <option value="all">All outstanding</option>
              <option value="unpaid">{config.statuses.unpaid}</option>
              <option value="partial">{config.statuses.partial}</option>
              <option value="overdue">Overdue</option>
            </select>
          </label>}
          <label className="min-w-0 text-xs font-medium text-muted-foreground">Category
            <select value={category} className={fieldClass} onChange={e => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {categories.map(([id, name]) => <option value={id} key={id}>{name}</option>)}
            </select>
          </label>
          <label className="min-w-0 text-xs font-medium text-muted-foreground">Due on or before
            <input type="date" value={due} className={fieldClass} onChange={e => setDue(e.target.value)} />
          </label>
        </div>
        {(search || status !== "all" || category || due) && <button type="button" onClick={clearFilters} className="text-xs font-medium text-primary hover:underline">Clear filters</button>}
      </div>

      {error ? <p role="alert" className="border-t border-border p-6 text-sm text-destructive">Unable to load the register: {error}</p>
        : loading ? <p role="status" className="border-t border-border py-12 text-center text-sm text-muted-foreground">Loading register…</p>
        : !visible.length ? <div className="border-t border-border px-4 py-12 text-center">
          <CheckCircle2 size={26} className="mx-auto mb-3 text-muted-foreground" />
          <p className="font-medium">{search || status !== "all" || category || due ? "No matching records" : scope === "settled" ? "No settled records yet" : "No outstanding funds"}</p>
          <p className="mt-1 text-sm text-muted-foreground">{scope === "settled" ? "Fully settled or cancelled records and their history will appear here." : "Unpaid and partially settled records appear here."}</p>
        </div> : <>
          {/* The same rows become stacked cards on small screens so users
              can read amounts and settlement status without horizontal scrolling. */}
          <div className="hidden overflow-x-auto border-t border-border xl:block">
            <table className="w-full min-w-[940px] text-left text-sm">
              <thead className="bg-secondary/60 text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">{config.record} / {config.person.toLowerCase()}</th>
                  <th scope="col" className="px-3 py-3 font-medium whitespace-nowrap">{config.dueLabel}</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">{config.amount}</th>
                  <th scope="col" className="px-3 py-3 font-medium">{config.settled}</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Outstanding</th>
                  <th scope="col" className="px-3 py-3 font-medium">Status</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visible.map(item => {
                  const props = rowProps(item);
                  return <Fragment key={item.row.id}>
                    <tr className="align-middle transition-colors hover:bg-secondary/20">
                      <td className="min-w-[165px] px-4 py-4"><RecordIdentity {...props} /></td>
                      <td className="px-3 py-4"><RecordDates {...props} /></td>
                      <td className={`px-3 py-4 text-right ${amountClass}`}>{money(item.row.amount)}</td>
                      <td className="px-3 py-4"><Progress {...props} /></td>
                      <td className={`px-3 py-4 text-right font-semibold ${amountClass} ${item.balance > 0 ? "text-foreground" : "text-muted-foreground"}`}>{money(item.balance)}</td>
                      <td className="px-3 py-4"><Status {...props} /></td>
                      <td className="px-4 py-4"><Actions {...props} /></td>
                    </tr>
                    {props.expanded && <tr><td colSpan={7} className="bg-secondary/30 p-4"><HistoryPanel {...props} /></td></tr>}
                  </Fragment>;
                })}
              </tbody>
            </table>
          </div>
          <div className="space-y-3 border-t border-border p-3 sm:p-4 xl:hidden">
            {visible.map(item => {
              const props = rowProps(item);
              return <article key={item.row.id} className="rounded-xl border border-border bg-card p-4 space-y-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <RecordIdentity {...props} />
                  <Status {...props} />
                </div>
                <div className="grid grid-cols-2 gap-3 rounded-lg bg-secondary/40 p-3">
                  <div><p className="text-xs text-muted-foreground">{config.amount} (GHS)</p><p className="mt-1 font-semibold tabular-nums">{money(item.row.amount)}</p></div>
                  <div><p className="text-xs text-muted-foreground">Outstanding (GHS)</p><p className="mt-1 font-semibold tabular-nums">{money(item.balance)}</p></div>
                  <div className="col-span-2"><p className="mb-1.5 text-xs text-muted-foreground">{config.settled} (GHS)</p><Progress {...props} /></div>
                </div>
                <div><p className="mb-1 text-xs text-muted-foreground">{config.dueLabel}</p><RecordDates {...props} /></div>
                <Actions {...props} />
                {props.expanded && <HistoryPanel {...props} />}
              </article>;
            })}
          </div>
        </>}
    </section>
  </div>;
}

// Data entry officers continue using the settlement selectors in their
// existing income and expense forms; this component does not change access.
export default function OutstandingObligationsTab() {
  const workspace = useOrganization();
  const [tab, setTab] = useState("receive");
  const [form, setForm] = useState(null);
  if (form?.kind === "pledge" && workspace.can("finance.create")) return <IncomeForm initialPledge onBack={() => setForm(null)} />;
  if (form?.kind === "obligation" && workspace.can("obligations.manage")) return <ObligationForm onBack={() => setForm(null)} />;
  if ((form?.kind === "pay" || form?.kind === "receive") && workspace.can("finance.create")) {
    return <FundSettlementForm direction={form.kind} initialId={form.id} onBack={() => setForm(null)} />;
  }
  return <div className="page-container min-w-0 space-y-6 animate-page-enter">
    <div>
      <p className="eyebrow text-primary">Parish finances</p>
      <h1 className="page-heading">Outstanding Funds</h1>
      <p className="page-description">Manage expected contributions and commitments separately from actual cash balances.</p>
    </div>
    <nav aria-label="Outstanding funds sections" className="inline-grid max-w-full grid-cols-2 gap-1 rounded-xl bg-secondary/60 p-1">
      {[["receive", "Funds to receive"], ["pay", "Funds to pay"]].map(([key, label]) =>
        <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}
          className={`rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors sm:px-4 ${tab === key ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-primary"}`}>{label}</button>)}
    </nav>
    <FundsRegister key={`${workspace.organizationId}:${tab}`} workspace={workspace} direction={tab}
      onAdd={() => setForm({ kind: tab === "receive" ? "pledge" : "obligation" })}
      onSettle={id => setForm({ kind: tab, id })} />
  </div>;
}
