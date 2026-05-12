import { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../../firebase/firebase";
import FormField from "./FormField";
import { createBudgetItems } from "../../Lib/budgetItems";

const EXCLUDED_INCOME_CODES = [
  "sunday-service",
  "children-service",
  "tithes",
  "monthly-offering",
];

const createMonthKey = (dateString) => {
  const date = new Date(dateString);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
};

const normalizeWallet = (id, data) => ({
  id,
  name: data?.name || "",
  currentBalance:
    Number(data?.currentBalance ?? data?.value ?? data?.balance ?? 0) || 0,
});

const IncomeForm = ({ onBack }) => {
  const currentYear = String(new Date().getFullYear());

  const incomeItems = useMemo(() => {
    const sourceIncomeItems = createBudgetItems(currentYear).income;

    return Object.fromEntries(
      Object.entries(sourceIncomeItems)
        .map(([category, items]) => [
          category,
          items.filter((item) => !EXCLUDED_INCOME_CODES.includes(item.value)),
        ])
        .filter(([, items]) => items.length > 0)
    );
  }, [currentYear]);

  const [walletList, setWalletList] = useState([]);
  const [loadingWallets, setLoadingWallets] = useState(true);

  const [formData, setFormData] = useState({
    date: new Date().toISOString().split("T")[0],
    itemCategory: "",
    incomeType: "",
    amount: "",
    sourceWalletId: "",
    approvedBy: "Finance Committee",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, "wallets"),
      (snapshot) => {
        const wallets = snapshot.docs
          .map((docSnap) => normalizeWallet(docSnap.id, docSnap.data()))
          .sort((a, b) => a.name.localeCompare(b.name));

        setWalletList(wallets);
        setLoadingWallets(false);
      },
      (error) => {
        console.error("Error loading wallets:", error);
        setLoadingWallets(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const incomeCategories = Object.keys(incomeItems || {});

  const incomeTypes = useMemo(() => {
    if (!formData.itemCategory) return [];
    return incomeItems[formData.itemCategory] || [];
  }, [formData.itemCategory, incomeItems]);

  const selectedIncomeType = useMemo(() => {
    return incomeTypes.find((item) => item.value === formData.incomeType);
  }, [incomeTypes, formData.incomeType]);

  const selectedWallet = useMemo(() => {
    return walletList.find((wallet) => wallet.id === formData.sourceWalletId);
  }, [walletList, formData.sourceWalletId]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;

    if (name === "itemCategory") {
      setFormData((prev) => ({
        ...prev,
        itemCategory: value,
        incomeType: "",
      }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }

    if (errorMsg) setErrorMsg("");
  };

  const validateForm = () => {
    if (!formData.date) {
      setErrorMsg("Please select a date");
      return false;
    }
    if (!formData.itemCategory) {
      setErrorMsg("Please select an income category");
      return false;
    }
    if (!formData.incomeType) {
      setErrorMsg("Please select an income type");
      return false;
    }
    if (!formData.amount || parseFloat(formData.amount) <= 0) {
      setErrorMsg("Please enter a valid amount");
      return false;
    }
    if (!formData.sourceWalletId) {
      setErrorMsg("Please select a source");
      return false;
    }
    if (!formData.approvedBy.trim()) {
      setErrorMsg("Please enter approver name");
      return false;
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSuccessMsg("");
    setErrorMsg("");

    if (!validateForm()) return;

    if (!selectedWallet) {
      setErrorMsg("Selected wallet was not found");
      return;
    }

    setIsLoading(true);

    try {
      const amount = parseFloat(formData.amount);
      const incomeRef = doc(collection(db, "incomes"));
      const ledgerRef = doc(collection(db, "unified_ledger"));
      const walletRef = doc(db, "wallets", formData.sourceWalletId);
      const monthKey = createMonthKey(formData.date);

      await runTransaction(db, async (transaction) => {
        const walletSnap = await transaction.get(walletRef);

        if (!walletSnap.exists()) {
          throw new Error("Selected wallet does not exist");
        }

        const walletData = walletSnap.data();
        const currentBalance =
          Number(
            walletData?.currentBalance ??
              walletData?.value ??
              walletData?.balance ??
              0
          ) || 0;

        const newBalance = currentBalance + amount;

        const incomeData = {
          date: formData.date,
          itemCategory: formData.itemCategory,
          incomeType: selectedIncomeType?.label || "",
          incomeCode: selectedIncomeType?.value || "",
          amount,
          sourceWalletId: selectedWallet.id,
          sourceWalletName: selectedWallet.name,
          approvedBy: formData.approvedBy.trim(),
          timestamp: serverTimestamp(),
        };

        const ledgerData = {
          budgetCode: selectedIncomeType?.value || "",
          amount,
          entryType: "income",
          date: formData.date,
          monthKey,
          walletId: selectedWallet.id,
          walletName: selectedWallet.name,
          sourceCollection: "incomes",
          sourceRecordId: incomeRef.id,
          itemCategory: formData.itemCategory,
          incomeType: selectedIncomeType?.label || "",
          approvedBy: formData.approvedBy.trim(),
          timestamp: serverTimestamp(),
        };

        transaction.set(incomeRef, incomeData);
        transaction.set(ledgerRef, ledgerData);
        transaction.update(walletRef, {
          previousBalance: currentBalance,
          currentBalance: newBalance,
          value: newBalance,
          lastUpdated: serverTimestamp(),
        });
      });

      setSuccessMsg("Income recorded successfully!");
      setFormData({
        date: new Date().toISOString().split("T")[0],
        itemCategory: "",
        incomeType: "",
        amount: "",
        sourceWalletId: "",
        approvedBy: "Finance Committee",
      });

      setTimeout(() => {
        onBack();
      }, 1500);
    } catch (error) {
      setErrorMsg("Failed to record income. Please try again.");
      console.error("Error recording income:", error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full flex justify-center px-4 py-6">
      <div className="w-full max-w-3xl space-y-8">
        <div>
          <button
            onClick={onBack}
            className="text-sm font-semibold text-primary hover:text-primary/80 transition-colors mb-4"
          >
            ← Back to Entries
          </button>
          <h2 className="text-3xl font-bold text-foreground">
            Record Income Entry
          </h2>
          <p className="text-muted-foreground mt-2">
            Record church income by category, type, and source
          </p>
        </div>

        {successMsg && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg">
            <p className="text-emerald-800 font-semibold text-sm">
              {successMsg}
            </p>
          </div>
        )}

        {errorMsg && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-red-800 font-semibold text-sm">{errorMsg}</p>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="bg-card rounded-xl border border-border p-8 space-y-6 shadow-sm"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <FormField
              label="Date"
              type="date"
              name="date"
              value={formData.date}
              onChange={handleInputChange}
              required
              disabled={isLoading}
            />

            <div className="space-y-2">
              <label className="block text-sm font-semibold text-foreground">
                Income Category
              </label>
              <select
                name="itemCategory"
                value={formData.itemCategory}
                onChange={handleInputChange}
                disabled={isLoading}
                className="w-full h-11 px-4 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-secondary focus:border-transparent transition-all text-sm"
                required
              >
                <option value="">Select income category</option>
                {incomeCategories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="block text-sm font-semibold text-foreground">
                Income Type
              </label>
              <select
                name="incomeType"
                value={formData.incomeType}
                onChange={handleInputChange}
                disabled={isLoading || !formData.itemCategory}
                className="w-full h-11 px-4 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-secondary focus:border-transparent transition-all text-sm"
                required
              >
                <option value="">Select income type</option>
                {incomeTypes.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <FormField
              label="Amount"
              type="number"
              name="amount"
              value={formData.amount}
              onChange={handleInputChange}
              placeholder="Enter amount"
              step="0.01"
              required
              disabled={isLoading}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="block text-sm font-semibold text-foreground">
                Source
              </label>
              <select
                name="sourceWalletId"
                value={formData.sourceWalletId}
                onChange={handleInputChange}
                disabled={isLoading || loadingWallets || walletList.length === 0}
                className="w-full h-11 px-4 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-secondary focus:border-transparent transition-all text-sm"
                required
              >
                <option value="">
                  {loadingWallets
                    ? "Loading wallets..."
                    : walletList.length === 0
                    ? "No wallets available"
                    : "Select source"}
                </option>
                {walletList.map((wallet) => (
                  <option key={wallet.id} value={wallet.id}>
                    {wallet.name}
                  </option>
                ))}
              </select>
            </div>

            <FormField
              label="Approved By"
              type="text"
              name="approvedBy"
              value={formData.approvedBy}
              onChange={handleInputChange}
              placeholder="Enter approver name or committee"
              required
              disabled={isLoading}
            />
          </div>

          <div className="flex gap-4 pt-6">
            <button
              type="submit"
              disabled={isLoading || loadingWallets || walletList.length === 0}
              className="flex-1 px-6 py-3 text-white rounded-lg font-semibold transition-colors disabled:opacity-50"
              style={{ backgroundColor: "#1C5181" }}
              onMouseEnter={(e) => {
                if (!isLoading) e.currentTarget.style.backgroundColor = "#17456d";
              }}
              onMouseLeave={(e) => {
                if (!isLoading) e.currentTarget.style.backgroundColor = "#1C5181";
              }}
            >
              {isLoading ? "Recording..." : "Record Income"}
            </button>
            <button
              type="button"
              onClick={onBack}
              disabled={isLoading}
              className="flex-1 px-6 py-3 bg-muted text-foreground hover:bg-muted/80 rounded-lg font-semibold transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default IncomeForm;