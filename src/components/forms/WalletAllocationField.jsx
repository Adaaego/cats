import { useId } from "react";
import { ArrowLeftRight, CheckCircle2, Plus, Wallet, X } from "lucide-react";
import { calculateWalletAllocations, formatWalletAmount, parseAllocationCents } from "../../Lib/serviceWallets";

const control = "min-w-0 w-full h-10 rounded-lg border border-input bg-card px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60";
const currency = value => value == null ? "—" : `GH₵ ${formatWalletAmount(value)}`;

export default function WalletAllocationField({ wallets, primaryId, rows, extras, onChange, disabled, locked = false, entryType = "service" }) {
  const uid = useId();
  const primary = wallets.find(wallet => wallet.id === primaryId);
  const available = wallets.filter(wallet => wallet.id !== primaryId && !extras.some(extra => extra.walletId === wallet.id));
  const allocation = calculateWalletAllocations(rows, primaryId, extras, !locked);
  const selected = extras.map((extra, index) => ({ ...extra, index, wallet: wallets.find(wallet => wallet.id === extra.walletId) }));
  const active = selected.filter(extra => extra.wallet);
  const selectedIds = [primaryId, ...extras.map(extra => extra.walletId)];
  const complete = !!primary && selected.every(extra => extra.wallet) && new Set(selectedIds).size === selectedIds.length;
  const validAmounts = !Object.keys(allocation.errors).length;
  // Even while an extra wallet has a zero allocation, show the computed
  // remainder. The existing calculator still decides whether saving is valid.
  const showTotals = complete && validAmounts;
  const amounts = rows.map(row => parseAllocationCents(row.amount));
  const total = amounts.every(amount => amount !== null) ? amounts.reduce((sum, amount) => sum + amount, 0) : null;
  const shownRows = rows.filter((row, index) => entryType !== "service" || locked || amounts[index] !== 0 ||
    extras.some(extra => !!extra.values[row.fieldId]));
  const expense = entryType === "expense";
  const validationMessage = extras.some(extra => !extra.walletId)
    ? "Select an additional wallet to finish the split."
    : allocation.error;

  function addWallet() {
    onChange([...extras, { walletId: "", values: {} }]);
  }
  function changeWallet(index, walletId) {
    onChange(extras.map((item, i) => i === index ? { ...item, walletId } : item));
  }
  function changeAmount(index, fieldId, value) {
    // Keep the exact controlled input values and payload shape used by the
    // validated submission/correction paths; this component only changes UI.
    onChange(extras.map((item, i) => i === index ? { ...item, values: { ...item.values, [fieldId]: value } } : item));
  }

  if (!primary) return <div className="flex flex-wrap items-center justify-between gap-2">
    <p className="text-xs text-muted-foreground">Select a wallet first to split this entry.</p>
    {!locked && extras.length > 0 && <button type="button" disabled={disabled} onClick={() => onChange([])} className="text-xs font-medium text-primary hover:underline">Clear split</button>}
  </div>;
  if (!locked && wallets.length < 2 && !extras.length) {
    return <p className="text-xs text-muted-foreground">At least two parish wallets are needed to split an entry.</p>;
  }
  if (!extras.length) return (
    <button type="button" disabled={disabled || locked || !available.length} onClick={addWallet}
      className="flex w-full items-center justify-between gap-3 rounded-lg border border-dashed border-border bg-card px-3.5 py-3 text-left transition hover:border-primary/60 hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-50">
      <span className="flex min-w-0 items-center gap-2.5">
        <ArrowLeftRight size={17} className="shrink-0 text-primary" />
        <span className="text-sm font-medium">Split across wallets</span>
      </span>
      <Plus size={17} className="shrink-0 text-primary" />
    </button>
  );

  return (
    <section aria-label="Wallet allocation" className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3.5">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><ArrowLeftRight size={18}/></div>
          <div>
            <h4 className="text-sm font-semibold">Split across wallets</h4>
            <p className="mt-0.5 text-xs text-muted-foreground">{expense ? "Choose where payments were made from." : "Choose where the money was received."}</p>
          </div>
        </div>
        {!locked && <button type="button" disabled={disabled} onClick={() => onChange([])} className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:opacity-50">Use one wallet</button>}
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        <div className="space-y-2">
          <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-border bg-secondary/35 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <Wallet size={17} className="shrink-0 text-primary"/>
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold">{primary.name}</p>
                <p className="text-xs text-muted-foreground">Main wallet · automatic remainder</p>
              </div>
            </div>
            <CheckCircle2 size={16} className="shrink-0 text-primary" aria-hidden="true"/>
          </div>
          {selected.map(extra => (
            <div key={extra.index} className="flex min-w-0 items-center gap-2">
              {!locked && <label className="sr-only" htmlFor={`${uid}-wallet-${extra.index}`}>Additional wallet {extra.index + 1}</label>}
              {locked ? (
                <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-sm">
                  <Wallet size={16} className="shrink-0 text-muted-foreground"/><span className="break-words">{extra.wallet?.name || "Unavailable wallet"}</span>
                </div>
              ) : (
                <>
                  <div className="min-w-0 flex-1">
                    <select id={`${uid}-wallet-${extra.index}`} value={extra.walletId} disabled={disabled}
                      onChange={event => changeWallet(extra.index, event.target.value)} className={control} required>
                      <option value="">Select additional wallet</option>
                      {wallets.filter(wallet => wallet.id !== primaryId && (wallet.id === extra.walletId || !extras.some(item => item.walletId === wallet.id))).map(wallet => (
                        <option key={wallet.id} value={wallet.id}>{wallet.name}</option>
                      ))}
                    </select>
                  </div>
                  <button type="button" disabled={disabled} aria-label={`Remove ${extra.wallet?.name || "additional wallet " + (extra.index + 1)}`}
                    onClick={() => onChange(extras.filter((_, i) => i !== extra.index))}
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition hover:bg-secondary hover:text-destructive disabled:opacity-50">
                    <X size={16}/>
                  </button>
                </>
              )}
            </div>
          ))}
          {!locked && extras.length < 4 && available.length > 0 && extras.every(extra => extra.walletId) && (
            <button type="button" disabled={disabled} onClick={addWallet} className="inline-flex items-center gap-1.5 rounded-md px-1 py-1 text-xs font-semibold text-primary hover:underline disabled:opacity-50">
              <Plus size={15}/> Add another wallet
            </button>
          )}
          {locked && <p className="text-xs text-muted-foreground">Only wallets in the original submission can be corrected.</p>}
        </div>

        {active.length > 0 ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-1">
              <h5 className="text-sm font-semibold">{entryType === "service" ? "Allocate collections" : "Allocate amount"}</h5>
              <span className="text-xs text-muted-foreground">Total: <strong className="font-semibold tabular-nums text-foreground">{currency(total)}</strong></span>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">Enter amounts for the additional wallets. The main wallet takes the remainder automatically.</p>
            <div className="divide-y divide-border rounded-lg border border-border">
              {shownRows.map((row, rowIndex) => {
                const cents = parseAllocationCents(row.amount);
                const calculated = allocation.collections.find(item => item.fieldId === row.fieldId);
                const left = calculated?.walletAllocations.find(part => part.walletId === primaryId)?.amount;
                const rowError = allocation.errors[row.fieldId];
                return (
                  <div key={row.fieldId} className="min-w-0 p-3 sm:p-4">
                    {entryType === "service" && <div className="mb-2 flex items-baseline justify-between gap-3">
                      <p className="min-w-0 break-words text-sm font-semibold">{row.name}</p>
                      <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">{currency(cents)}</span>
                    </div>}
                    <div className="space-y-2">
                      {active.map(extra => {
                        const inputId = `${uid}-amount-${rowIndex}-${extra.index}`;
                        return <div key={extra.index} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,8rem)] items-center gap-3">
                          <label htmlFor={inputId} className="min-w-0 break-words text-sm text-muted-foreground">
                            {extra.wallet.name}<span className="sr-only"> – {row.name}</span>
                          </label>
                          <div className="relative min-w-0">
                            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">GH₵</span>
                            <input id={inputId} type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00"
                              value={extra.values[row.fieldId] ?? ""} disabled={disabled} aria-invalid={!!rowError}
                              aria-describedby={rowError ? `${uid}-error-${rowIndex}` : undefined}
                              onChange={event => changeAmount(extra.index, row.fieldId, event.target.value)}
                              className={control + " pl-8 pr-2 text-right tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none " + (rowError ? "border-destructive" : "")}/>
                          </div>
                        </div>;
                      })}
                      <div className="flex min-w-0 items-center justify-between gap-3 rounded-md bg-primary/5 px-3 py-2">
                        <span className="min-w-0 break-words text-xs font-medium text-primary">{primary.name} <span className="font-normal text-muted-foreground">· remainder</span></span>
                        <strong className="shrink-0 text-sm font-semibold tabular-nums text-primary">{complete && !rowError && left != null ? currency(Math.round(left * 100)) : "—"}</strong>
                      </div>
                      {rowError && <p id={`${uid}-error-${rowIndex}`} role="alert" className="text-xs text-destructive">{rowError}</p>}
                    </div>
                  </div>
                );
              })}
              {!shownRows.length && <p className="px-3 py-4 text-sm text-muted-foreground">Enter collection amounts above to allocate them here.</p>}
            </div>
          </div>
        ) : <p className="text-xs text-muted-foreground">Choose an additional wallet to begin allocating amounts.</p>}

        <div className="rounded-lg border border-primary/15 bg-primary/5 p-3.5" aria-live="polite">
          <h5 className="mb-2.5 text-xs font-semibold text-foreground">{expense ? "Payment summary" : "Allocation summary"}</h5>
          <dl className="space-y-2 text-sm">
            {entryType === "service" && [primary, ...active.map(extra => extra.wallet)].map((wallet, index) => (
              <div key={wallet.id + "-" + index} className="flex min-w-0 items-baseline justify-between gap-3">
                <dt className="min-w-0 break-words text-muted-foreground">{wallet.name}</dt>
                <dd className="shrink-0 font-medium tabular-nums">{showTotals ? currency(allocation.totals.get(wallet.id)) : "—"}</dd>
              </div>
            ))}
            <div className={`flex items-baseline justify-between gap-3 ${entryType === "service" ? "border-t border-border pt-2.5" : ""}`}>
              <dt className="font-semibold">{expense ? "Total paid" : "Total allocated"}</dt>
              <dd className="text-base font-semibold tabular-nums text-primary">{showTotals ? currency(total) : "—"}</dd>
            </div>
          </dl>
          {allocation.valid ? (
            <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-primary"><CheckCircle2 size={14}/> Amounts match</p>
          ) : <p role="alert" className="mt-2 text-xs text-destructive">{validationMessage}</p>}
        </div>
      </div>
    </section>
  );
}
