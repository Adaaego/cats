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

import {
  X,
  Plus,
  Wallet,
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
    description:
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

      const walletRef = doc(db, "wallets", walletId);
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
      <div className="overflow-hidden">
        <div
          className={`w-full sm:max-w-lg bg-white rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] transition-all duration-300 ease-out ${
            showForm
              ? "translate-y-0 opacity-100"
              : "-translate-y-2 opacity-0 pointer-events-none"
          }`}
        >
          <div className="mb-6">
            <h3 className="text-[18px] font-semibold text-[#1F1F1F]">
              Create Wallet
            </h3>

            <p className="text-[14px] text-[#707070] mt-1">
              Add a new account and its current opening balance.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-[14px] font-medium text-[#2A2A2A] mb-2">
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
                  border-[#DEDEDE]
                  bg-[#F6F6F6]
                  text-[15px]
                  text-[#1F1F1F]
                  placeholder:text-[#A0A0A0]
                  outline-none
                  transition
                  focus:bg-white
                  focus:border-[#AFAFAF]
                  focus:ring-2
                  focus:ring-black/5
                  disabled:opacity-60
                "
              />
            </div>

            <div>
              <label className="block text-[14px] font-medium text-[#2A2A2A] mb-2">
                Opening Balance
              </label>

              <input
                type="number"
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
                  border-[#DEDEDE]
                  bg-[#F6F6F6]
                  text-[15px]
                  text-[#1F1F1F]
                  placeholder:text-[#A0A0A0]
                  outline-none
                  transition
                  focus:bg-white
                  focus:border-[#AFAFAF]
                  focus:ring-2
                  focus:ring-black/5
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
              <div className="rounded-xl border border-[#E8CACA] bg-[#FFF7F7] px-4 py-3 text-[14px] text-[#963C3C]">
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
                  border-[#DADADA]
                  bg-white
                  text-[14px]
                  font-medium
                  text-[#333333]
                  hover:bg-[#F6F6F6]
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
                  bg-[#1F1F1F]
                  text-white
                  text-[14px]
                  font-medium
                  hover:bg-black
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
  const [walletList, setWalletList] = useState([]);
  const [transactions, setTransactions] = useState([]);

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
      collection(db, "wallets"),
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

        setWalletList(walletData);
        setLoadingWallets(false);
      },
      (error) => {
        console.error(
          "Error loading wallets:",
          error
        );

        setLoadingWallets(false);
      }
    );

    const unsubscribeLedger = onSnapshot(
      collection(db, "unified_ledger"),
      (snapshot) => {
        const ledgerData = snapshot.docs
          .map((docSnap) =>
            normalizeTransaction(
              docSnap.id,
              docSnap.data()
            )
          )
          .sort((a, b) => {
            const aDate =
              typeof a.date?.toDate === "function"
                ? a.date.toDate().getTime()
                : new Date(
                    a.date || 0
                  ).getTime();

            const bDate =
              typeof b.date?.toDate === "function"
                ? b.date.toDate().getTime()
                : new Date(
                    b.date || 0
                  ).getTime();

            return bDate - aDate;
          });

        setTransactions(ledgerData);
        setLoadingTransactions(false);
      },
      (error) => {
        console.error(
          "Error loading transactions:",
          error
        );

        setLoadingTransactions(false);
      }
    );

    return () => {
      unsubscribeWallets();
      unsubscribeLedger();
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

  /*
   * When no wallet is selected the table shows all transactions.
   * Otherwise it shows only transactions assigned to the selected wallet.
   */
  const filteredTransactions = useMemo(() => {
    if (!selectedWallet) {
      return transactions;
    }

    return transactions.filter(
      (transaction) =>
        transaction.walletId === selectedWallet
    );
  }, [transactions, selectedWallet]);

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

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.02em] text-[#1F1F1F]">
          Wallets & Balances
        </h1>

        <p className="mt-2 text-[15px] sm:text-base text-[#6F6F6F] leading-relaxed">
          Manage church financial wallets and track transactions
        </p>
      </div>

      {/*
       * The total balance uses a simple white card rather than a
       * coloured gradient. The larger typography provides hierarchy
       * without making the dashboard visually heavy.
       */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[12px] sm:text-[13px] font-medium uppercase tracking-[0.08em] text-[#777777]">
              Total Balance Across All Wallets
            </p>

            <p className="text-[30px] sm:text-[38px] leading-tight font-semibold tracking-[-0.03em] text-[#1F1F1F] mt-3">
              {formatCurrency(totalWalletsBalance)}
            </p>
          </div>

          <div className="w-11 h-11 rounded-xl bg-[#F6F6F6] flex items-center justify-center text-black flex-shrink-0">
            <Wallet
              size={21}
              strokeWidth={1.8}
            />
          </div>
        </div>
      </div>

      <section>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
          <div>
            <h2 className="text-[20px] font-semibold text-[#1F1F1F]">
              Wallets
            </h2>

            <p className="text-[14px] text-[#777777] mt-1">
              View the current balance of each church account.
            </p>
          </div>

          <button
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
              bg-[#1F1F1F]
              text-white
              text-[14px]
              font-medium
              hover:bg-black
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

        <div className="mb-5">
          <CreateWalletForm
            showForm={showCreateWallet}
            onSuccess={() =>
              setShowCreateWallet(false)
            }
            onCancel={() =>
              setShowCreateWallet(false)
            }
          />
        </div>

        {loadingWallets ? (
          <div className="bg-white border border-[#E5E5E5] rounded-2xl py-12 text-center text-[15px] text-[#777777]">
            Loading wallets...
          </div>
        ) : walletList.length === 0 ? (
          <div className="bg-white border border-[#E5E5E5] rounded-2xl p-10 text-center">
            <p className="text-[15px] font-medium text-[#444444]">
              No wallets created yet
            </p>

            <p className="text-[14px] text-[#808080] mt-1">
              Create your first wallet to begin tracking balances.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
            {walletList.map((wallet) => {
              const change =
                getBalanceChange(wallet);

              return (
                <div
                  key={wallet.id}
                  className="
                    bg-white
                    border
                    border-[#E5E5E5]
                    rounded-2xl
                    p-5
                    sm:p-6
                    transition-all
                    duration-200
                    hover:border-[#D2D2D2]
                    hover:shadow-[0_5px_20px_rgba(0,0,0,0.04)]
                  "
                >
                  <div className="flex items-start justify-between gap-4 mb-5">
                    <div className="min-w-0">
                      <p className="text-[12px] font-medium uppercase tracking-[0.07em] text-[#8A8A8A]">
                        Wallet
                      </p>

                      <h3 className="text-[17px] font-semibold text-[#1F1F1F] mt-1 truncate">
                        {wallet.name}
                      </h3>
                    </div>

                    <div className="w-9 h-9 rounded-lg bg-[#F6F6F6] flex items-center justify-center text-black flex-shrink-0">
                      <Wallet
                        size={17}
                        strokeWidth={1.8}
                      />
                    </div>
                  </div>

                  <p className="text-[26px] sm:text-[28px] font-semibold tracking-[-0.025em] text-[#1F1F1F] mb-5">
                    {formatCurrency(
                      wallet.currentBalance
                    )}
                  </p>

                  <div className="border-t border-[#EEEEEE] pt-4 space-y-3">
                    <div className="flex items-center justify-between gap-4 text-[14px]">
                      <span className="text-[#757575]">
                        Change
                      </span>

                      <span
                        className={`font-medium ${
                          change.isPositive
                            ? "text-[#367A52]"
                            : "text-[#A34444]"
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
                      <span className="text-[#757575]">
                        Last Updated
                      </span>

                      <span className="font-medium text-[#444444]">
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
            <h2 className="text-[20px] font-semibold text-[#1F1F1F]">
              Recent Transactions
            </h2>

            <p className="text-[14px] text-[#777777] mt-1">
              Review recent income and expense activity across church wallets.
            </p>
          </div>

          <select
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
              border-[#DADADA]
              rounded-xl
              bg-white
              text-[14px]
              text-[#2A2A2A]
              outline-none
              transition
              focus:border-[#AFAFAF]
              focus:ring-2
              focus:ring-black/5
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

        {/*
         * A slightly stronger outer border and a distinct header surface
         * make the table structure immediately recognisable.
         *
         * The header remains neutral so it fits the overall dashboard
         * without competing with the actual transaction information.
         */}
        <div className="bg-white border border-[#DDDDDD] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px]">
              <thead>
                <tr className="bg-[#EFEFEF] border-y border-[#DEDEDE]">
                  <th className="px-6 py-4 text-left text-[13px] font-semibold text-[#444444]">
                    Date
                  </th>

                  <th className="px-6 py-4 text-left text-[13px] font-semibold text-[#444444]">
                    Description
                  </th>

                  <th className="px-6 py-4 text-left text-[13px] font-semibold text-[#444444]">
                    Type
                  </th>

                  <th className="px-6 py-4 text-left text-[13px] font-semibold text-[#444444]">
                    Amount
                  </th>

                  <th className="px-6 py-4 text-left text-[13px] font-semibold text-[#444444]">
                    Wallet
                  </th>

                  <th className="px-6 py-4 text-left text-[13px] font-semibold text-[#444444]">
                    Category
                  </th>
                </tr>
              </thead>

              <tbody>
                {loadingTransactions ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-6 py-12 text-center text-[15px] text-[#777777]"
                    >
                      Loading transactions...
                    </td>
                  </tr>
                ) : filteredTransactions.length ===
                  0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-6 py-12 text-center text-[15px] text-[#777777]"
                    >
                      No transactions found
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map(
                    (transaction) => (
                      <tr
                        key={transaction.id}
                        className="border-b last:border-b-0 border-[#EEEEEE] hover:bg-[#FAFAFA] transition-colors"
                      >
                        <td className="px-6 py-4 text-[14px] text-[#333333] whitespace-nowrap">
                          {formatDate(
                            transaction.date
                          )}
                        </td>

                        <td className="px-6 py-4 text-[14px] font-medium text-[#2A2A2A]">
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
                                ? "bg-[#EEF7F1] text-[#367A52]"
                                : "bg-[#FBEEEE] text-[#A34444]"
                            }`}
                          >
                            {transaction.type ===
                            "income"
                              ? "Income"
                              : "Expense"}
                          </span>
                        </td>

                        <td className="px-6 py-4 text-[14px]">
                          <span
                            className={`font-semibold ${
                              transaction.type ===
                              "income"
                                ? "text-[#367A52]"
                                : "text-[#A34444]"
                            }`}
                          >
                            {transaction.type ===
                            "income"
                              ? "+"
                              : "-"}
                            {formatCurrency(
                              transaction.amount
                            )}
                          </span>
                        </td>

                        <td className="px-6 py-4 text-[14px] text-[#666666]">
                          {transaction.walletName ||
                            "-"}
                        </td>

                        <td className="px-6 py-4 text-[14px] text-[#666666]">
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
    </div>
  );
};

export default BalancesTab;