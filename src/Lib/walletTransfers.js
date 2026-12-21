// Internal transfers change the location of cash, not its classification as
// income or expenditure. Share the movement calculation with cash reporting.
const milliseconds = value => value?.toDate?.().getTime() ?? new Date(value || 0).getTime();

export function recentWalletActivity(transactions, transfers, walletId) {
  const cash = transactions.filter(row => !walletId || row.walletId === walletId);
  const moved = transfers
    .filter(row => !walletId || [row.fromWalletId, row.toWalletId].includes(walletId))
    .map(row => ({
      id: "transfer-" + row.id,
      date: row.date,
      timestamp: row.timestamp,
      description: row.note || "Funds transferred",
      type: "transfer",
      amount: row.amount,
      walletName: row.fromWalletName + " → " + row.toWalletName,
      category: "Internal transfer",
      direction: walletId === row.fromWalletId ? "-" : walletId === row.toWalletId ? "+" : "",
    }));
  // Apply the limit after filtering so each wallet has ten recent entries.
  // Use original creation time to break ties for transactions on the same day.
  return [...cash, ...moved].sort((a, b) =>
    (milliseconds(b.date) || 0) - (milliseconds(a.date) || 0) ||
    (milliseconds(b.timestamp) || 0) - (milliseconds(a.timestamp) || 0) ||
    String(b.id).localeCompare(String(a.id))
  ).slice(0, 10);
}

export function transferMovement(transfers, walletId, include = () => true) {
  return transfers.reduce((sum, row) => {
    if (!include(row)) return sum;
    return sum + (row.toWalletId === walletId ? Number(row.amount) : 0)
      - (row.fromWalletId === walletId ? Number(row.amount) : 0);
  }, 0);
}
