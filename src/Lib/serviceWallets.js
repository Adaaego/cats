/** Work in pesewas so wallet splits and totals remain exact. */
export const formatWalletAmount = cents => (cents / 100).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const parseAllocationCents = value => {
  const raw = String(value ?? "").trim() || "0";
  return /^\d+(\.\d{0,2})?$/.test(raw) && Number(raw) <= 100000000
    ? Math.round(Number(raw) * 100) : null;
};

// Each additional wallet has explicit amounts per collection. The primary
// wallet receives the remainder; the service is never posted more than once.
export function calculateWalletAllocations(rows, primaryId, extras, requirePositiveExtras = true) {
  const ids = [primaryId, ...extras.map(extra => extra.walletId)];
  const totals = new Map(ids.map(id => [id, 0]));
  const errors = {};
  let error = !primaryId ? "Select a destination wallet."
    : ids.some(id => !id) || new Set(ids).size !== ids.length ? "Select different destination wallets."
    : ids.length > 5 ? "Select up to five wallets." : "";
  const collections = rows.map(row => {
    const total = parseAllocationCents(row.amount);
    const parts = extras.map(extra => parseAllocationCents(extra.values[row.fieldId]));
    const valid = total !== null && parts.every(part => part !== null);
    const remainder = valid ? total - parts.reduce((sum, part) => sum + part, 0) : null;
    if (!valid || remainder < 0) {
      errors[row.fieldId] = valid ? "The split exceeds this collection." : "Enter valid amounts (up to two decimals).";
    }
    const amounts = [remainder, ...parts];
    const walletAllocations = ids.map((walletId, index) => {
      const amount = amounts[index];
      if (amount !== null && amount >= 0) totals.set(walletId, totals.get(walletId) + amount);
      return { walletId, amount: amount === null ? null : amount / 100 };
    });
    return { fieldId: row.fieldId, amount: total === null ? null : total / 100, walletAllocations };
  });
  if (!error && Object.keys(errors).length) error = "Review the collection allocations.";
  if (!error && requirePositiveExtras && extras.some(extra => totals.get(extra.walletId) <= 0)) {
    error = "Allocate a positive amount to each additional wallet or remove it.";
  }
  return { valid: !error, error, errors, totals, collections };
}

export function walletSplitPayload(payload, primaryId, extras, wallets) {
  if (!extras.length) return payload;
  const available = new Set(wallets.map(wallet => wallet.id));
  if (![primaryId, ...extras.map(extra => extra.walletId)].every(id => available.has(id))) {
    throw new Error("Select available destination wallets.");
  }
  const allocation = calculateWalletAllocations(payload.collections, primaryId, extras);
  if (!allocation.valid) throw new Error(allocation.error);
  return { ...payload, splitWalletIds: extras.map(extra => extra.walletId), collections: allocation.collections };
}

// Keep legacy service records usable without migrating them. Split postings
// are read from recorded snapshots; never allocate a legacy total twice.
export function collectionWalletPostings(record, collection) {
  if (record.walletAllocationVersion === 1) {
    const rows = collection.walletAllocations;
    const total = parseAllocationCents(collection.amount);
    const valid = Array.isArray(rows) && rows.length > 1 &&
      rows.every(row => row && typeof row.walletId === "string" && row.walletId &&
        typeof row.amount === "number" && parseAllocationCents(row.amount) !== null) &&
      new Set(rows.map(row => row.walletId)).size === rows.length &&
      total !== null && rows.reduce((sum, row) => sum + parseAllocationCents(row.amount), 0) === total;
    if (valid) return rows.filter(row => row.amount !== 0);
    // Keep income visible if an imported split is incomplete, but never
    // pretend that its money belongs to the primary wallet.
    return [{ walletId: "", walletName: "", amount: collection.amount }];
  }
  return [{ walletId: record.sourceWalletId || "", walletName: record.sourceWalletName || "", amount: collection.amount }];
}

export function serviceWalletName(record) {
  if (record.walletAllocationVersion === 1 && Array.isArray(record.walletAllocations)) {
    return record.walletAllocations.filter(wallet => Number(wallet.amount) > 0).map(wallet => wallet.walletName || "Wallet").join(", ")
      || record.walletAllocations.map(wallet => wallet.walletName || "Wallet").join(", ");
  }
  return record.sourceWalletName || "";
}

// Ordinary entries have only one financial amount. Reuse the service split
// calculator, but send a top-level allocation rather than collection fields.
export function transactionSplitPayload(amount, primaryId, extras, wallets) {
  if (!extras.length) return {};
  const result = walletSplitPayload({ collections: [{ fieldId: "amount", amount }] }, primaryId, extras, wallets);
  return { splitWalletIds: result.splitWalletIds, walletAllocations: result.collections[0].walletAllocations };
}

// A regular record contains the authoritative total once. The wallet-filtered
// ledger represents its portions, not duplicate copies of its total.
export function transactionWalletPostings(record) {
  return collectionWalletPostings(record, { amount: record.amount, walletAllocations: record.walletAllocations });
}
