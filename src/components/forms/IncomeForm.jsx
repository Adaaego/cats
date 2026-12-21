import { httpsCallable } from "firebase/functions";
import { functions } from "../../firebase/firebase";
import { useAuth } from "../../firebase/authContext";
import { useOrganization } from "../../firebase/organizationContext";
import { createWorkspaceScope } from "../../Lib/firestoreScope";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowDownLeft, TrendingUp, Wallet, CheckCircle } from "lucide-react";
import {
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../../firebase/firebase";
import FormField from "./FormField";
import WalletAllocationField from "./WalletAllocationField";
import FundSettlementForm from "./FundSettlementForm";
import { useFundOperation } from "../../Lib/outstandingFundsService";
import { parseAllocationCents } from "../../Lib/serviceWallets";
import { money, today } from "../../Lib/obligationService";
import { transactionSplitPayload } from "../../Lib/serviceWallets";
import { initializeAccounts, subscribeToAccounts, getAccountOptions, createCategory, createItem } from "../../Lib/accountService";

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

const RegularIncomeForm = ({ onBack, onSettle, initialPledge }) => {
  const workspace = useOrganization();
  const { authUser, userProfile, role } = useAuth();
  const officer = role === "data_entry";
  const runFunds = useFundOperation(workspace);
  const [pledge, setPledge] = useState(initialPledge);
  const [pledgeDetails, setPledgeDetails] = useState({ donor: "", description: "", outstandingAmount: "", dueDate: "" });
  const recorderName = userProfile?.displayName || authUser?.displayName || authUser?.email || "";
  // The dashboard remounts forms when the authorized workspace changes.
  // Use that workspace for every reference, including related transaction records.
  const scope = createWorkspaceScope(workspace);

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
  const incomeItems = useMemo(() => {
    const sourceIncomeItems = getAccountOptions(accounts, entryYear).income;

    return Object.fromEntries(
      Object.entries(sourceIncomeItems)
        .map(([category, items]) => [
          category,
          items.filter((item) => !EXCLUDED_INCOME_CODES.includes(item.value)),
        ])

    );
  }, [accounts, entryYear]);

  const [walletList, setWalletList] = useState([]);
  const [walletSplits, setWalletSplits] = useState([]);
  const [loadingWallets, setLoadingWallets] = useState(true);

  const [formData, setFormData] = useState({
    date: new Date().toISOString().split("T")[0],
    itemCategory: "",
    incomeType: "",
    amount: initialPledge ? "0" : "",
    sourceWalletId: "",
    recordedBy: recorderName,
  });
  const received = parseAllocationCents(formData.amount);
  const outstanding = parseAllocationCents(pledgeDetails.outstandingAmount);
  const noReceipt = pledge && received === 0;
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

  const incomeCategories = Object.keys(incomeItems || {});

  const incomeTypes = useMemo(() => {
    if (!formData.itemCategory) return [];
    return incomeItems[formData.itemCategory] || [];
  }, [formData.itemCategory, incomeItems]);

  const selectedIncomeType = useMemo(() => {
    return incomeTypes.find((item) => item.value === formData.incomeType);
  }, [incomeTypes, formData.incomeType]);

  const categoryDefinition = accounts.categories.find(category =>
    category.type === "income" && category.isActive && category.name === formData.itemCategory
  );

  // Wait for the shared subscription before selecting a newly saved record.
  useEffect(() => {
    if (!pendingSelection) return;
    if (pendingSelection.type === "category") {
      const category = accounts.categories.find(row => row.id === pendingSelection.id && row.isActive);
      if (!category) return;
      setFormData(prev => ({ ...prev, itemCategory: category.name, incomeType: "" }));
    } else {
      const item = accounts.items.find(row => row.id === pendingSelection.id && row.isActive);
      if (!item) return;
      setFormData(prev => ({ ...prev, incomeType: item.code }));
    }
    setPendingSelection(null);
  }, [accounts, pendingSelection]);

  const saveAccount = async () => {
    if (savingAccount || !newName.trim()) return;
    setSavingAccount(true);
    setErrorMsg("");
    try {
      const id = adding === "category"
        ? await createCategory(workspace, { name: newName, type: "income" })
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
        incomeType: "",
      }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }

    if (errorMsg) setErrorMsg("");
  };

  const validateForm = () => {
    if (accountBusy || adding || !categoryDefinition || !selectedIncomeType?.accountItemId) {
      setErrorMsg("Select an active income category and item, and finish any pending changes.");
      return false;
    }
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
    if (received === null || (!pledge && received === 0)) {
      setErrorMsg("Enter a valid amount with at most two decimal places.");
      return false;
    }
    if (pledge && (!outstanding || !pledgeDetails.donor.trim() || !pledgeDetails.description.trim() ||
        formData.date > today() || (pledgeDetails.dueDate && pledgeDetails.dueDate < formData.date))) {
      setErrorMsg("Enter the donor, description, a positive outstanding amount and valid dates.");
      return false;
    }
    if (!noReceipt && !formData.sourceWalletId) {
      setErrorMsg("Please select a source");
      return false;
    }
    if (!pledge && !formData.recordedBy.trim()) {
      setErrorMsg("Please enter recorder name");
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
    setSuccessMsg("");
    setErrorMsg("");

    if (!validateForm()) return;

    if (!noReceipt && !selectedWallet) {
      setErrorMsg("Selected wallet was not found");
      return;
    }

    setIsLoading(true);

    try {
      const amount = received / 100;
      // A pledge and its first actual receipt are recorded in one server
      // transaction. Never credit a wallet with the promised balance.
      if (pledge) {
        await runFunds({ action: "create", date: formData.date, amount,
          categoryId: categoryDefinition.id, accountItemId: selectedIncomeType.accountItemId,
          donor: pledgeDetails.donor.trim(), description: pledgeDetails.description.trim(),
          outstandingAmount: outstanding / 100, dueDate: pledgeDetails.dueDate,
          ...(!noReceipt ? { walletId: formData.sourceWalletId,
            ...transactionSplitPayload(amount, formData.sourceWalletId, walletSplits, walletList) } : {}) });
      } else {
        const incomeRef = scope.newDoc("incomes");
        const ledgerRef = scope.newDoc("unified_ledger");
        const walletRef = scope.doc("wallets", formData.sourceWalletId);
        const monthKey = createMonthKey(formData.date);

        // Use the validated server transaction for all splits and for officer entries.
        if (officer || walletSplits.length > 0) {
          await httpsCallable(functions, "submitOfficerEntry")({
            organizationId: workspace.organizationId, date: formData.date,
            walletId: formData.sourceWalletId, kind: "income", amount, categoryId: categoryDefinition.id, accountItemId: selectedIncomeType.accountItemId, actor: formData.recordedBy,
            ...transactionSplitPayload(amount, formData.sourceWalletId, walletSplits, walletList),
          });
        } else await runTransaction(db, async (transaction) => {
          const [walletSnap, categorySnap, itemSnap] = await Promise.all([
            transaction.get(walletRef),
            transaction.get(scope.doc("account_categories", categoryDefinition.id)),
            transaction.get(scope.doc("account_items", selectedIncomeType.accountItemId)),
          ]);
          if (!categorySnap.exists() || !categorySnap.data().isActive ||
              !itemSnap.exists() || !itemSnap.data().isActive ||
              itemSnap.data().categoryId !== categoryDefinition.id ||
              itemSnap.data().type !== "income" || categorySnap.data().type !== "income") {
            throw new Error("The selected accounting item is no longer available.");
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

          const newBalance = currentBalance + amount;

          const incomeData = {
            date: formData.date,
            categoryId: categoryDefinition.id,
            accountItemId: selectedIncomeType.accountItemId,
            itemCategory: formData.itemCategory,
            incomeType: selectedIncomeType?.label || "",
            incomeCode: selectedIncomeType?.value || "",
            amount,
            sourceWalletId: selectedWallet.id,
            sourceWalletName: selectedWallet.name,
            recordedBy: formData.recordedBy.trim(),
            submittedByUid: authUser.uid,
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
            categoryId: categoryDefinition.id,
            accountItemId: selectedIncomeType.accountItemId,
            itemCategory: formData.itemCategory,
            incomeType: selectedIncomeType?.label || "",
            recordedBy: formData.recordedBy.trim(),
            submittedByUid: authUser.uid,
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

      }
      setSuccessMsg(pledge ? "Pledge recorded successfully!" : "Income recorded successfully!");
      setPledge(false);
      setPledgeDetails({ donor: "", description: "", outstandingAmount: "", dueDate: "" });
      setWalletSplits([]);
      setFormData({
        date: new Date().toISOString().split("T")[0],
        itemCategory: "",
        incomeType: "",
        amount: "",
        sourceWalletId: "",
        recordedBy: recorderName,
      });

      setTimeout(() => {
        onBack();
      }, 1500);
    } catch (error) {
      setErrorMsg(error.message || "Failed to record income. Please try again.");
      console.error("Error recording income:", error);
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
          <h2 className="page-heading">Record Income Entry</h2>
          <p className="page-description mt-2">Record and allocate church income.</p></div>
          <div className="icon-container bg-success-soft text-success shrink-0"><TrendingUp size={24} /></div>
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

          {accountError && <p role="alert" className="mb-4 text-sm text-destructive">{accountError}</p>}
          {loadingAccounts && <p role="status" className="mb-4 text-sm text-muted-foreground">Loading accounting configuration...</p>}
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-secondary/60 p-1">
              <button type="button" disabled={isLoading || !!successMsg} className="rounded-lg bg-card px-3 py-2.5 text-sm font-semibold text-primary shadow-sm">New income</button>
              <button type="button" disabled={isLoading || !!successMsg} onClick={onSettle} className="rounded-lg px-3 py-2.5 text-sm font-semibold text-muted-foreground hover:text-primary">Receive a pledge</button>
            </div>
            <div className="flex items-center gap-3"><div className="icon-container bg-success-soft text-success"><TrendingUp size={20} /></div><div><h3 className="section-heading">Income details</h3><p className="text-xs text-muted-foreground">Provide the transaction information.</p></div></div>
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
                <label htmlFor="income-itemCategory" className="block text-sm font-semibold text-foreground">
                  Income Category
                </label>
                <select
                  id="income-itemCategory"
                  name="itemCategory"
                  value={formData.itemCategory}
                  onChange={handleInputChange}
                  disabled={isLoading || accountBusy || !!adding}
                  className="w-full h-11 px-4 border border-border rounded-xl bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                  required
                >
                  <option value="">Select income category</option>
                  {incomeCategories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
                {accountEditor("category")}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="income-incomeType" className="block text-sm font-semibold text-foreground">
                  Income Type
                </label>
                <select
                  id="income-incomeType"
                  name="incomeType"
                  value={formData.incomeType}
                  onChange={handleInputChange}
                  disabled={isLoading || accountBusy || !!adding || !formData.itemCategory}
                  className="w-full h-11 px-4 border border-border rounded-xl bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                  required
                >
                  <option value="">Select income type</option>
                  {incomeTypes.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
                {accountEditor("item")}
              </div>

              <FormField
                label="Amount received (GHS)"
                type="number"
                name="amount"
                value={formData.amount}
                onChange={handleInputChange}
                placeholder="0.00"
                step="0.01"
                min={pledge ? "0" : "0.01"}
                required
                disabled={isLoading}
              />
            </div>

            <section className="rounded-xl border border-border overflow-hidden">
              <label className="flex items-start gap-3 p-4 cursor-pointer">
                <input type="checkbox" className="mt-1 accent-primary" checked={pledge} disabled={isLoading || !!successMsg}
                  onChange={e => {setPledge(e.target.checked); setErrorMsg("");}} />
                <span><span className="block text-sm font-semibold">Record outstanding amount</span>
                  <span className="block mt-1 text-xs text-muted-foreground">Use this when some or all of a promised contribution has not been received. Enter 0 as the amount received if nothing has been paid.</span></span>
              </label>
              {pledge && <fieldset disabled={isLoading || !!successMsg} className="min-w-0 border-t border-border p-4 space-y-4 animate-page-enter">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField label="Donor / source" name="donor" value={pledgeDetails.donor} onChange={e => setPledgeDetails(old => ({...old, donor:e.target.value}))} required />
                  <FormField label="Description" name="description" value={pledgeDetails.description} placeholder="e.g. Harvest pledge" onChange={e => setPledgeDetails(old => ({...old, description:e.target.value}))} required />
                  <FormField label="Outstanding amount (GHS)" type="number" min="0.01" step="0.01" name="outstandingAmount" value={pledgeDetails.outstandingAmount} onChange={e => setPledgeDetails(old => ({...old, outstandingAmount:e.target.value}))} required />
                  <FormField label="Expected payment date (optional)" type="date" name="dueDate" value={pledgeDetails.dueDate} onChange={e => setPledgeDetails(old => ({...old, dueDate:e.target.value}))} />
                </div>
                <div className="rounded-lg bg-secondary/50 p-3 space-y-2 text-sm tabular-nums">
                  <div className="flex justify-between gap-2"><span className="text-muted-foreground">Total pledged</span><strong>GHS {money(((received ?? 0) + (outstanding ?? 0))/100)}</strong></div>
                  <div className="flex justify-between gap-2"><span className="text-muted-foreground">Received now</span><strong>GHS {money((received ?? 0)/100)}</strong></div>
                  <div className="flex justify-between gap-2 border-t border-border pt-2"><span className="font-medium">Outstanding</span><strong className="text-primary">GHS {money((outstanding ?? 0)/100)}</strong></div>
                </div>
              </fieldset>}
            </section>

            {!noReceipt && <>
            <div className="flex items-center gap-3 border-t border-border pt-6"><div className="icon-container"><Wallet size={20} /></div><div><h3 className="section-heading">Destination wallets</h3><p className="text-xs text-muted-foreground">Allocate only the amount actually received.</p></div></div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="income-sourceWalletId" className="block text-sm font-semibold text-foreground">
                  Destination Wallet
                </label>
                <select
                  id="income-sourceWalletId"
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
                      : "Select destination wallet"}
                  </option>
                  {walletList.map((wallet) => (
                    <option key={wallet.id} value={wallet.id} disabled={walletSplits.some(split => split.walletId === wallet.id)}>
                      {wallet.name}
                    </option>
                  ))}
                </select>
              </div>

              {!pledge ? <FormField
                label="Recorded by"
                type="text"
                name="recordedBy"
                value={formData.recordedBy}
                onChange={handleInputChange}
                placeholder="Enter recorder name"
                required
                disabled={isLoading}
              /> : <div className="space-y-2"><p className="text-sm font-semibold">Recorded by</p><p className="text-sm py-2">{recorderName}</p></div>}
            </div>

            <WalletAllocationField wallets={walletList} primaryId={formData.sourceWalletId}
              rows={[{ fieldId: "amount", name: "Income amount", amount: formData.amount }]}
              extras={walletSplits} onChange={setWalletSplits} entryType="income"
              disabled={isLoading || !!successMsg || loadingWallets} />

            </>}
            {noReceipt && <p className="text-sm text-muted-foreground">No money has been received yet. This pledge will not change any wallet or income total.</p>}
            {!noReceipt && <div className="rounded-xl border border-success/15 bg-success-soft p-4" aria-live="polite">
              <div className="flex items-center gap-2 text-success"><ArrowDownLeft size={18} /><span className="text-xs font-semibold uppercase tracking-wide">Income amount</span></div>
              <p className="financial-value text-2xl text-success mt-2">+GHS {(Number.isFinite(Number(formData.amount)) ? Number(formData.amount) : 0).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              <p className="text-xs text-muted-foreground mt-2">{walletSplits.length ? "This amount will be credited to the selected wallets according to the allocation above." : selectedWallet ? `This amount will be added to ${selectedWallet.name} when saved.` : "Select a destination wallet to allocate this income."}</p>
            </div>}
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
                disabled={isLoading || accountBusy || !!adding || !!successMsg || (!noReceipt && (loadingWallets || walletList.length === 0))}
                className="flex-[2] px-4 py-3 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
              >
                {isLoading ? "Recording..." : pledge ? "Save pledge" : "Record Income"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default function IncomeForm({ onBack, initialPledge = false }) {
  const [settling, setSettling] = useState(false);
  return settling
    ? <FundSettlementForm direction="receive" onBack={() => setSettling(false)} />
    : <RegularIncomeForm initialPledge={initialPledge} onBack={onBack} onSettle={() => setSettling(true)} />;
}
