import { Plus, Wallet, X } from "lucide-react";
import { calculateWalletAllocations, formatWalletAmount, parseAllocationCents } from "../../Lib/serviceWallets";

const fieldClass = "min-w-0 w-full rounded-lg border border-input bg-card px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60";

export default function WalletAllocationField({ wallets, primaryId, rows, extras, onChange, disabled, locked = false, entryType = "service" }) {
  const primary = wallets.find(wallet => wallet.id === primaryId);
  // Show why splitting is unavailable rather than hiding the action. The
  // same component is used in both admin and data entry workspaces.
  if (!primary) return <p className="text-xs text-muted-foreground">Select a wallet first to split this entry.</p>;
  if (!locked && wallets.length < 2 && !extras.length) {
    return <p className="text-xs text-muted-foreground">At least two parish wallets are needed to split an entry.</p>;
  }
  const allocation = calculateWalletAllocations(rows, primaryId, extras, !locked);
  const available = wallets.filter(wallet => wallet.id !== primaryId && !extras.some(extra => extra.walletId === wallet.id));

  return (
    <div className="min-w-0 space-y-3">
      {!extras.length ? (
        <button type="button" disabled={disabled || locked || !available.length}
          onClick={() => onChange([{ walletId: "", values: {} }])}
          className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-primary transition hover:bg-secondary disabled:opacity-50">
          <Plus size={16} /> Split across wallets
        </button>
      ) : (
        <div className="space-y-4 rounded-xl border border-border bg-secondary/15 p-4">
          <div>
            <h4 className="flex items-center gap-2 text-sm font-semibold"><Wallet size={17} className="text-primary" /> Wallet allocation</h4>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {entryType === "expense"
                ? `Enter the amount paid from each additional wallet. The remainder is deducted from ${primary.name}.`
                : entryType === "income"
                  ? `Enter the amount received into each additional wallet. ${primary.name} receives the remainder.`
                  : `Enter the amount from each collection for the additional wallets. ${primary.name} receives the remainder.`}
            </p>
            {locked && <p className="mt-1 text-xs text-muted-foreground">Only wallets used in the original submission can be corrected.</p>}
          </div>

          {extras.map((extra, index) => (
            <div key={index} className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-3 sm:p-4">
              <div className="flex items-end gap-2">
                <label className="min-w-0 flex-1 space-y-1.5 text-xs font-medium text-muted-foreground">
                  <span>Additional wallet {extras.length > 1 ? index + 1 : ""}</span>
                  <select value={extra.walletId} disabled={disabled || locked}
                    onChange={event => onChange(extras.map((item, i) => i === index ? { ...item, walletId: event.target.value } : item))}
                    className={fieldClass} required>
                    <option value="">Select wallet</option>
                    {wallets.filter(wallet => wallet.id !== primaryId && (wallet.id === extra.walletId || !extras.some(item => item.walletId === wallet.id))).map(wallet => (
                      <option key={wallet.id} value={wallet.id}>{wallet.name}</option>
                    ))}
                  </select>
                </label>
                {!locked && <button type="button" disabled={disabled} aria-label={"Remove additional wallet " + (index + 1)}
                  onClick={() => onChange(extras.filter((_, i) => i !== index))}
                  className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-destructive disabled:opacity-50">
                  <X size={16} />
                </button>}
              </div>

              {extra.walletId && (
                <div className="divide-y divide-border">
                  {rows.map(row => {
                    const cents = parseAllocationCents(row.amount);
                    if (entryType === "service" && !locked && cents === 0 && !extra.values[row.fieldId]) return null;
                    return (
                      <div key={row.fieldId} className="grid grid-cols-[minmax(0,1fr)_minmax(0,7.5rem)] items-center gap-3 py-2.5">
                        <label htmlFor={"wallet-split-" + index + "-" + row.fieldId} className="min-w-0 break-words text-sm">
                          {row.name}
                          <span className="block text-xs text-muted-foreground">{cents === null ? "Invalid total" : "Total GH₵ " + formatWalletAmount(cents)}</span>
                          {allocation.errors[row.fieldId] && <span role="alert" className="block text-xs text-destructive">{allocation.errors[row.fieldId]}</span>}
                        </label>
                        <input id={"wallet-split-" + index + "-" + row.fieldId} type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00"
                          value={extra.values[row.fieldId] ?? ""} disabled={disabled}
                          onChange={event => onChange(extras.map((item, i) => i === index ? { ...item, values: { ...item.values, [row.fieldId]: event.target.value } } : item))}
                          className={fieldClass + " text-right tabular-nums"} />
                      </div>
                    );
                  })}
                  <p className="flex items-center justify-between gap-3 pt-2.5 text-sm font-medium"><span>{entryType === "expense" ? "Paid from wallet" : "Allocated to wallet"}</span><span className="tabular-nums">{allocation.valid ? "GH₵ " + formatWalletAmount(allocation.totals.get(extra.walletId) || 0) : "—"}</span></p>
                </div>
              )}
            </div>
          ))}
          {!locked && extras.length < 4 && available.length > 0 && extras.every(extra => extra.walletId) && (
            <button type="button" disabled={disabled} onClick={() => onChange([...extras, { walletId: "", values: {} }])}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline disabled:opacity-50"><Plus size={16} /> Add another wallet</button>
          )}

          <div className="space-y-2 border-t border-border pt-3 text-sm">
            <h5 className="font-semibold">Allocation summary</h5>
            {[primaryId, ...extras.map(extra => extra.walletId)].filter(Boolean).map((id, index) => (
              <div key={id + "-" + index} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="break-words text-muted-foreground">{wallets.find(wallet => wallet.id === id)?.name || "Unavailable wallet"}{index === 0 ? " (remainder)" : ""}</span>
                <strong className="tabular-nums">{allocation.valid ? "GH₵ " + formatWalletAmount(allocation.totals.get(id)) : "—"}</strong>
              </div>
            ))}
            {!allocation.valid && <p role="alert" className="text-xs text-destructive">{allocation.error}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
