import ReportingPeriodsGate from "./ReportingPeriodsGate";
import { dateKey, todayDate, reportingWeek, reportingMonths, reportingMonthForDate, throughToday, containsDate, formatReportingRange, addDays, localDate } from "../Lib/reportingPeriods";
import FinancialTransactionDetail from "./FinancialTransactionDetail";
import { exportFilename } from "../Lib/exportNaming";
import { createWorkspaceScope } from "../Lib/firestoreScope";
import { useOrganization } from "../firebase/organizationContext";
import { disposeSubscriptions } from "../Lib/disposeSubscriptions";
import { useEffect, useMemo, useState } from "react";

import {
  Download,
  Wallet,
  TrendingUp,
  TrendingDown,
  Landmark,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import { onSnapshot } from "firebase/firestore";
import { subscribeToServiceRecords } from "../Lib/serviceRecords";
import { collectionWalletPostings, transactionWalletPostings } from "../Lib/serviceWallets";

const ITEMS_PER_PAGE = 20;

// Treat legacy placeholder strings as missing metadata.
const cleanMetadata = (value) => {
  const text = typeof value === "string" ? value.trim() : "";
  return ["undefined", "null", "unclassified", "not recorded", "-"].includes(text.toLowerCase()) ? "" : text;
};

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const IncomeAndExpenseTab = ({ reportingPeriods }) => {
  // The dashboard remounts when the authenticated workspace changes.
  const workspace = useOrganization();
  const scope = createWorkspaceScope(workspace);
  const [serviceRecords, setServiceRecords] = useState([]);
  const [incomes, setIncomes] = useState([]);
  const [expenses, setExpenses] = useState([]);

  const [loadError,setLoadError] = useState("");
  const [servicesLoading, setServicesLoading] = useState(true);
  const [incomesLoading, setIncomesLoading] = useState(true);
  const [expensesLoading, setExpensesLoading] = useState(true);

  /*
   * Determines which date range currently controls the data shown
   * in the summary cards and transaction list.
   */
  const [filterType, setFilterType] = useState("all");

  const [currentPage, setCurrentPage] = useState(1);
  const [search, setSearch] = useState("");
  const [transactionType, setTransactionType] = useState("all");
  const [category, setCategory] = useState("");
  const [wallet, setWallet] = useState("");
  const [selectedTransaction, setSelectedTransaction] = useState(null);
  // A split ledger display contains several portions of one source record.
  // Details and corrections always target the complete underlying transaction.
  const selectedRecord = selectedTransaction && (selectedTransaction.kind === "income" ? incomes : expenses)
    .find(row => row.id === selectedTransaction.id);

  const now = new Date();
  const today = todayDate(now);
  const current = reportingMonthForDate(today,reportingPeriods);
  const [weekDate,setWeekDate] = useState(today);
  const [annualYear,setAnnualYear] = useState(current.year);

  const [selectedMonth, setSelectedMonth] = useState(
    current.monthIndex
  );

  const [selectedYear, setSelectedYear] = useState(
    current.year
  );

  const [selectedQuarter, setSelectedQuarter] = useState(
    Math.floor(current.monthIndex / 3) + 1
  );

  const [selectedQYear, setSelectedQYear] = useState(
    current.year
  );

  /*
   * Subscribe to each financial data source in real time.
   *
   * Service offerings, manually entered income and expenses are stored
   * separately, but this page combines them into one transaction history.
   */
  useEffect(() => {
    const unsubscribeServices = subscribeToServiceRecords(workspace, 
      (data) => {
        setServiceRecords(data);
        setServicesLoading(false);
      },
      (error) => {
        console.error(
          "Error loading service records:",
          error
        );
        setLoadError("Unable to load service records. Reload before exporting financial records.");

        setServicesLoading(false);
      }
    );

    const unsubscribeIncomes = onSnapshot(
      scope.collection("incomes"),
      (snapshot) => {
        const data = snapshot.docs.map((doc) => ({
          ...doc.data(),
          id: doc.id,
        }));

        setIncomes(data);
        setIncomesLoading(false);
      },
      (error) => {
        console.error(
          "Error loading incomes:",
          error
        );
        setLoadError("Unable to load income. Reload before exporting financial records.");

        setIncomesLoading(false);
      }
    );

    const unsubscribeExpenses = onSnapshot(
      scope.collection("expenses"),
      (snapshot) => {
        const data = snapshot.docs.map((doc) => ({
          ...doc.data(),
          id: doc.id,
        }));

        setExpenses(data);
        setExpensesLoading(false);
      },
      (error) => {
        console.error(
          "Error loading expenses:",
          error
        );
        setLoadError("Unable to load expenses. Reload before exporting financial records.");

        setExpensesLoading(false);
      }
    );

    return () => {
      // Attempt every cleanup even if one Firestore listener fails to detach.
      disposeSubscriptions(unsubscribeServices, unsubscribeIncomes, unsubscribeExpenses);
    };
  }, []);

  /*
   * Return to the first page whenever the records or filters change.
   * This prevents the user being left on a page that no longer exists
   * after narrowing the result set.
   */
  useEffect(() => {
    setCurrentPage(1);
  }, [
    search, transactionType, category, wallet,
    filterType, weekDate, annualYear,
    selectedMonth,
    selectedYear,
    selectedQuarter,
    selectedQYear,
    serviceRecords,
    incomes,
    expenses,
  ]);

  const loading =
    servicesLoading ||
    incomesLoading ||
    expensesLoading;

  /*
   * Firestore timestamps and standard JavaScript dates may both appear
   * in older records. This helper converts either format into milliseconds
   * so transactions can be sorted consistently.
   */
  const getTimestampValue = (value) => {
    if (!value) return 0;

    if (typeof value?.toDate === "function") {
      return value.toDate().getTime();
    }

    if (typeof value?.seconds === "number") {
      return value.seconds * 1000;
    }

    const parsed = new Date(value).getTime();

    return Number.isNaN(parsed) ? 0 : parsed;
  };

  const parseDate = value => {
    const key = dateKey(value);
    return key ? localDate(key) : null;
  };

  const formatDate = (dateStr) => {
    const date = parseDate(dateStr);

    if (!date) return "-";

    return date.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const formatDateShort = (dateStr) => {
    const date = parseDate(dateStr);

    if (!date) return "-";

    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  /*
   * Shared currency formatting keeps values consistent throughout
   * summary cards, transaction tables and CSV exports.
   */
  const formatCurrency = (amount) => {
    const value = Number(amount) || 0;

    return `GH₵${value.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  /*
   * Service income is the combined amount received through offerings,
   * children's offerings, contributions and tithe.
   */
  /*
   * Convert the different financial data sources into one common
   * transaction structure before filtering and displaying them.
   */
  const serviceTransactions = useMemo(() => {
    return serviceRecords
      .filter((record) => parseDate(record.date))
      .flatMap((record) => {
        const isSunday = record.type === "sunday-service" || record.serviceType === "sunday";
        // Use the recorded collection name, not the current configuration label.
        const items = record.collections || [
          {collectionFieldId: "offering", collectionName: isSunday ? "Sunday Service Offering" : "Other Services & Events", amount: record.offering},
          {collectionFieldId: "children", collectionName: "Children's Offering", amount: record.childrenOffering},
          {collectionFieldId: "contributions", collectionName: "Contributions", amount: record.contributions},
          {collectionFieldId: "tithe", collectionName: "Tithes", amount: record.tithe},
        ];
        return items.flatMap(item => collectionWalletPostings(record, item)
          .filter(part => Number(part.amount || 0) !== 0)
          .map(part => ({
            id: `service-${record.id}-${item.collectionFieldId}-${part.walletId}`,
            type: "income", source: "service", date: record.date,
            amount: Number(part.amount), description: item.collectionName,
            category: item.accountName || item.collectionName,
            wallet: cleanMetadata(part.walletName),
            approvedBy: cleanMetadata(record.recordedBy) || "Not recorded", timestamp: record.timestamp || null,
          })));
      });
  }, [serviceRecords]);

  const incomeTransactions = useMemo(() => {
    return incomes
      .filter((income) => parseDate(income.date))
      .flatMap((income) => transactionWalletPostings(income).map(part => ({
        id: `income-${income.id}-${part.walletId}`,
        type: "income",
        source: "income",
        sourceRecordId: income.id,
        correctionRevision: income.correctionRevision || 0,
        date: income.date,
        amount: Number(part.amount) || 0,
        description: income.description || income.incomeType || "Income",
        category: cleanMetadata(income.itemCategory) || cleanMetadata(income.incomeType) || "Unclassified",
        wallet: cleanMetadata(part.walletName),
        
        approvedBy: income.recordedBy || (income.approvedBy ? `${income.approvedBy} (legacy approver)` : "Not recorded"),
        timestamp: income.timestamp || null,
      })));
  }, [incomes]);

  const expenseTransactions = useMemo(() => {
    return expenses
      .filter((expense) => parseDate(expense.date))
      .flatMap((expense) => transactionWalletPostings(expense).map(part => ({
        id: `expense-${expense.id}-${part.walletId}`,
        type: "expense",
        source: "expense",
        sourceRecordId: expense.id,
        correctionRevision: expense.correctionRevision || 0,
        date: expense.date,
        amount: Number(part.amount) || 0,
        description: expense.description || expense.expenseType || "Expense",
        category: cleanMetadata(expense.itemCategory) || cleanMetadata(expense.expenseType) || "Unclassified",
        wallet: cleanMetadata(part.walletName),
        
        approvedBy: expense.approvedBy || "-",
        timestamp: expense.timestamp || null,
      })));
  }, [expenses]);

  /*
   * Combine all financial activity and sort newest first.
   *
   * The timestamp is used as a secondary sort when multiple entries
   * were created on the same calendar date.
   */
  const allTransactions = useMemo(() => {
    return [
      ...serviceTransactions,
      ...incomeTransactions,
      ...expenseTransactions,
    ].sort((a, b) => {
      const dateDiff =
        (parseDate(b.date)?.getTime() || 0) -
        (parseDate(a.date)?.getTime() || 0);

      if (dateDiff !== 0) {
        return dateDiff;
      }

      return (
        getTimestampValue(b.timestamp) -
        getTimestampValue(a.timestamp)
      );
    });
  }, [
    serviceTransactions,
    incomeTransactions,
    expenseTransactions,
  ]);

  /*
   * Apply the active period filter before calculating filtered totals
   * and pagination so every part of the page shows matching information.
   */
  const categories = [...new Set(allTransactions.map(t => t.category))].sort();
  const wallets = [...new Set(allTransactions.map(t => t.wallet).filter(Boolean))].sort();
  const activeRange = throughToday(
    filterType === "today" ? {start:today,end:today}
      : filterType === "week" ? {start:addDays(today,-6),end:today}
      : filterType === "month" ? {start:addDays(today,-29),end:today}
      : filterType === "reporting-week" ? reportingWeek(weekDate, reportingPeriods)
      : filterType === "monthly" ? reportingMonths(selectedYear,selectedMonth,1,reportingPeriods)
      : filterType === "quarterly" ? reportingMonths(selectedQYear,(selectedQuarter-1)*3,3,reportingPeriods)
      : filterType === "annual" ? reportingMonths(annualYear,0,12,reportingPeriods)
      : null, today);
  const filteredTransactions = useMemo(() => {
    return allTransactions.filter((transaction) => {
      if (transactionType !== "all" && transaction.type !== transactionType) return false;
      if (category && transaction.category !== category) return false;
      if (wallet && transaction.wallet !== wallet) return false;
      if (search.trim() && ![transaction.description, transaction.category, transaction.wallet, transaction.approvedBy].join(" ").toLowerCase().includes(search.trim().toLowerCase())) return false;
      return !activeRange || containsDate(activeRange,transaction.date);
    });
  }, [allTransactions, search, transactionType, category, wallet, activeRange?.start, activeRange?.end]);

  /*
   * Current Balance represents all-time financial activity.
   *
   * Net Balance represents the income minus expenses for the
   * currently selected filter period.
   */
  const allTimeTotals = useMemo(() => {
    return allTransactions.reduce(
      (acc, transaction) => ({
        income:
          acc.income +
          (transaction.type === "income"
            ? transaction.amount
            : 0),

        expense:
          acc.expense +
          (transaction.type === "expense"
            ? transaction.amount
            : 0),
      }),
      {
        income: 0,
        expense: 0,
      }
    );
  }, [allTransactions]);

  const totals = useMemo(() => {
    return filteredTransactions.reduce(
      (acc, transaction) => ({
        income:
          acc.income +
          (transaction.type === "income"
            ? transaction.amount
            : 0),

        expense:
          acc.expense +
          (transaction.type === "expense"
            ? transaction.amount
            : 0),
      }),
      {
        income: 0,
        expense: 0,
      }
    );
  }, [filteredTransactions]);

  const currentBalance =
    allTimeTotals.income -
    allTimeTotals.expense;

  const netBalance =
    totals.income - totals.expense;

  const totalPages = Math.max(
    1,
    Math.ceil(
      filteredTransactions.length /
        ITEMS_PER_PAGE
    )
  );

  const paginatedTransactions = useMemo(() => {
    const startIndex =
      (currentPage - 1) * ITEMS_PER_PAGE;

    return filteredTransactions.slice(
      startIndex,
      startIndex + ITEMS_PER_PAGE
    );
  }, [
    filteredTransactions,
    currentPage,
  ]);

  /*
   * Export only the transactions matching the current filter.
   */
  const exportTransactionsToCSV = (transactions) => {
    if (loadError || !transactions.length) return;
    const headers = ["Date", "Description", "Category", "Wallet", "Approved / Recorded by", "Income (GHS)", "Expense (GHS)"];
    const escapeCSV = value => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const rows = transactions.map(t => [t.date, t.description, t.category, t.wallet, t.approvedBy, t.type === "income" ? t.amount.toFixed(2) : "", t.type === "expense" ? t.amount.toFixed(2) : ""]);
    const csvContent = [headers, ...rows].map(row => row.map(escapeCSV).join(",")).join("\n");

    const blob = new Blob([csvContent], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    const period = formatReportingRange(activeRange);
    link.href = url;
    link.download = exportFilename(workspace, "Income and Expenses", period);

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="bg-card border border-border rounded-2xl py-12 text-center text-[15px] text-muted-foreground">
        Loading financial records...
      </div>
    );
  }

  const filters = [
    { id: "all", label: "All Time" },
    { id: "today", label: "Today" },
    { id: "week", label: "Last 7 Days" },
    { id: "month", label: "Last 30 Days" },
    { id: "reporting-week", label: "By Week" },
    { id: "monthly", label: "By Month" },
    { id: "annual", label: "By Year" },
    {
      id: "quarterly",
      label: "By Quarter",
    },
  ];

  return (
    <div className="space-y-7 animate-page-enter">
      {/* Page heading and export action */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow mb-2 text-primary">Parish Finances</p>
          <h2 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground">
            Financial Ledger
          </h2>

          <p className="mt-2 text-[15px] sm:text-base text-muted-foreground leading-relaxed">
            Review recorded income and expenditure across parish accounts.
          </p>
        </div>

        <button
          disabled={!!loadError || !filteredTransactions.length}
          onClick={() =>
            exportTransactionsToCSV(
              filteredTransactions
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
            self-start
          "
        >
          <Download
            size={16}
            strokeWidth={1.8}
          />

          <span className="hidden sm:inline">
            Export to CSV
          </span>

          <span className="sm:hidden">
            Export
          </span>
        </button>
      </div>

      {loadError && <p role="alert" className="surface-card p-3 text-sm text-destructive">{loadError}</p>}
      {/* Period filters */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground"><CalendarDays size={16} className="text-primary" />Reporting period</div>
        <div className="flex flex-wrap items-center gap-2.5">
        {filters.map((filter) => (
          <button
            key={filter.id}
              type="button"
              aria-pressed={filterType === filter.id}
            onClick={() =>
              setFilterType(filter.id)
            }
            className={`h-10 px-4 rounded-xl font-medium text-[14px] transition-colors ${
              filterType === filter.id
                ? "bg-primary text-primary-foreground"
                : "bg-card border border-border text-foreground hover:bg-secondary"
            }`}
          >
            {filter.label}
          </button>
        ))}
      </div>

      </div>

      {filterType === "reporting-week" && <label className="surface-card p-3 flex flex-wrap items-center gap-3 text-sm">Select any date in the week <input type="date" aria-label="Reporting week date" max={today} value={weekDate} onChange={e=>{if(e.target.value)setWeekDate(e.target.value);}} className="rounded-lg border border-border bg-card p-2"/></label>}
      {filterType === "annual" && <div className="surface-card p-3 flex items-center justify-between"><button onClick={()=>setAnnualYear(y=>y-1)} className="rounded-lg border border-border px-3 py-2 text-sm">Previous</button><span className="font-semibold">{annualYear}</span><button disabled={annualYear >= current.year} onClick={()=>setAnnualYear(y=>y+1)} className="rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-40">Next</button></div>}
      {/* Month navigation */}
      {filterType === "monthly" && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
          <button
            type="button"
            onClick={() => {
              if (selectedMonth === 0) {
                setSelectedMonth(11);

                setSelectedYear(
                  (previous) =>
                    previous - 1
                );
              } else {
                setSelectedMonth(
                  (previous) =>
                    previous - 1
                );
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-card text-[14px] font-medium text-foreground hover:bg-secondary transition-colors"
          >
            <ChevronLeft
              size={14}
              strokeWidth={1.8}
            />

            Previous
          </button>

          <div className="inline-flex items-center gap-2 text-[14px] font-semibold text-foreground">
            <div className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center text-primary">
              <CalendarDays
                size={15}
                strokeWidth={1.8}
              />
            </div>

            {MONTH_NAMES[selectedMonth]}{" "}
            {selectedYear}
          </div>

          <button
            type="button"
            onClick={() => {
              if (selectedMonth === 11) {
                setSelectedMonth(0);

                setSelectedYear(
                  (previous) =>
                    previous + 1
                );
              } else {
                setSelectedMonth(
                  (previous) =>
                    previous + 1
                );
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-card text-[14px] font-medium text-foreground hover:bg-secondary transition-colors"
          >
            Next

            <ChevronRight
              size={14}
              strokeWidth={1.8}
            />
          </button>
        </div>
      )}

      {/* Quarter navigation */}
      {filterType === "quarterly" && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
          <button
            type="button"
            onClick={() => {
              if (selectedQuarter === 1) {
                setSelectedQuarter(4);

                setSelectedQYear(
                  (previous) =>
                    previous - 1
                );
              } else {
                setSelectedQuarter(
                  (previous) =>
                    previous - 1
                );
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-card text-[14px] font-medium text-foreground hover:bg-secondary transition-colors"
          >
            <ChevronLeft
              size={14}
              strokeWidth={1.8}
            />

            Previous
          </button>

          <div className="inline-flex items-center gap-2 text-[14px] font-semibold text-foreground">
            <div className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center text-primary">
              <CalendarDays
                size={15}
                strokeWidth={1.8}
              />
            </div>

            Q{selectedQuarter}{" "}
            {selectedQYear}
          </div>

          <button
            type="button"
            onClick={() => {
              if (selectedQuarter === 4) {
                setSelectedQuarter(1);

                setSelectedQYear(
                  (previous) =>
                    previous + 1
                );
              } else {
                setSelectedQuarter(
                  (previous) =>
                    previous + 1
                );
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-card text-[14px] font-medium text-foreground hover:bg-secondary transition-colors"
          >
            Next

            <ChevronRight
              size={14}
              strokeWidth={1.8}
            />
          </button>
        </div>
      )}

      {activeRange && <p className="text-sm text-muted-foreground">Reporting period: {formatReportingRange(activeRange)}</p>}
      {/* Financial summary */}
      {allTransactions.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          {[
            {
              icon: (
                <Landmark
                  size={18}
                  strokeWidth={1.8}
                />
              ),
              label: "Recorded Net Movement",
              detail: "All-time income less expenses",
              iconClass: "bg-white/15 text-white",
              value:
                formatCurrency(
                  currentBalance
                ),
              valueClass:
                currentBalance < 0
                  ? "text-destructive"
                  : "text-foreground",
            },
            {
              icon: (
                <TrendingUp
                  size={18}
                  strokeWidth={1.8}
                />
              ),
              label: "Total Income",
              detail: "Selected reporting period",
              iconClass: "bg-success-soft text-success",
              value:
                formatCurrency(
                  totals.income
                ),
              valueClass:
                "text-success",
            },
            {
              icon: (
                <TrendingDown
                  size={18}
                  strokeWidth={1.8}
                />
              ),
              label: "Total Expenses",
              detail: "Selected reporting period",
              iconClass: "bg-destructive-soft text-destructive",
              value:
                formatCurrency(
                  totals.expense
                ),
              valueClass:
                "text-destructive",
            },
            {
              icon: (
                <Wallet
                  size={18}
                  strokeWidth={1.8}
                />
              ),
              label: "Period Net Movement",
              detail: "Income less expenses for period",
              iconClass: "bg-secondary text-primary",
              value:
                formatCurrency(
                  netBalance
                ),
              valueClass:
                netBalance < 0
                  ? "text-destructive"
                  : "text-foreground",
            },
          ].map(
            ({
              icon,
              label,
              value,
              valueClass,
              detail,
              iconClass,
            }, index) => (
              <div
                key={label}
                style={{ animationDelay: `${index * 60}ms` }}
                className={`min-w-0 rounded-2xl p-4 sm:p-5 border animate-card-enter shadow-card ${index === 0 ? "bg-gradient-to-br from-[#123C42] to-[#217A80] border-transparent text-white" : "bg-card border-border"}`}
              >
                
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-4 ${iconClass}`}>
                  {icon}
                </div>

                <p className={`text-[11px] sm:text-[12px] font-medium uppercase tracking-[0.07em] ${index === 0 ? "text-white/90" : "text-muted-foreground"}`}>
                  {label}
                </p>

                <p
                  className={`financial-value break-words text-[21px] sm:text-[25px] font-semibold tracking-[-0.02em] mt-1.5 ${index === 0 ? (currentBalance < 0 ? "text-red-200" : "text-white") : valueClass}`}
                >
                  {value}
                </p>
                <p className={`mt-2 text-xs ${index === 0 ? "text-white/90" : "text-muted-foreground"}`}>{detail}</p>
              </div>
            )
          )}
        </div>
      )}

      {/* Ledger filters and accounting register */}
      <section className="surface-card overflow-hidden">
        <div className="p-4 sm:p-5 space-y-4">
          <div><h3 className="section-heading">Transaction register</h3><p className="page-description">{filteredTransactions.length} entries · amounts in GHS</p></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="text-xs font-medium">Search<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Description or category" className="mt-1 block w-full rounded-lg border border-input bg-card px-3 py-2 text-sm" /></label>
            <label className="text-xs font-medium">Transaction type<select value={transactionType} onChange={e => setTransactionType(e.target.value)} className="mt-1 block w-full rounded-lg border border-input bg-card px-3 py-2 text-sm"><option value="all">All transactions</option><option value="income">Income</option><option value="expense">Expense</option></select></label>
            <label className="text-xs font-medium">Category<select value={category} onChange={e => setCategory(e.target.value)} className="mt-1 block w-full rounded-lg border border-input bg-card px-3 py-2 text-sm"><option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</select></label>
            <label className="text-xs font-medium">Wallet<select value={wallet} onChange={e => setWallet(e.target.value)} className="mt-1 block w-full rounded-lg border border-input bg-card px-3 py-2 text-sm"><option value="">All wallets</option>{wallets.map(w => <option key={w}>{w}</option>)}</select></label>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-sm">
            <thead className="bg-secondary text-foreground"><tr>{["Date", "Description / Category", "Wallet", "Approved / Recorded by", "Income", "Expense", "Details"].map((label, i) => <th key={label} scope="col" className={`px-4 py-3 font-semibold whitespace-nowrap ${i >= 4 ? "text-right" : "text-left"}`}>{label}</th>)}</tr></thead>
            <tbody>{paginatedTransactions.length ? paginatedTransactions.map(t => <tr key={t.id} className="border-b border-border even:bg-muted/20 hover:bg-secondary/40">
              <td className="px-4 py-3 whitespace-nowrap">{formatDateShort(t.date)}</td>
              <td className="px-4 py-3"><p className="font-medium">{t.description}</p><p className="text-xs text-muted-foreground">{t.category}</p>{t.correctionRevision > 0 && <span className="mt-1 inline-block rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">Corrected</span>}</td>
              <td className="px-4 py-3">{t.wallet || "—"}</td>
              <td className="px-4 py-3 text-muted-foreground">{t.approvedBy}</td>
              <td className="px-4 py-3 text-right tabular-nums font-medium text-success whitespace-nowrap">{t.type === "income" ? formatCurrency(t.amount) : "—"}</td>
              <td className="px-4 py-3 text-right tabular-nums font-medium text-destructive whitespace-nowrap">{t.type === "expense" ? formatCurrency(t.amount) : "—"}</td>
              <td className="px-4 py-3 text-right">{t.sourceRecordId && workspace.can("finance.read") ? <button type="button" onClick={() => setSelectedTransaction({ kind: t.source, id: t.sourceRecordId })} className="whitespace-nowrap rounded-md border border-border px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40" aria-label={`View transaction: ${t.description}`}>View</button> : <span className="text-xs text-muted-foreground">Service record</span>}</td>
            </tr>) : <tr><td colSpan={7} className="p-12 text-center text-muted-foreground">No transactions match the selected filters.</td></tr>}</tbody>
            <tfoot className="bg-secondary font-semibold"><tr><td colSpan={4} className="px-4 py-3">Filtered totals (all pages)</td><td className="px-4 py-3 text-right tabular-nums text-success whitespace-nowrap">{formatCurrency(totals.income)}</td><td className="px-4 py-3 text-right tabular-nums text-destructive whitespace-nowrap">{formatCurrency(totals.expense)}</td><td /></tr></tfoot>
          </table>
        </div>
      </section>

      {selectedRecord && selectedTransaction && <FinancialTransactionDetail
        key={`${selectedTransaction.kind}:${selectedTransaction.id}`}
        record={selectedRecord} kind={selectedTransaction.kind} workspace={workspace}
        onClose={() => setSelectedTransaction(null)} />}
      {/* Pagination */}
      {filteredTransactions.length >
        ITEMS_PER_PAGE && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
          <p className="text-[14px] text-muted-foreground">
            Showing{" "}
            <span className="font-medium text-foreground">
              {(currentPage - 1) *
                ITEMS_PER_PAGE +
                1}
            </span>{" "}
            to{" "}
            <span className="font-medium text-foreground">
              {Math.min(
                currentPage *
                  ITEMS_PER_PAGE,
                filteredTransactions.length
              )}
            </span>{" "}
            of{" "}
            <span className="font-medium text-foreground">
              {
                filteredTransactions.length
              }
            </span>{" "}
            records
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setCurrentPage(
                  (previous) =>
                    Math.max(
                      previous - 1,
                      1
                    )
                )
              }
              disabled={currentPage === 1}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border bg-card text-[14px] font-medium text-foreground disabled:opacity-40 disabled:cursor-not-allowed hover:bg-secondary transition-colors"
            >
              <ChevronLeft
                size={14}
                strokeWidth={1.8}
              />

              Previous
            </button>

            <span className="text-[14px] text-foreground font-medium px-2">
              Page {currentPage} of{" "}
              {totalPages}
            </span>

            <button
              type="button"
              onClick={() =>
                setCurrentPage(
                  (previous) =>
                    Math.min(
                      previous + 1,
                      totalPages
                    )
                )
              }
              disabled={
                currentPage === totalPages
              }
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border bg-card text-[14px] font-medium text-foreground disabled:opacity-40 disabled:cursor-not-allowed hover:bg-secondary transition-colors"
            >
              Next

              <ChevronRight
                size={14}
                strokeWidth={1.8}
              />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default function FinancialLedger() {
  return <ReportingPeriodsGate>{reportingPeriods => <IncomeAndExpenseTab reportingPeriods={reportingPeriods}/>}</ReportingPeriodsGate>;
}
