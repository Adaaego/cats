import { httpsCallable } from "firebase/functions";
import { functions } from "../../firebase/firebase";
import { useAuth } from "../../firebase/authContext";
import { useOrganization } from "../../firebase/organizationContext";
import { createWorkspaceScope } from "../../Lib/firestoreScope";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowUpRight, Receipt, Wallet, CheckCircle } from "lucide-react";
import {
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../../firebase/firebase";
import FormField from "./FormField";
import WalletAllocationField from "./WalletAllocationField";
import { transactionSplitPayload } from "../../Lib/serviceWallets";
import { initializeAccounts, subscribeToAccounts, getAccountOptions, createCategory, createItem } from "../../Lib/accountService";

import { subscribeToObligations, outstanding, money, today } from "../../Lib/obligationService";

const EXCLUDED_EXPENSE_CODES = [];

const createMonthKey = (dateString) => {
  return dateString.slice(0, 7);
};

const normalizeWallet = (id, data) => ({
  id,
  name: data?.name || "",
  currentBalance:
    Number(data?.currentBalance ?? data?.value ?? data?.balance ?? 0) || 0,
});

const ExpenseForm = ({ onBack }) => {
  const workspace = useOrganization();
  const { authUser, userProfile, role } = useAuth();
  const officer = role === "data_entry";
  const recorderName = userProfile?.displayName || authUser?.displayName || authUser?.email || "";
  // The dashboard remounts forms when the authorized workspace changes.
  // Use that workspace for every reference, including related transaction records.
  const scope = createWorkspaceScope(workspace);

  // Settlement mode uses the original obligation's accounting references.
  const [mode, setMode] = useState("regular");
  const [obligations, setObligations] = useState([]);
  const [obligationId, setObligationId] = useState("");
  const [loadingObligations, setLoadingObligations] = useState(true);
  const [obligationError, setObligationError] = useState("");
  const settling = mode === "settlement";
  const selectedObligation = obligations.find(row => row.id === obligationId);
  const openObligations = obligations.filter(row => outstanding(row) > 0);

  useEffect(() => {
    if (!workspace.can("obligations.manage")) return;
    return subscribeToObligations(workspace,
      (rows) => {
        setObligations(rows);
        setLoadingObligations(false);
        setObligationError("");
      },
      (error) => {
        setObligationError(error.message);
        setLoadingObligations(false);
      }
    );
  }, []);

  const [accounts, setAccounts] = useState({ categories: [], items: [] });
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [accountError, setAccountError] = useState("");
  const [adding, setAdding] = useState("");
  const [newName, setNewName] = useState("");
  const [savingAccount, setSavingAccount] = useState(false);
  const [pendingSelection, setPendingSelection] = useState(null);

  useEffect(() => {
    let active = true;
    let unsubscribe;
    const fail = error => {
      if (!active) return;
      console.error(error);
      setAccountError("Unable to load accounting configuration. Reopen the form to retry.");
      setLoadingAccounts(false);
    };
    initializeAccounts(workspace).then(() => {
      if (!active) return;
      unsubscribe = subscribeToAccounts(workspace, data => {
        if (!active) return;
        setAccounts(data);
        setLoadingAccounts(false);
        setAccountError("");
      }, fail);
    }).catch(fail);
    return () => { active = false; unsubscribe?.(); };
  }, []);

  const [entryYear, setEntryYear] = useState(new Date().getFullYear());
  const expenseItems = useMemo(() => {
    const sourceExpenseItems = getAccountOptions(accounts, entryYear).expense;

    return Object.fromEntries(
      Object.entries(sourceExpenseItems)
        .map(([category, items]) => [
          category,
          items.filter((item) => !EXCLUDED_EXPENSE_CODES.includes(item.value)),
        ])

    );
  }, [accounts, entryYear]);

  const [walletList, setWalletList] = useState([]);
  const [walletSplits, setWalletSplits] = useState([]);
  const [loadingWallets, setLoadingWallets] = useState(true);

  const [formData, setFormData] = useState({
    date: today(),
    itemCategory: "",
    expenseType: "",
    amount: "",
    sourceWalletId: "",
    approvedBy: recorderName,
    paidBy: recorderName,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const unsubscribe = onSnapshot(
      scope.collection("wallets"),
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

  const categoryDefinition = accounts.categories.find(category =>
    category.type === "expense" && category.isActive && category.name === formData.itemCategory
  );

  // Wait for the shared subscription before selecting a newly saved record.
  useEffect(() => {
    if (!pendingSelection) return;
    if (pendingSelection.type === "category") {
      const category = accounts.categories.find(row => row.id === pendingSelection.id && row.isActive);
      if (!category) return;
      setFormData(prev => ({ ...prev, itemCategory: category.name, expenseType: "" }));
    } else {
      const item = accounts.items.find(row => row.id === pendingSelection.id && row.isActive);
      if (!item) return;
      setFormData(prev => ({ ...prev, expenseType: item.code }));
    }
    setPendingSelection(null);
  }, [accounts, pendingSelection]);

  const saveAccount = async () => {
    if (savingAccount || !newName.trim()) return;
    setSavingAccount(true);
    setErrorMsg("");
    try {
      const id = adding === "category"
        ? await createCategory(workspace, { name: newName, type: "expense" })
        : await createItem(workspace, { name: newName, categoryId: categoryDefinition?.id });
      setPendingSelection({ type: adding, id });
      setAdding("");
      setNewName("");
    } catch (error) {
      setErrorMsg(error.message || "Unable to save accounting configuration.");
    } finally {
      setSavingAccount(false);
    }
  };

  const accountBusy = loadingAccounts || savingAccount || !!pendingSelection || !!accountError;
  const accountEditor = kind => !workspace.can("accounts.manage") ? null : (
    <div className="space-y-2">
      {adding === kind ? (
        <div className="rounded-xl border border-border p-3 space-y-2">
          <input aria-label={`New ${kind} name`} value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); saveAccount(); } }}
            disabled={savingAccount} placeholder={`Enter ${kind} name`}
            className="w-full h-10 px-3 rounded-lg border border-border bg-background text-sm" />
          <div className="flex gap-2">
            <button type="button" disabled={savingAccount || !newName.trim()} onClick={saveAccount}
              className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50">
              {savingAccount ? "Saving..." : `Save ${kind}`}
            </button>
            <button type="button" disabled={savingAccount} onClick={() => { setAdding(""); setNewName(""); }}
              className="px-3 py-2 text-sm text-muted-foreground">Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" disabled={isLoading || accountBusy || !!adding || (kind === "item" && !categoryDefinition)}
          onClick={() => { setAdding(kind); setNewName(""); setErrorMsg(""); }}
          className="text-sm font-semibold text-primary disabled:opacity-50">
          + Add New {kind === "category" ? "Category" : "Item"}
        </button>
      )}
    </div>
  );

  const selectedWallet = useMemo(() => {
    return walletList.find((wallet) => wallet.id === formData.sourceWalletId);
  }, [walletList, formData.sourceWalletId]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    if (name === "date" && value) setEntryYear(Number(value.slice(0, 4)));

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
    if (!settling && (accountBusy || adding || !categoryDefinition || !selectedExpenseType?.accountItemId)) {
      setErrorMsg("Select an active expense category and item, and finish any pending changes.");
      return false;
    }
    if (!formData.date) {
      setErrorMsg("Please select a date");
      return false;
    }
    if (!settling && !formData.itemCategory) {
      setErrorMsg("Please select an expense category");
      return false;
    }
    if (!settling && !formData.expenseType) {
      setErrorMsg("Please select an expense type");
      return false;
    }
    if (!formData.amount || !Number.isFinite(Number(formData.amount)) || Number(formData.amount) <= 0) {
      setErrorMsg("Please enter a valid amount");
      return false;
    }
    const amount = Number(formData.amount);
    if (Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
      setErrorMsg("Enter an amount with up to two decimal places.");
      return false;
    }
    if (settling && (loadingObligations || obligationError || !selectedObligation ||
        amount > outstanding(selectedObligation) ||
        formData.date < selectedObligation.incurredDate || formData.date > today())) {
      setErrorMsg("Select an outstanding obligation, a valid payment date and an amount within its remaining balance.");
      return false;
    }
    if (!formData.sourceWalletId) {
      setErrorMsg("Please select a source");
      return false;
    }
    if (settling && !formData.paidBy.trim()) { setErrorMsg("Enter who handled the payment."); return; }
    if (!formData.approvedBy.trim()) {
      setErrorMsg("Please enter approver name");
      return false;
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isLoading || successMsg) return;
    if (!workspace.can("finance.create")) {
      setErrorMsg("You do not have permission to submit this form.");
      return;
    }
    if (isLoading || successMsg) return;
    setSuccessMsg("");
    setErrorMsg("");

    if (!validateForm()) return;

    if (!selectedWallet) {
      setErrorMsg("Selected wallet was not found");
      return;
    }

    setIsLoading(true);

    try {
      const amount = Math.round(Number(formData.amount) * 100) / 100;
      const expenseRef = scope.newDoc("expenses");
      const ledgerRef = scope.newDoc("unified_ledger");
      const walletRef = scope.doc("wallets", formData.sourceWalletId);
      const monthKey = createMonthKey(formData.date);

      // Use the validated server transaction for all splits and for officer entries.
      if (officer || (!settling && walletSplits.length > 0)) {
        await httpsCallable(functions, "submitOfficerEntry")({
          organizationId: workspace.organizationId, date: formData.date,
          walletId: formData.sourceWalletId, kind: "expense", amount, categoryId: categoryDefinition.id, accountItemId: selectedExpenseType.accountItemId, actor: formData.approvedBy,
          ...transactionSplitPayload(amount, formData.sourceWalletId, walletSplits, walletList),
        });
      } else await runTransaction(db, async (transaction) => {
        const walletSnap = await transaction.get(walletRef);
        let account;
        let settlement = null;

        // All transaction reads precede writes. Recheck the latest balance
        // so concurrent payments cannot over-settle the same obligation.
        if (settling) {
          const obligationRef = scope.doc("outstanding_obligations", obligationId);
          const snapshot = await transaction.get(obligationRef);
          if (!snapshot.exists()) throw new Error("Obligation no longer exists.");
          const row = snapshot.data();
          const remaining = outstanding(row);
          if (!Number.isFinite(remaining) || remaining <= 0 || amount > remaining) {
            throw new Error("Payment exceeds the current outstanding balance.");
          }
          if (formData.date < row.incurredDate || formData.date > today()) {
            throw new Error("Invalid obligation payment date.");
          }
          account = {
            categoryId: row.categoryId,
            accountItemId: row.accountItemId,
            itemCategory: row.itemCategory,
            expenseType: row.expenseType,
            expenseCode: row.expenseCode,
          };
          const paidAmount = Math.round((Number(row.paidAmount || 0) + amount) * 100) / 100;
          const outstandingAmount = Math.round((remaining - amount) * 100) / 100;
          settlement = { obligationRef, paidAmount, outstandingAmount };
        } else {
          const [categorySnap, itemSnap] = await Promise.all([
            transaction.get(scope.doc("account_categories", categoryDefinition.id)),
            transaction.get(scope.doc("account_items", selectedExpenseType.accountItemId)),
          ]);
          if (!categorySnap.exists() || !categorySnap.data().isActive ||
              !itemSnap.exists() || !itemSnap.data().isActive ||
              itemSnap.data().categoryId !== categoryDefinition.id ||
              itemSnap.data().type !== "expense" || categorySnap.data().type !== "expense") {
            throw new Error("The selected accounting item is no longer available.");
          }
          account = {
            categoryId: categorySnap.id,
            accountItemId: itemSnap.id,
            itemCategory: categorySnap.data().name,
            expenseType: itemSnap.data().name,
            expenseCode: itemSnap.data().code,
          };
        }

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

        const newBalance = settling ? Math.round((currentBalance - amount) * 100) / 100 : currentBalance - amount;
        const paymentRef = settling ? scope.doc("obligation_payments", expenseRef.id) : null;
        const paymentLink = settling ? { obligationId, obligationPaymentId: paymentRef.id } : {};

        const expenseData = {
          date: formData.date,
          ...account,
          ...paymentLink,
          amount,
          sourceWalletId: selectedWallet.id,
          sourceWalletName: selectedWallet.name,
          approvedBy: formData.approvedBy.trim(),
          submittedByUid: authUser.uid,
          timestamp: serverTimestamp(),
        };

        const ledgerData = {
          budgetCode: account.expenseCode,
          amount,
          entryType: "expense",
          date: formData.date,
          monthKey,
          walletId: selectedWallet.id,
          walletName: selectedWallet.name,
          sourceCollection: "expenses",
          sourceRecordId: expenseRef.id,
          categoryId: account.categoryId,
          accountItemId: account.accountItemId,
          itemCategory: account.itemCategory,
          expenseType: account.expenseType,
          ...paymentLink,
          approvedBy: formData.approvedBy.trim(),
          submittedByUid: authUser.uid,
          timestamp: serverTimestamp(),
        };

        if (settlement) {
          transaction.set(paymentRef, {
            obligationId,
            expenseId: expenseRef.id,
            ledgerId: ledgerRef.id,
            amount,
            date: formData.date,
            walletId: selectedWallet.id,
            walletName: selectedWallet.name,
            paidBy: formData.paidBy.trim(),
            submittedByUid: authUser.uid,
            approvedBy: formData.approvedBy.trim(),
            createdAt: serverTimestamp(),
          });
          transaction.update(settlement.obligationRef, {
            paidAmount: settlement.paidAmount,
            outstandingAmount: settlement.outstandingAmount,
            status: settlement.outstandingAmount === 0 ? "paid" : "partial",
            updatedAt: serverTimestamp(),
          });
        }
        transaction.set(expenseRef, expenseData);
        transaction.set(ledgerRef, ledgerData);
        transaction.update(walletRef, {
          previousBalance: currentBalance,
          currentBalance: newBalance,
          value: newBalance,
          lastUpdated: serverTimestamp(),
        });
      });

      setWalletSplits([]);
      setSuccessMsg(settling ? "Obligation payment recorded successfully!" : "Expense recorded successfully!");
      setObligationId("");
      setFormData({
        date: today(),
        itemCategory: "",
        expenseType: "",
        amount: "",
        sourceWalletId: "",
        approvedBy: recorderName,
    paidBy: recorderName,
      });

      setTimeout(() => {
        onBack();
      }, 1500);
    } catch (error) {
      setErrorMsg(error.message || "Failed to record expense. Please try again.");
      console.error("Error recording expense:", error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full flex justify-center animate-page-enter">
      <div className="w-full max-w-3xl">
        <button
          type="button"
          onClick={onBack}
          className="mb-5 text-primary hover:text-primary/80 font-semibold text-sm flex items-center gap-2"
        >
          <ArrowLeft size={15} />
          Back to entries
        </button>

        <div className="flex items-center justify-between gap-4 mb-6">
          <div><p className="eyebrow text-primary mb-2">Parish finances</p>
          <h2 className="page-heading">Record Expense</h2>
          <p className="page-description mt-2">Record and allocate church expenditure.</p></div>
          <div className="icon-container bg-destructive-soft text-destructive shrink-0"><Receipt size={24} /></div>
        </div>
        <div className="surface-card p-5 sm:p-8">

          {successMsg && (
            <div role="status" className="flex items-center gap-3 p-4 mb-6 bg-success-soft border border-success/20 rounded-xl text-success text-sm font-medium">
              <CheckCircle size={18} className="flex-shrink-0" />
              {successMsg}
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="p-4 mb-6 bg-destructive-soft border border-destructive/20 rounded-xl">
              <p className="text-destructive font-semibold text-sm">{errorMsg}</p>
            </div>
          )}

          {!settling && accountError && <p role="alert" className="mb-4 text-sm text-destructive">{accountError}</p>}
          {!settling && loadingAccounts && <p role="status" className="mb-4 text-sm text-muted-foreground">Loading accounting configuration...</p>}
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Choose whether this is a new expense or settlement of a liability. */}
            <div className="grid grid-cols-2 gap-2">
              {[["regular", "Regular expense"], ["settlement", "Obligation payment"]].filter(([value]) => value === "regular" || workspace.can("obligations.manage")).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={mode === value}
                  disabled={isLoading || !!successMsg || savingAccount || !!pendingSelection}
                  onClick={() => {
                    setMode(value);
                    setWalletSplits([]);
                    setObligationId("");
                    setAdding("");
                    setNewName("");
                    setErrorMsg("");
                    setFormData(prev => ({ ...prev, itemCategory: "", expenseType: "", amount: "" }));
                  }}
                  className={`rounded-xl border px-3 py-3 text-sm font-semibold ${mode === value ? "bg-primary text-primary-foreground border-primary" : "border-border"}`}>
                  {label}
                </button>
              ))}
            </div>
            {settling && (
              <div className="space-y-3">
                <label className="block text-sm font-semibold" htmlFor="expense-obligation">Outstanding obligation</label>
                <select id="expense-obligation" required value={obligationId}
                  disabled={isLoading || loadingObligations || !!obligationError}
                  onChange={event => {
                    setObligationId(event.target.value);
                    setFormData(prev => ({ ...prev, amount: "" }));
                    setErrorMsg("");
                  }}
                  className="w-full h-11 px-4 border border-border rounded-xl bg-card text-sm">
                  <option value="">{loadingObligations ? "Loading obligations..." : "Select obligation"}</option>
                  {openObligations.map(row => (
                    <option key={row.id} value={row.id}>{row.description} — {row.payee} — GHS {money(outstanding(row))}</option>
                  ))}
                </select>
                {obligationError && <p role="alert" className="text-destructive text-sm">{obligationError}</p>}
                {!loadingObligations && !obligationError && !openObligations.length && <p className="text-sm text-muted-foreground">No outstanding obligations available.</p>}
                {selectedObligation && (
                  <div className="rounded-xl border border-border p-4 space-y-2 text-sm">
                    <p className="font-semibold">{selectedObligation.itemCategory} / {selectedObligation.expenseType}</p>
                    <p>Outstanding: GHS {money(outstanding(selectedObligation))}</p>
                    <p>Remaining after payment: GHS {money(Math.max(0, outstanding(selectedObligation) - (Number(formData.amount) || 0)))}</p>
                    <button type="button" disabled={isLoading} className="text-primary font-semibold" onClick={() => setFormData(prev => ({ ...prev, amount: String(outstanding(selectedObligation)) }))}>Pay full balance</button>
                  </div>
                )}
              </div>
            )}
            <div className="flex items-center gap-3"><div className="icon-container bg-destructive-soft text-destructive"><Receipt size={20} /></div><div><h3 className="section-heading">Expense details</h3><p className="text-xs text-muted-foreground">Provide the transaction information.</p></div></div>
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

              {!settling && (
              <div className="space-y-2">
                <label htmlFor="expense-itemCategory" className="block text-sm font-semibold text-foreground">
                  Expense Category
                </label>
                <select
                  id="expense-itemCategory"
                  name="itemCategory"
                  value={formData.itemCategory}
                  onChange={handleInputChange}
                  disabled={isLoading || accountBusy || !!adding}
                  className="w-full h-11 px-4 border border-border rounded-xl bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                  required
                >
                  <option value="">Select expense category</option>
                  {expenseCategories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
                {accountEditor("category")}
              </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {!settling && (
              <div className="space-y-2">
                <label htmlFor="expense-expenseType" className="block text-sm font-semibold text-foreground">
                  Expense Type
                </label>
                <select
                  id="expense-expenseType"
                  name="expenseType"
                  value={formData.expenseType}
                  onChange={handleInputChange}
                  disabled={isLoading || accountBusy || !!adding || !formData.itemCategory}
                  className="w-full h-11 px-4 border border-border rounded-xl bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                  required
                >
                  <option value="">Select expense type</option>
                  {expenseTypes.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
                {accountEditor("item")}
              </div>
              )}

              <FormField
                label="Amount (GHS)"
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

            <div className="flex items-center gap-3 border-t border-border pt-6"><div className="icon-container"><Wallet size={20} /></div><div><h3 className="section-heading">Funding &amp; approval</h3><p className="text-xs text-muted-foreground">Select the source wallet and approving authority.</p></div></div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="expense-sourceWalletId" className="block text-sm font-semibold text-foreground">
                  Source Wallet
                </label>
                <select
                  id="expense-sourceWalletId"
                  name="sourceWalletId"
                  value={formData.sourceWalletId}
                  onChange={handleInputChange}
                  disabled={isLoading || loadingWallets || walletList.length === 0}
                  className="w-full h-11 px-4 border border-border rounded-xl bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                  required
                >
                  <option value="">
                    {loadingWallets
                      ? "Loading wallets..."
                      : walletList.length === 0
                      ? "No wallets available"
                      : "Select source wallet"}
                  </option>
                  {walletList.map((wallet) => (
                    <option key={wallet.id} value={wallet.id} disabled={walletSplits.some(split => split.walletId === wallet.id)}>
                      {wallet.name}
                    </option>
                  ))}
                </select>
              </div>

              {settling && <FormField label="Paid by" name="paidBy" type="text" value={formData.paidBy} onChange={handleInputChange} required disabled={isLoading} />}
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

            {!settling && (
            <WalletAllocationField wallets={walletList} primaryId={formData.sourceWalletId}
              rows={[{ fieldId: "amount", name: "Expense amount", amount: formData.amount }]}
              extras={walletSplits} onChange={setWalletSplits} entryType="expense"
              disabled={isLoading || !!successMsg || loadingWallets} />
            )}

            <div className="rounded-xl border border-destructive/15 bg-destructive-soft p-4" aria-live="polite">
              <div className="flex items-center gap-2 text-destructive"><ArrowUpRight size={18} /><span className="text-xs font-semibold uppercase tracking-wide">Expense amount</span></div>
              <p className="financial-value text-2xl text-destructive mt-2">GHS {(Number.isFinite(Number(formData.amount)) ? Number(formData.amount) : 0).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              <p className="text-xs text-muted-foreground mt-2">{walletSplits.length ? "This amount will be deducted from the selected wallets according to the allocation above." : selectedWallet ? `This amount will be deducted from ${selectedWallet.name} when saved.` : "Select a source wallet to allocate this expense."}</p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 pt-5 border-t border-border">
              <button
                type="button"
                onClick={onBack}
                disabled={isLoading}
                className="flex-1 px-4 py-3 border border-border rounded-xl text-foreground hover:bg-muted transition-colors font-semibold text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isLoading || !!successMsg || loadingWallets || walletList.length === 0 || (settling ? loadingObligations || !!obligationError || !selectedObligation : accountBusy || !!adding)}
                className="flex-[2] px-4 py-3 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
              >
                {isLoading ? "Saving..." : settling ? "Record Payment" : "Record Expense"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default ExpenseForm;
