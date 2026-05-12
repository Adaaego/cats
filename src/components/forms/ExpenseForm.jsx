import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CheckCircle } from "lucide-react";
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

const EXCLUDED_EXPENSE_CODES = [];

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

const ExpenseForm = ({ onBack }) => {
  const currentYear = String(new Date().getFullYear());

  const expenseItems = useMemo(() => {
    const sourceExpenseItems = createBudgetItems(currentYear).expense;

    return Object.fromEntries(
      Object.entries(sourceExpenseItems)
        .map(([category, items]) => [
          category,
          items.filter((item) => !EXCLUDED_EXPENSE_CODES.includes(item.value)),
        ])
        .filter(([, items]) => items.length > 0)
    );
  }, [currentYear]);

  const [walletList, setWalletList] = useState([]);
  const [loadingWallets, setLoadingWallets] = useState(true);

  const [formData, setFormData] = useState({
    date: new Date().toISOString().split("T")[0],
    itemCategory: "",
    expenseType: "",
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

  const expenseCategories = Object.keys(expenseItems || {});

  const expenseTypes = useMemo(() => {
    if (!formData.itemCategory) return [];
    return expenseItems[formData.itemCategory] || [];
  }, [formData.itemCategory, expenseItems]);

  const selectedExpenseType = useMemo(() => {
    return expenseTypes.find((item) => item.value === formData.expenseType);
  }, [expenseTypes, formData.expenseType]);

  const selectedWallet = useMemo(() => {
    return walletList.find((wallet) => wallet.id === formData.sourceWalletId);
  }, [walletList, formData.sourceWalletId]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;

    if (name === "itemCategory") {
      setFormData((prev) => ({
        ...prev,
        itemCategory: value,
        expenseType: "",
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
      setErrorMsg("Please select an expense category");
      return false;
    }
    if (!formData.expenseType) {
      setErrorMsg("Please select an expense type");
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
      const expenseRef = doc(collection(db, "expenses"));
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

        const newBalance = currentBalance - amount;

        const expenseData = {
          date: formData.date,
          itemCategory: formData.itemCategory,
          expenseType: selectedExpenseType?.label || "",
          expenseCode: selectedExpenseType?.value || "",
          amount,
          sourceWalletId: selectedWallet.id,
          sourceWalletName: selectedWallet.name,
          approvedBy: formData.approvedBy.trim(),
          timestamp: serverTimestamp(),
        };

        const ledgerData = {
          budgetCode: selectedExpenseType?.value || "",
          amount,
          entryType: "expense",
          date: formData.date,
          monthKey,
          walletId: selectedWallet.id,
          walletName: selectedWallet.name,
          sourceCollection: "expenses",
          sourceRecordId: expenseRef.id,
          itemCategory: formData.itemCategory,
          expenseType: selectedExpenseType?.label || "",
          approvedBy: formData.approvedBy.trim(),
          timestamp: serverTimestamp(),
        };

        transaction.set(expenseRef, expenseData);
        transaction.set(ledgerRef, ledgerData);
        transaction.update(walletRef, {
          previousBalance: currentBalance,
          currentBalance: newBalance,
          value: newBalance,
          lastUpdated: serverTimestamp(),
        });
      });

      setSuccessMsg("Expense recorded successfully!");
      setFormData({
        date: new Date().toISOString().split("T")[0],
        itemCategory: "",
        expenseType: "",
        amount: "",
        sourceWalletId: "",
        approvedBy: "Finance Committee",
      });

      setTimeout(() => onBack(), 1500);
    } catch (error) {
      setErrorMsg("Failed to record expense. Please try again.");
      console.error("Error saving expense:", error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full flex justify-center px-4 py-6">
      <div className="w-full max-w-3xl">
        <button
          onClick={onBack}
          className="mb-8 text-primary hover:text-primary/80 font-semibold text-sm flex items-center gap-2"
        >
          <ArrowLeft size={15} />
          Go Back
        </button>

        <div className="bg-card rounded-xl p-8 border border-border shadow-sm">
          <h2 className="text-3xl font-bold text-foreground mb-2">Record Expense</h2>
          <p className="text-muted-foreground text-sm mb-8">
            Add an expense entry by category, type, and source
          </p>

          {successMsg && (
            <div className="flex items-center gap-3 p-4 mb-6 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-sm font-medium">
              <CheckCircle size={18} className="flex-shrink-0" />
              {successMsg}
            </div>
          )}

          {errorMsg && (
            <div className="p-4 mb-6 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-red-800 font-semibold text-sm">{errorMsg}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-8">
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
                  Expense Category
                </label>
                <select
                  name="itemCategory"
                  value={formData.itemCategory}
                  onChange={handleInputChange}
                  disabled={isLoading}
                  className="w-full h-11 px-4 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-secondary focus:border-transparent transition-all text-sm"
                  required
                >
                  <option value="">Select expense category</option>
                  {expenseCategories.map((category) => (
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
                  Expense Type
                </label>
                <select
                  name="expenseType"
                  value={formData.expenseType}
                  onChange={handleInputChange}
                  disabled={isLoading || !formData.itemCategory}
                  className="w-full h-11 px-4 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-secondary focus:border-transparent transition-all text-sm"
                  required
                >
                  <option value="">Select expense type</option>
                  {expenseTypes.map((item) => (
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
                placeholder="0.00"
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
                placeholder="Name of approver"
                required
                disabled={isLoading}
              />
            </div>

            <div className="flex gap-3 pt-4">
              <button
                type="button"
                onClick={onBack}
                className="flex-1 px-4 py-3 border border-border rounded-lg text-foreground hover:bg-muted transition-colors font-semibold text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isLoading || loadingWallets || walletList.length === 0}
                className="flex-1 px-4 py-3 rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm text-white"
                style={{ backgroundColor: "#1C5181" }}
                onMouseEnter={(e) => {
                  if (!isLoading) e.currentTarget.style.backgroundColor = "#17456d";
                }}
                onMouseLeave={(e) => {
                  if (!isLoading) e.currentTarget.style.backgroundColor = "#1C5181";
                }}
              >
                {isLoading ? "Saving..." : "Record Expense"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default ExpenseForm;