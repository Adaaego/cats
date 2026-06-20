import { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { db } from "../firebase/firebase";
import { X, Plus } from "lucide-react";

const createWalletId = (name) =>
  String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const formatCurrency = (value) =>
  `GHS ${Number(value || 0).toLocaleString("en-GH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatDate = (value) => {
  if (!value) return "-";
  if (typeof value?.toDate === "function") {
    return value.toDate().toLocaleDateString("en-GH");
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return parsed.toLocaleDateString("en-GH");
};

const normalizeWallet = (id, data) => ({
  id,
  name: data?.name || "",
  currentBalance:
    Number(data?.currentBalance ?? data?.value ?? data?.balance ?? 0) || 0,
  previousBalance:
    Number(data?.previousBalance ?? data?.currentBalance ?? data?.value ?? 0) || 0,
  openingBalance:
    Number(data?.openingBalance ?? data?.currentBalance ?? data?.value ?? 0) || 0,
  lastUpdated: data?.lastUpdated || data?.updatedAt || data?.createdAt || null,
  createdAt: data?.createdAt || null,
});

const normalizeTransaction = (id, data) => {
  const entryType = String(
    data?.entryType || data?.type || data?.incomeExpense || ""
  ).toLowerCase();

  return {
    id,
    date: data?.date || data?.timestamp || data?.createdAt || null,
    description: data?.description || data?.category || data?.budgetCode || "Entry",
    type: entryType === "expense" ? "expense" : "income",
    amount: Number(data?.amount || data?.value || data?.total || 0) || 0,
    walletId: data?.walletId || createWalletId(data?.walletName || ""),
    walletName: data?.walletName || "",
    category: data?.category || data?.budgetCode || "-",
  };
};

const CreateWalletForm = ({ showForm, onSuccess, onCancel }) => {
  const [walletName, setWalletName] = useState("");
  const [walletValue, setWalletValue] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (isSaving) return;

    const trimmedName = walletName.trim();
    const parsedValue = Number(walletValue);

    if (!trimmedName) {
      setError("Please enter wallet name.");
      return;
    }

    if (!walletValue || Number.isNaN(parsedValue) || parsedValue < 0) {
      setError("Please enter a valid wallet value.");
      return;
    }

    const walletId = createWalletId(trimmedName);

    if (!walletId) {
      setError("Please enter a valid wallet name.");
      return;
    }

    try {
      setIsSaving(true);
      setError("");

      const walletRef = doc(db, "wallets", walletId);
      const existingWallet = await getDoc(walletRef);

      if (existingWallet.exists()) {
        setError("A wallet with this name already exists.");
        setIsSaving(false);
        return;
      }

      await setDoc(walletRef, {
        name: trimmedName,
        value: parsedValue,
        currentBalance: parsedValue,
        previousBalance: parsedValue,
        openingBalance: parsedValue,
        lastUpdated: serverTimestamp(),
        createdAt: serverTimestamp(),
      });

      setWalletName("");
      setWalletValue("");
      onSuccess();
    } catch (err) {
      console.error("Error creating wallet:", err);
      setError("Failed to create wallet. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setWalletName("");
    setWalletValue("");
    setError("");
    onCancel();
  };

  return (
    <div
      className={`grid transition-all duration-300 ease-out ${
        showForm ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
      }`}
    >
      <div className="overflow-hidden">
        <div
          className={`w-full sm:max-w-md bg-card rounded-xl p-5 sm:p-6 border-2 border-secondary shadow-sm transition-all duration-300 ease-out ${
            showForm
              ? "translate-y-0 scale-100"
              : "-translate-y-2 scale-[0.98] pointer-events-none"
          }`}
        >
          <h3 className="text-lg font-semibold text-foreground mb-5">Create Wallet</h3>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-foreground mb-2">
                Wallet Name
              </label>
              <input
                type="text"
                value={walletName}
                onChange={(e) => setWalletName(e.target.value)}
                placeholder="Bank Account"
                disabled={isSaving}
                className="w-full px-4 py-3 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-foreground mb-2">
                Opening Balance
              </label>
              <input
                type="number"
                value={walletValue}
                onChange={(e) => setWalletValue(e.target.value)}
                placeholder="530000"
                disabled={isSaving}
                className="w-full px-4 py-3 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={handleCancel}
                disabled={isSaving}
                className="px-4 py-2 rounded-lg border border-border text-sm font-semibold text-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90"
              >
                {isSaving ? "Saving..." : "Create Wallet"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

const BalancesTab = () => {
  const [walletList, setWalletList] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loadingWallets, setLoadingWallets] = useState(true);
  const [loadingTransactions, setLoadingTransactions] = useState(true);
  const [showCreateWallet, setShowCreateWallet] = useState(false);
  const [selectedWallet, setSelectedWallet] = useState(null);

  useEffect(() => {
    const unsubscribeWallets = onSnapshot(
      collection(db, "wallets"),
      (snapshot) => {
        const walletData = snapshot.docs
          .map((docSnap) => normalizeWallet(docSnap.id, docSnap.data()))
          .sort((a, b) => a.name.localeCompare(b.name));

        setWalletList(walletData);
        setLoadingWallets(false);
      },
      (error) => {
        console.error("Error loading wallets:", error);
        setLoadingWallets(false);
      }
    );

    const unsubscribeLedger = onSnapshot(
      collection(db, "unified_ledger"),
      (snapshot) => {
        const ledgerData = snapshot.docs
          .map((docSnap) => normalizeTransaction(docSnap.id, docSnap.data()))
          .sort((a, b) => {
            const aDate =
              typeof a.date?.toDate === "function"
                ? a.date.toDate().getTime()
                : new Date(a.date || 0).getTime();
            const bDate =
              typeof b.date?.toDate === "function"
                ? b.date.toDate().getTime()
                : new Date(b.date || 0).getTime();
            return bDate - aDate;
          });

        setTransactions(ledgerData);
        setLoadingTransactions(false);
      },
      (error) => {
        console.error("Error loading transactions:", error);
        setLoadingTransactions(false);
      }
    );

    return () => {
      unsubscribeWallets();
      unsubscribeLedger();
    };
  }, []);

  const loading = loadingWallets || loadingTransactions;

  const getBalanceChange = (wallet) => {
    const previous = Number(wallet.previousBalance || 0);
    const current = Number(wallet.currentBalance || 0);
    const change = current - previous;

    return {
      amount: Math.abs(change),
      isPositive: change >= 0,
      percentage:
        previous > 0 ? ((change / previous) * 100).toFixed(1) : "0.0",
    };
  };

  const filteredTransactions = useMemo(() => {
    if (!selectedWallet) return transactions;
    return transactions.filter((t) => t.walletId === selectedWallet);
  }, [transactions, selectedWallet]);

  const totalWalletsBalance = useMemo(
    () => walletList.reduce((sum, wallet) => sum + Number(wallet.currentBalance || 0), 0),
    [walletList]
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Wallets & Balances</h1>
        <p className="text-muted-foreground mt-1">
          Manage church financial wallets and track transactions
        </p>
      </div>

      <div className="bg-linear-to-r from-primary to-primary/80 rounded-xl p-6 text-primary-foreground shadow-lg">
        <p className="text-sm font-semibold opacity-90 uppercase">
          Total Balance Across All Wallets
        </p>
        <p className="text-4xl font-bold mt-2">{formatCurrency(totalWalletsBalance)}</p>
      </div>

      <div>
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-bold text-foreground">Wallets</h2>
          <button
            onClick={() => setShowCreateWallet((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground hover:bg-primary/90 rounded-lg font-semibold text-sm transition-colors"
          >
            {showCreateWallet ? (
              <>
                <X size={15} /> Cancel
              </>
            ) : (
              <>
                <Plus size={15} /> Create Wallet
              </>
            )}
          </button>
        </div>

        <div className="mb-4">
          <CreateWalletForm
            showForm={showCreateWallet}
            onSuccess={() => setShowCreateWallet(false)}
            onCancel={() => setShowCreateWallet(false)}
          />
        </div>

        {loadingWallets ? (
          <div className="text-center text-muted-foreground py-8">Loading wallets...</div>
        ) : walletList.length === 0 ? (
          <div className="bg-card border border-border rounded-xl p-10 text-center text-muted-foreground shadow-sm">
            No wallets created yet
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {walletList.map((wallet) => {
              const change = getBalanceChange(wallet);

              return (
                <div
                  key={wallet.id}
                  className="bg-card border border-border rounded-xl p-6 shadow-sm hover:shadow-md transition-shadow"
                >
                  <div className="flex justify-between items-start mb-4 gap-3">
                    <h3 className="font-bold text-foreground text-lg">{wallet.name}</h3>
                   
                  </div>

                  <p className="text-3xl font-bold text-foreground mb-4">
                    {formatCurrency(wallet.currentBalance)}
                  </p>

                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Change:</span>
                      <span className={change.isPositive ? "text-emerald-600" : "text-red-600"}>
                        {change.isPositive ? "+" : "-"}
                        {formatCurrency(change.amount)}
                      </span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Last Updated:</span>
                      <span>{formatDate(wallet.lastUpdated)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <div className="flex justify-between items-center mb-4 gap-4">
          <h2 className="text-xl font-bold text-foreground">Recent Transactions</h2>
          <select
            value={selectedWallet || ""}
            onChange={(e) => setSelectedWallet(e.target.value || null)}
            className="px-4 py-2 border border-border rounded-lg text-sm bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">All Wallets</option>
            {walletList.map((wallet) => (
              <option key={wallet.id} value={wallet.id}>
                {wallet.name}
              </option>
            ))}
          </select>
        </div>

        <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-muted border-b border-border">
                  <th className="px-6 py-3 text-left text-sm font-semibold text-foreground">Date</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-foreground">Description</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-foreground">Type</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-foreground">Amount</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-foreground">Wallet</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-foreground">Category</th>
                </tr>
              </thead>
              <tbody>
                {loadingTransactions ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-muted-foreground">
                      Loading transactions...
                    </td>
                  </tr>
                ) : filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-muted-foreground">
                      No transactions found
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((transaction) => (
                    <tr
                      key={transaction.id}
                      className="border-b border-border hover:bg-muted/50 transition-colors"
                    >
                      <td className="px-6 py-4 text-sm text-foreground">
                        {formatDate(transaction.date)}
                      </td>
                      <td className="px-6 py-4 text-sm text-foreground">
                        {transaction.description}
                      </td>
                      <td className="px-6 py-4 text-sm">
                        <span
                          className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${
                            transaction.type === "income"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-red-100 text-red-700"
                          }`}
                        >
                          {transaction.type === "income" ? "Income" : "Expense"}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm font-semibold">
                        <span
                          className={
                            transaction.type === "income"
                              ? "text-emerald-600"
                              : "text-red-600"
                          }
                        >
                          {transaction.type === "income" ? "+" : "-"}
                          {formatCurrency(transaction.amount)}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-muted-foreground">
                        {transaction.walletName || "-"}
                      </td>
                      <td className="px-6 py-4 text-sm text-muted-foreground">
                        {transaction.category}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BalancesTab;