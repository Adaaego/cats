import WalletTransfers, { WalletTransferForm } from "./WalletTransfers";
import { recentWalletActivity } from "../Lib/walletTransfers";
import { subscribeToReceivables, remainingFunds } from "../Lib/outstandingFundsService";
import { createWorkspaceScope } from "../Lib/firestoreScope";
import { useOrganization } from "../firebase/organizationContext";
import { disposeSubscriptions } from "../Lib/disposeSubscriptions";
import { useEffect, useMemo, useState } from "react";

import {
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";

import {
  subscribeToObligations,
  outstanding,
} from "../Lib/obligationService";

import {
  X,
  Plus,
  Wallet,
  ClipboardList,
  ArrowRightLeft,
} from "lucide-react";

/*
 * Creates a predictable Firestore document ID from the wallet name.
 *
 * Example:
 * "Main Bank Account" -> "main-bank-account"
 *
 * The wallet name itself is still stored separately for display.
 */
const createWalletId = (name) =>
  String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/*
 * Standard currency formatter used throughout the page.
 *
 * Keeping this in one place ensures balances and transaction amounts
 * always use the same Ghana Cedi formatting.
 */
const formatCurrency = (value) =>
  `GHS ${Number(value || 0).toLocaleString("en-GH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

/*
 * Supports both Firestore Timestamp values and standard JavaScript
 * date values because older records may use different date formats.
 */
const formatDate = (value) => {
  if (!value) return "-";

  if (typeof value?.toDate === "function") {
    return value.toDate().toLocaleDateString("en-GH");
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return "-";
  }

  return parsed.toLocaleDateString("en-GH");
};

/*
 * Wallet records have used slightly different balance field names
 * over time. Normalising them here gives the UI one consistent shape
 * regardless of which version of the record is being loaded.
 */
const normalizeWallet = (id, data) => ({
  id,
  name: data?.name || "",
  currentBalance:
    Number(
      data?.currentBalance ??
        data?.value ??
        data?.balance ??
        0
    ) || 0,
  previousBalance:
    Number(
      data?.previousBalance ??
        data?.currentBalance ??
        data?.value ??
        0
    ) || 0,
  openingBalance:
    Number(
      data?.openingBalance ??
        data?.currentBalance ??
        data?.value ??
        0
    ) || 0,
  lastUpdated:
    data?.lastUpdated ||
    data?.updatedAt ||
    data?.createdAt ||
    null,
  createdAt: data?.createdAt || null,
});

/*
 * Normalises ledger records so the transaction table does not need
 * to understand every historic field name used in Firestore.
 */
const normalizeTransaction = (id, data) => {
  const entryType = String(
    data?.entryType ||
      data?.type ||
      data?.incomeExpense ||
      ""
  ).toLowerCase();

  return {
    id,
    date:
      data?.date ||
      data?.timestamp ||
      data?.createdAt ||
      null,
    timestamp: data?.timestamp || data?.createdAt || null,
    description:
      data?.collectionName ||
      data?.description ||
      data?.category ||
      data?.budgetCode ||
      "Entry",
    type: entryType === "expense" ? "expense" : "income",
    amount:
      Number(
        data?.amount ||
          data?.value ||
          data?.total ||
          0
      ) || 0,
    walletId:
      data?.walletId ||
      createWalletId(data?.walletName || ""),
    walletName: data?.walletName || "",
    category:
      data?.category ||
      data?.budgetCode ||
      "-",
  };
};

const CreateWalletForm = ({
  showForm,
  onSuccess,
  onCancel,
}) => {
  const workspace = useOrganization();
  const scope = createWorkspaceScope(workspace);
  const [walletName, setWalletName] = useState("");
  const [walletValue, setWalletValue] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (isSaving || !workspace.can("finance.create")) return;

    const trimmedName = walletName.trim();
    const parsedValue = Number(walletValue);

    if (!trimmedName) {
      setError("Please enter wallet name.");
      return;
    }

    if (
      !walletValue ||
      Number.isNaN(parsedValue) ||
      parsedValue < 0
    ) {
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

      const walletRef = scope.doc("wallets", walletId);
      const existingWallet = await getDoc(walletRef);

      /*
       * Wallet IDs are derived from wallet names, so checking the
       * document first prevents users from accidentally creating
       * duplicate wallets with the same name.
       */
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

  /*
   * Clear unfinished values when the user cancels so reopening
   * the form always starts from a clean state.
   */
  const handleCancel = () => {
    setWalletName("");
    setWalletValue("");
    setError("");
    onCancel();
  };

  return (
    <div
      className={`grid transition-all duration-300 ease-out ${
        showForm
          ? "grid-rows-[1fr] opacity-100"
          : "grid-rows-[0fr] opacity-0"
      }`}
    >
      <div className="min-h-0 overflow-hidden" inert={!showForm}>
        <div
          className={`w-full sm:max-w-lg bg-card rounded-2xl p-5 sm:p-6 border border-border transition-all duration-300 ease-out ${
            showForm
              ? "translate-y-0 opacity-100"
              : "-translate-y-2 opacity-0 pointer-events-none"
          }`}
        >
          <div className="mb-6">
            <h3 className="text-[18px] font-semibold text-foreground">
              Create Wallet
            </h3>

            <p className="text-[14px] text-muted-foreground mt-1">
              Add a new account and its current opening balance.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-[14px] font-medium text-foreground mb-2">
                Wallet Name
              </label>

              <input
                type="text"
                value={walletName}
                onChange={(e) =>
                  setWalletName(e.target.value)
                }
                placeholder="Bank Account"
                disabled={isSaving}
                className="
                  w-full
                  px-4
                  py-3
                  rounded-xl
                  border
                  border-input
                  bg-secondary
                  text-[15px]
                  text-foreground
                  placeholder:text-muted-foreground/70
                  outline-none
                  transition
                  focus:bg-card
                  focus:border-ring
                  focus:ring-2
                  focus:ring-ring/20
                  disabled:opacity-60
                "
              />
            </div>

            <div>
              <label className="block text-[14px] font-medium text-foreground mb-2">
                Opening Balance
              </label>

              <input
                type="number"
                min="0"
                step="0.01"
                value={walletValue}
                onChange={(e) =>
                  setWalletValue(e.target.value)
                }
                placeholder="530000"
                disabled={isSaving}
                className="
                  w-full
                  px-4
                  py-3
                  rounded-xl
                  border
                  border-input
                  bg-secondary
                  text-[15px]
                  text-foreground
                  placeholder:text-muted-foreground/70
                  outline-none
                  transition
                  focus:bg-card
                  focus:border-ring
                  focus:ring-2
                  focus:ring-ring/20
                  disabled:opacity-60
                "
              />
            </div>

            {/*
             * Red is retained here because this is an actual error state.
             * Functional colours should remain where they communicate
             * important meaning to the user.
             */}
            {error && (
              <div className="rounded-xl border border-destructive/30 bg-destructive-soft px-4 py-3 text-[14px] text-destructive">
                {error}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={handleCancel}
                disabled={isSaving}
                className="
                  px-5
                  py-2.5
                  rounded-xl
                  border
                  border-input
                  bg-card
                  text-[14px]
                  font-medium
                  text-foreground
                  hover:bg-secondary
                  transition-colors
                  disabled:opacity-60
                "
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={isSaving}
                className="
                  px-5
                  py-2.5
                  rounded-xl
                  bg-primary
                  text-primary-foreground
                  text-[14px]
                  font-medium
                  hover:bg-primary/90
                  transition-colors
                  disabled:opacity-60
                "
              >
                {isSaving
                  ? "Saving..."
                  : "Create Wallet"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

const BalancesTab = () => {
  // The dashboard remounts when the authenticated workspace changes.
  const workspace = useOrganization();
  const scope = createWorkspaceScope(workspace);
  const [walletList, setWalletList] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [loadingTransfers, setLoadingTransfers] = useState(true);
  const [transferError, setTransferError] = useState("");
  const [ledgerError, setLedgerError] = useState("");
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferNotice, setTransferNotice] = useState("");
  const [obligations, setObligations] = useState([]);
  const [receivables, setReceivables] = useState([]);
  const [receivablesReady, setReceivablesReady] = useState(false);
  const [receivablesError, setReceivablesError] = useState("");
  useEffect(() => subscribeToReceivables(workspace, rows => {
    setReceivables(rows); setReceivablesReady(true); setReceivablesError("");
  }, err => { console.error("Unable to load pledges", err); setReceivablesError("Unable to load funds to receive."); setReceivablesReady(false); }), [workspace.organizationId]);
  const [loadingObligations, setLoadingObligations] = useState(true);
  const [obligationError, setObligationError] = useState("");
  const [walletError, setWalletError] = useState("");

  const [loadingWallets, setLoadingWallets] =
    useState(true);

  const [
    loadingTransactions,
    setLoadingTransactions,
  ] = useState(true);

  const [showCreateWallet, setShowCreateWallet] =
    useState(false);

  const [selectedWallet, setSelectedWallet] =
    useState(null);

  /*
   * Wallets and ledger transactions are subscribed to in real time.
   * Changes made elsewhere in the system therefore appear on this
   * screen without requiring a manual refresh.
   */
  useEffect(() => {
    const unsubscribeWallets = onSnapshot(
      scope.collection("wallets"),
      (snapshot) => {
        const walletData = snapshot.docs
          .map((docSnap) =>
            normalizeWallet(
              docSnap.id,
              docSnap.data()
            )
          )
          .sort((a, b) =>
            a.name.localeCompare(b.name)
          );

        setWalletError("");
        setWalletList(walletData);
        setLoadingWallets(false);
      },
      (error) => {
        console.error(
          "Error loading wallets:",
          error
        );

        setWalletError("Unable to load wallet balances.");
        setLoadingWallets(false);
      }
    );

    const unsubscribeLedger = onSnapshot(
      scope.collection("unified_ledger"),
      (snapshot) => {
        const ledgerData = snapshot.docs
          .map((docSnap) =>
            normalizeTransaction(
              docSnap.id,
              docSnap.data()
            )
          );

        setLedgerError("");
        setTransactions(ledgerData);
        setLoadingTransactions(false);
      },
      (error) => {
        setLedgerError("Unable to load recent transactions.");
        console.error(
          "Error loading transactions:",
          error
        );

        setLoadingTransactions(false);
      }
    );

    const unsubscribeTransfers = onSnapshot(scope.collection("wallet_transfers"),
      snapshot => {
        setTransfers(snapshot.docs.map(doc => ({...doc.data(), id: doc.id})));
        setTransferError("");
        setLoadingTransfers(false);
      },
      error => {
        console.error("Unable to load transfer history", error);
        setTransferError("Unable to load transfers. Check your connection and permissions.");
        setLoadingTransfers(false);
      }
    );

    const unsubscribeObligations = subscribeToObligations(workspace, 
      (records) => {
        setObligations(records);
        setObligationError("");
        setLoadingObligations(false);
      },
      (error) => {
        console.error("Error loading obligations:", error);
        setObligationError("Unable to load outstanding obligations.");
        setLoadingObligations(false);
      }
    );

    return () => {
      // Attempt every cleanup even if one Firestore listener fails to detach.
      disposeSubscriptions(unsubscribeObligations, unsubscribeWallets, unsubscribeLedger, unsubscribeTransfers);
    };
  }, []);

  /*
   * Returns the movement since the wallet's previous balance.
   *
   * Positive/negative colour is intentionally limited to this value
   * because the colour communicates real financial meaning.
   */
  const getBalanceChange = (wallet) => {
    const previous = Number(
      wallet.previousBalance || 0
    );

    const current = Number(
      wallet.currentBalance || 0
    );

    const change = current - previous;

    return {
      amount: Math.abs(change),
      isPositive: change >= 0,
    };
  };

  // Limit only the displayed activity, not the underlying financial history.
  const filteredTransactions = useMemo(
    () => recentWalletActivity(transactions, transfers, selectedWallet),
    [transactions, transfers, selectedWallet]
  );

  /*
   * The total balance is derived from the wallet list rather than
   * stored independently, preventing duplicated financial values.
   */
  const totalWalletsBalance = useMemo(
    () =>
      walletList.reduce(
        (sum, wallet) =>
          sum +
          Number(wallet.currentBalance || 0),
        0
      ),
    [walletList]
  );

  // Derive commitments from the remaining balance, not the original amount.
  const totalOutstanding = useMemo(
    () => obligations.reduce((sum, row) => sum + Math.round(outstanding(row) * 100), 0) / 100,
    [obligations]
  );

  const expectedFunds = receivables.reduce((sum, row) => sum + Math.round(remainingFunds(row) * 100), 0) / 100;
  const uncommittedFunds =
    Math.round((totalWalletsBalance - totalOutstanding) * 100) / 100;
  const summaryReady = !loadingWallets && !loadingObligations && !walletError && !obligationError;
  const committedPercent = totalWalletsBalance > 0
    ? (totalOutstanding / totalWalletsBalance) * 100
    : null;

  return (
    <div className="min-w-0 space-y-8 animate-page-enter">
      <div>
        <p className="eyebrow mb-2 text-primary">Parish finances</p>
        <h1 className="page-heading text-foreground">
          Wallets & Balances
        </h1>

        <p className="mt-2 text-[15px] sm:text-base text-muted-foreground leading-relaxed">
          Manage church financial wallets and track transactions
        </p>
      </div>

      {/* Total balance uses the shared branded balance-card utility. */}
      <div className="balance-card p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[12px] sm:text-[13px] font-medium uppercase tracking-[0.08em] text-white/85">
              Total Balance Across All Wallets
            </p>

            <p className="financial-value break-words text-[26px] sm:text-[38px] leading-tight text-white mt-3">
              {loadingWallets ? "Loading..." : walletError ? "—" : formatCurrency(totalWalletsBalance)}
            </p>
            <p className="mt-5 inline-flex rounded-lg bg-white/10 px-3 py-2 text-xs text-white/90">
              {loadingWallets ? "Loading wallets..." : `${walletList.length} parish ${walletList.length === 1 ? "wallet" : "wallets"}`}
            </p>
          </div>

          <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center text-white flex-shrink-0">
            <Wallet
              size={21}
              strokeWidth={1.8}
            />
          </div>
        </div>
      </div>

      {/* Parish-wide commitments are not allocated to individual wallets. */}
      <section className="space-y-4" aria-label="Financial commitments">
        {(walletError || obligationError || receivablesError) && (
          <p role="alert" className="text-sm text-destructive">
            {[walletError, obligationError, receivablesError].filter(Boolean).join(" ")}
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          <div className="surface-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">Funds to receive</p>
              <ClipboardList size={20} className="text-primary" />
            </div>
            <p className="financial-value break-words text-2xl text-primary mt-3">{receivablesReady ? formatCurrency(expectedFunds) : "—"}</p>
            <p className="text-xs text-muted-foreground mt-2">Expected contributions, not included in wallet balances.</p>
          </div>
          <div className="surface-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">Funds to pay</p>
              <ClipboardList size={20} className="text-warning" />
            </div>
            <p className="financial-value break-words text-2xl text-warning mt-3">
              {loadingObligations || obligationError ? "—" : formatCurrency(totalOutstanding)}
            </p>
            <p className="text-xs text-muted-foreground mt-2">
              Financial commitments yet to be settled.
            </p>
          </div>
          <div className="surface-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">Uncommitted funds</p>
              <Wallet size={20} className="text-primary" />
            </div>
            <p className={`financial-value break-words text-2xl mt-3 ${
              !summaryReady ? "text-muted-foreground" : uncommittedFunds < 0 ? "text-destructive" : "text-success"
            }`}>
              {summaryReady ? formatCurrency(uncommittedFunds) : "—"}
            </p>
            <p className="text-xs text-muted-foreground mt-2">
              Total wallet balance less recorded outstanding obligations.
            </p>
            {summaryReady && uncommittedFunds < 0 && (
              <p className="text-xs text-destructive mt-2">Recorded commitments exceed wallet balances.</p>
            )}
          </div>
        </div>
        {summaryReady && committedPercent !== null && (
          <div className="surface-card p-4 space-y-2">
            <div className="flex justify-between gap-3 text-sm">
              <span className="text-muted-foreground">Wallet balance committed to obligations</span>
              <span className="font-semibold">{committedPercent.toFixed(1)}%</span>
            </div>
            <p className="text-xs text-muted-foreground">{Math.max(0, 100 - committedPercent).toFixed(1)}% uncommitted · informational only; funds are not reserved.</p>
            <div className="h-2 rounded-full bg-secondary overflow-hidden" aria-hidden="true">
              <div className="h-full rounded-full bg-warning" style={{ width: `${Math.min(100, Math.max(0, committedPercent))}%` }} />
            </div>
          </div>
        )}
      </section>

      <section>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
          <div>
            <h2 className="section-heading text-foreground">
              Wallets
            </h2>

            <p className="text-[14px] text-muted-foreground mt-1">
              View the current balance of each church account.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {workspace.can("finance.create") && <button
              type="button"
              disabled={loadingWallets || loadingTransfers || !!walletError || !!transferError || walletList.length < 2 || showCreateWallet || showTransfer}
              onClick={() => { setTransferNotice(""); setShowTransfer(true); }}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-primary/30 bg-card px-4 py-2.5 text-sm font-medium text-primary transition hover:bg-secondary disabled:opacity-40"
            ><ArrowRightLeft size={16}/> Transfer funds</button>}
          <button
            disabled={!workspace.can("finance.create") || showTransfer}
            onClick={() =>
              setShowCreateWallet(
                (previous) => !previous
              )
            }
            className="
              inline-flex
              items-center
              justify-center
              gap-2
              px-4
              py-2.5
              rounded-xl
              bg-primary
              text-primary-foreground
              text-[14px]
              font-medium
              hover:bg-primary/90
              transition-colors
              sm:self-start
            "
          >
            {showCreateWallet ? (
              <>
                <X
                  size={16}
                  strokeWidth={1.8}
                />
                Cancel
              </>
            ) : (
              <>
                <Plus
                  size={16}
                  strokeWidth={1.8}
                />
                Create Wallet
              </>
            )}
          </button>
          </div>
        </div>

        <div className="mb-5">
          <CreateWalletForm
            showForm={showCreateWallet && workspace.can("finance.create")}
            onSuccess={() =>
              setShowCreateWallet(false)
            }
            onCancel={() =>
              setShowCreateWallet(false)
            }
          />
        </div>

        {transferNotice && <div role="status" className="mb-4 rounded-lg border border-primary/20 bg-secondary/50 p-3 text-sm text-primary">{transferNotice}</div>}
        {showTransfer && workspace.can("finance.create") && <div className="mb-5"><WalletTransferForm
          workspace={workspace}
          wallets={walletList}
          onCancel={() => setShowTransfer(false)}
          onSaved={message => { setShowTransfer(false); setTransferNotice(message); }}
        /></div>}

        {loadingWallets ? (
          <div className="bg-card border border-border rounded-2xl py-12 text-center text-[15px] text-muted-foreground">
            Loading wallets...
          </div>
        ) : walletError ? (
          <div className="bg-card border border-border rounded-2xl p-10 text-center text-destructive">
            {walletError}
          </div>
        ) : walletList.length === 0 ? (
          <div className="bg-card border border-border rounded-2xl p-10 text-center">
            <p className="text-[15px] font-medium text-foreground">
              No wallets created yet
            </p>

            <p className="text-[14px] text-muted-foreground mt-1">
              Create your first wallet to begin tracking balances.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
            {walletList.map((wallet, index) => {
              const change =
                getBalanceChange(wallet);

              return (
                <div
                  key={wallet.id}
                  style={{ "--delay": `${Math.min(index, 8) * 65}ms` }}
                  className="
                    animate-card-enter
                    shadow-card
                    bg-card
                    border
                    border-border
                    rounded-2xl
                    p-5
                    sm:p-6
                    transition-all
                    duration-200
                    hover:border-primary/40
                    hover:shadow-card-hover
                  "
                >
                  <div className="flex items-start justify-between gap-4 mb-5">
                    <div className="min-w-0">
                      <p className="text-[12px] font-medium uppercase tracking-[0.07em] text-muted-foreground">
                        Wallet
                      </p>

                      <h3 className="text-[17px] font-semibold text-foreground mt-1 truncate">
                        {wallet.name}
                      </h3>
                    </div>

                    <div className="w-9 h-9 rounded-lg bg-secondary flex items-center justify-center text-primary flex-shrink-0">
                      <Wallet
                        size={17}
                        strokeWidth={1.8}
                      />
                    </div>
                  </div>

                  <p className="financial-value break-words text-[24px] sm:text-[28px] text-foreground mb-5">
                    {formatCurrency(
                      wallet.currentBalance
                    )}
                  </p>

                  <div className="border-t border-border pt-4 space-y-3">
                    <div className="flex items-center justify-between gap-4 text-[14px]">
                      <span className="text-muted-foreground">
                        Change
                      </span>

                      <span
                        className={`font-medium ${
                          change.amount === 0
                            ? "text-muted-foreground"
                            : change.isPositive
                            ? "text-success"
                            : "text-destructive"
                        }`}
                      >
                        {change.isPositive
                          ? "+"
                          : "-"}
                        {formatCurrency(
                          change.amount
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-4 text-[14px]">
                      <span className="text-muted-foreground">
                        Last Updated
                      </span>

                      <span className="font-medium text-foreground">
                        {formatDate(
                          wallet.lastUpdated
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-4">
          <div>
            <h2 className="section-heading text-foreground">
              Recent Transactions
            </h2>

            <p className="text-[14px] text-muted-foreground mt-1">
              Showing the last 10 transactions. See Financial Ledger for full income and expense history.
            </p>
          </div>

          <select
            aria-label="Filter transactions by wallet"
            value={selectedWallet || ""}
            onChange={(e) =>
              setSelectedWallet(
                e.target.value || null
              )
            }
            className="
              w-full
              sm:w-auto
              min-w-[180px]
              px-4
              py-2.5
              border
              border-input
              rounded-xl
              bg-card
              text-[14px]
              text-foreground
              outline-none
              transition
              focus:border-ring
              focus:ring-2
              focus:ring-ring/20
            "
          >
            <option value="">
              All Wallets
            </option>

            {walletList.map((wallet) => (
              <option
                key={wallet.id}
                value={wallet.id}
              >
                {wallet.name}
              </option>
            ))}
          </select>
        </div>

        {/* Transaction table uses semantic theme colours. */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px]">
              <thead>
                <tr className="bg-secondary border-y border-input">
                  <th className="px-6 py-4 text-left text-[13px] font-semibold text-foreground">
                    Date
                  </th>

                  <th className="px-6 py-4 text-left text-[13px] font-semibold text-foreground">
                    Description
                  </th>

                  <th className="px-6 py-4 text-left text-[13px] font-semibold text-foreground">
                    Type
                  </th>

                  <th className="px-6 py-4 text-right text-[13px] font-semibold text-foreground">
                    Amount
                  </th>

                  <th className="px-6 py-4 text-left text-[13px] font-semibold text-foreground">
                    Wallet
                  </th>

                  <th className="px-6 py-4 text-left text-[13px] font-semibold text-foreground">
                    Category
                  </th>
                </tr>
              </thead>

              <tbody>
                {loadingTransactions || loadingTransfers ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-6 py-12 text-center text-[15px] text-muted-foreground"
                    >
                      Loading transactions...
                    </td>
                  </tr>
                ) : ledgerError || transferError ? (
                  <tr><td colSpan={6} role="alert" className="px-6 py-8 text-center text-sm text-destructive">{ledgerError || transferError}</td></tr>
                ) : filteredTransactions.length ===
                  0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-6 py-12 text-center text-[15px] text-muted-foreground"
                    >
                      No transactions found
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map(
                    (transaction) => (
                      <tr
                        key={transaction.id}
                        className="border-b last:border-b-0 border-border hover:bg-secondary/40 transition-colors"
                      >
                        <td className="px-6 py-4 text-[14px] text-foreground whitespace-nowrap">
                          {formatDate(
                            transaction.date
                          )}
                        </td>

                        <td className="px-6 py-4 text-[14px] font-medium text-foreground">
                          {
                            transaction.description
                          }
                        </td>

                        <td className="px-6 py-4 text-[14px]">
                          {/*
                           * Green and red are retained because they carry
                           * functional financial meaning: income and expense.
                           */}
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-[12px] font-medium ${
                              transaction.type ===
                              "income"
                                ? "bg-success-soft text-success"
                                : transaction.type === "transfer" ? "bg-secondary text-primary" : "bg-destructive-soft text-destructive"
                            }`}
                          >
                            {transaction.type ===
                            "income"
                              ? "Income"
                              : transaction.type === "transfer" ? "Transfer" : "Expense"}
                          </span>
                        </td>

                        <td className="px-6 py-4 text-right tabular-nums whitespace-nowrap text-[14px]">
                          <span
                            className={`font-semibold ${
                              transaction.type ===
                              "income"
                                ? "text-success"
                                : transaction.type === "transfer" ? "text-foreground" : "text-destructive"
                            }`}
                          >
                            {transaction.type ===
                            "income"
                              ? "+"
                              : transaction.type === "transfer" ? transaction.direction : "-"}
                            {formatCurrency(
                              transaction.amount
                            )}
                          </span>
                        </td>

                        <td className="px-6 py-4 text-[14px] text-muted-foreground">
                          {transaction.walletName ||
                            "-"}
                        </td>

                        <td className="px-6 py-4 text-[14px] text-muted-foreground">
                          {transaction.category}
                        </td>
                      </tr>
                    )
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      <WalletTransfers workspace={workspace} wallets={walletList} transfers={transfers}
        loading={loadingTransfers} error={transferError}/>
    </div>
  );
};

export default BalancesTab;
