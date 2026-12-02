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

import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../firebase/firebase";
import { subscribeToServiceRecords } from "../Lib/serviceRecords";

const ITEMS_PER_PAGE = 20;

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

const IncomeAndExpenseTab = () => {
  const [serviceRecords, setServiceRecords] = useState([]);
  const [incomes, setIncomes] = useState([]);
  const [expenses, setExpenses] = useState([]);

  const [servicesLoading, setServicesLoading] = useState(true);
  const [incomesLoading, setIncomesLoading] = useState(true);
  const [expensesLoading, setExpensesLoading] = useState(true);

  /*
   * Determines which date range currently controls the data shown
   * in the summary cards and transaction list.
   */
  const [filterType, setFilterType] = useState("all");

  const [currentPage, setCurrentPage] = useState(1);

  const now = new Date();

  const [selectedMonth, setSelectedMonth] = useState(
    now.getMonth()
  );

  const [selectedYear, setSelectedYear] = useState(
    now.getFullYear()
  );

  const [selectedQuarter, setSelectedQuarter] = useState(
    Math.floor(now.getMonth() / 3) + 1
  );

  const [selectedQYear, setSelectedQYear] = useState(
    now.getFullYear()
  );

  /*
   * Subscribe to each financial data source in real time.
   *
   * Service offerings, manually entered income and expenses are stored
   * separately, but this page combines them into one transaction history.
   */
  useEffect(() => {
    const unsubscribeServices = subscribeToServiceRecords(
      (data) => {
        setServiceRecords(data);
        setServicesLoading(false);
      },
      (error) => {
        console.error(
          "Error loading service records:",
          error
        );

        setServicesLoading(false);
      }
    );

    const unsubscribeIncomes = onSnapshot(
      collection(db, "incomes"),
      (snapshot) => {
        const data = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));

        setIncomes(data);
        setIncomesLoading(false);
      },
      (error) => {
        console.error(
          "Error loading incomes:",
          error
        );

        setIncomesLoading(false);
      }
    );

    const unsubscribeExpenses = onSnapshot(
      collection(db, "expenses"),
      (snapshot) => {
        const data = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));

        setExpenses(data);
        setExpensesLoading(false);
      },
      (error) => {
        console.error(
          "Error loading expenses:",
          error
        );

        setExpensesLoading(false);
      }
    );

    return () => {
      unsubscribeServices();
      unsubscribeIncomes();
      unsubscribeExpenses();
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
    filterType,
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

  const parseDate = (dateStr) => {
    if (!dateStr) return null;

    const parsed = new Date(dateStr);

    if (Number.isNaN(parsed.getTime())) {
      return null;
    }

    return new Date(
      parsed.getFullYear(),
      parsed.getMonth(),
      parsed.getDate()
    );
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
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })}`;
  };

  /*
   * Service income is the combined amount received through offerings,
   * children's offerings, contributions and tithe.
   */
  const getServiceIncomeAmount = (record) =>
    Number(record.offering || 0) +
    Number(record.childrenOffering || 0) +
    Number(record.contributions || 0) +
    Number(record.tithe || 0);

  /*
   * Convert the different financial data sources into one common
   * transaction structure before filtering and displaying them.
   */
  const serviceTransactions = useMemo(() => {
    return serviceRecords
      .filter((record) => parseDate(record.date))
      .map((record) => {
        const isSunday =
          record.type === "sunday-service" ||
          record.serviceType === "sunday";

        return {
          id: `service-${record.id}`,
          type: "income",
          source: "service",
          date: record.date,
          amount: getServiceIncomeAmount(record),
          description: isSunday
            ? "Sunday Service Offering"
            : "Midweek Service Offering",
          approvedBy: "Service Record",
          timestamp: record.timestamp || null,
        };
      });
  }, [serviceRecords]);

  const incomeTransactions = useMemo(() => {
    return incomes
      .filter((income) => parseDate(income.date))
      .map((income) => ({
        id: `income-${income.id}`,
        type: "income",
        source: "income",
        date: income.date,
        amount: Number(income.amount) || 0,
        description: income.description || "Income",
        approvedBy: income.approvedBy || "-",
        timestamp: income.timestamp || null,
      }));
  }, [incomes]);

  const expenseTransactions = useMemo(() => {
    return expenses
      .filter((expense) => parseDate(expense.date))
      .map((expense) => ({
        id: `expense-${expense.id}`,
        type: "expense",
        source: "expense",
        date: expense.date,
        amount: Number(expense.amount) || 0,
        description: expense.description || "Expense",
        approvedBy: expense.approvedBy || "-",
        timestamp: expense.timestamp || null,
      }));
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
  const filteredTransactions = useMemo(() => {
    const today = new Date();

    const normalizedToday = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate()
    );

    return allTransactions.filter((transaction) => {
      const transDate = parseDate(transaction.date);

      if (!transDate) {
        return filterType === "all";
      }

      switch (filterType) {
        case "today":
          return (
            transDate.getTime() ===
            normalizedToday.getTime()
          );

        case "week": {
          const weekAgo = new Date(normalizedToday);
          weekAgo.setDate(weekAgo.getDate() - 7);

          return (
            transDate >= weekAgo &&
            transDate <= normalizedToday
          );
        }

        case "month": {
          const monthAgo = new Date(normalizedToday);
          monthAgo.setDate(monthAgo.getDate() - 30);

          return (
            transDate >= monthAgo &&
            transDate <= normalizedToday
          );
        }

        case "monthly": {
          const monthStart = new Date(
            selectedYear,
            selectedMonth,
            1
          );

          const monthEnd = new Date(
            selectedYear,
            selectedMonth + 1,
            0
          );

          return (
            transDate >= monthStart &&
            transDate <= monthEnd
          );
        }

        case "quarterly": {
          const quarterStart = new Date(
            selectedQYear,
            (selectedQuarter - 1) * 3,
            1
          );

          const quarterEnd = new Date(
            selectedQYear,
            selectedQuarter * 3,
            0
          );

          return (
            transDate >= quarterStart &&
            transDate <= quarterEnd
          );
        }

        default:
          return true;
      }
    });
  }, [
    allTransactions,
    filterType,
    selectedMonth,
    selectedYear,
    selectedQuarter,
    selectedQYear,
  ]);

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
    const headers = [
      "Date",
      "Type",
      "Description",
      "Approved By",
      "Amount",
    ];

    const rows = transactions.map(
      (transaction) => [
        transaction.date || "",
        transaction.type || "",
        `"${String(
          transaction.description || ""
        ).replace(/"/g, '""')}"`,
        `"${String(
          transaction.approvedBy || ""
        ).replace(/"/g, '""')}"`,
        formatCurrency(transaction.amount),
      ]
    );

    const csvContent = [
      headers.join(","),
      ...rows.map((row) => row.join(",")),
    ].join("\n");

    const blob = new Blob([csvContent], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    const stamp = new Date()
      .toISOString()
      .split("T")[0];

    link.href = url;

    link.setAttribute(
      "download",
      `income_expense_records_${stamp}.csv`
    );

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
    { id: "monthly", label: "By Month" },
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
            Income & Expense Records
          </h2>

          <p className="mt-2 text-[15px] sm:text-base text-muted-foreground leading-relaxed">
            Complete history of all income and
            expense transactions
          </p>
        </div>

        <button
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
              label: "Current Balance",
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
              label: "Net Balance",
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

      <div>
        <h3 className="text-lg font-semibold text-foreground">Transaction history</h3>
        <p className="mt-1 text-sm text-muted-foreground">Income and expense activity for the selected period.</p>
      </div>

      {/* Desktop transaction table */}
      <div className="hidden md:block overflow-x-auto bg-card rounded-2xl border border-border">
        <table className="w-full min-w-[680px]">
          
          <thead>
            <tr className="bg-secondary border-y border-border">
              {[
                {
                  label: "Date",
                  align: "left",
                },
                {
                  label: "Type",
                  align: "left",
                },
                {
                  label: "Description",
                  align: "left",
                },
                {
                  label: "Approved By",
                  align: "left",
                },
                {
                  label: "Amount",
                  align: "right",
                },
              ].map(
                ({ label, align }) => (
                  <th
                    key={label}
                    className={`px-6 py-4 text-[13px] font-semibold text-foreground whitespace-nowrap ${
                      align === "right"
                        ? "text-right"
                        : "text-left"
                    }`}
                  >
                    {label}
                  </th>
                )
              )}
            </tr>
          </thead>

          <tbody>
            {paginatedTransactions.length ===
            0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-6 py-16 text-center text-[14px] text-muted-foreground"
                >
                  {allTransactions.length ===
                  0
                    ? "No financial records yet."
                    : "No transactions match the selected filter."}
                </td>
              </tr>
            ) : (
              paginatedTransactions.map(
                (transaction) => (
                  <tr
                    key={transaction.id}
                    className="border-b last:border-b-0 border-border even:bg-muted/20 hover:bg-secondary/40 transition-colors"
                  >
                    <td className="px-6 py-4 text-[14px] font-medium text-foreground whitespace-nowrap">
                      {formatDate(
                        transaction.date
                      )}
                    </td>

                    <td className="px-6 py-4 text-[14px]">
                      {/*
                       * These are functional colours rather than decoration.
                       * The muted backgrounds make income and expense easy
                       * to distinguish without creating visual noise.
                       */}
                      {transaction.type ===
                      "income" ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium bg-success-soft text-success">
                          <TrendingUp
                            size={11}
                            strokeWidth={
                              1.8
                            }
                          />

                          Income
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium bg-destructive-soft text-destructive">
                          <TrendingDown
                            size={11}
                            strokeWidth={
                              1.8
                            }
                          />

                          Expense
                        </span>
                      )}
                    </td>

                    <td className="px-6 py-4 text-[14px] text-foreground">
                      {transaction.description ||
                        "-"}
                    </td>

                    <td className="px-6 py-4 text-[14px] text-muted-foreground">
                      {transaction.approvedBy ||
                        "-"}
                    </td>

                    <td
                      className={`px-6 py-4 text-right text-[14px] font-semibold tabular-nums ${
                        transaction.type ===
                        "income"
                          ? "text-success"
                          : "text-destructive"
                      }`}
                    >
                      {transaction.type ===
                      "income"
                        ? "+"
                        : "-"}

                      {formatCurrency(
                        transaction.amount
                      )}
                    </td>
                  </tr>
                )
              )
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile transaction cards */}
      <div className="md:hidden space-y-3">
        {paginatedTransactions.length ===
        0 ? (
          <div className="rounded-2xl border border-border bg-card px-5 py-12 text-center text-[14px] text-muted-foreground">
            {allTransactions.length === 0
              ? "No financial records yet."
              : "No transactions match the selected filter."}
          </div>
        ) : (
          paginatedTransactions.map(
            (transaction) => (
              <div
                key={transaction.id}
                className="rounded-2xl border border-border bg-card p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[14px] font-semibold text-foreground">
                    {formatDateShort(
                      transaction.date
                    )}
                  </p>

                  {transaction.type ===
                  "income" ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-success-soft text-success">
                      <TrendingUp
                        size={10}
                        strokeWidth={1.8}
                      />

                      Income
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-destructive-soft text-destructive">
                      <TrendingDown
                        size={10}
                        strokeWidth={1.8}
                      />

                      Expense
                    </span>
                  )}
                </div>

                <div>
                  <p className="text-[12px] text-muted-foreground">
                    Description
                  </p>

                  <p className="text-[14px] font-medium text-foreground leading-relaxed mt-1">
                    {transaction.description ||
                      "-"}
                  </p>
                </div>

                <div className="flex items-end justify-between gap-3 pt-3 border-t border-border">
                  <div>
                    <p className="text-[12px] text-muted-foreground">
                      Approved By
                    </p>

                    <p className="text-[13px] font-medium text-foreground mt-1">
                      {transaction.approvedBy ||
                        "-"}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-[12px] text-muted-foreground">
                      Amount
                    </p>

                    <p
                      className={`text-[15px] font-semibold tabular-nums mt-1 ${
                        transaction.type ===
                        "income"
                          ? "text-success"
                          : "text-destructive"
                      }`}
                    >
                      {transaction.type ===
                      "income"
                        ? "+"
                        : "-"}

                      {formatCurrency(
                        transaction.amount
                      )}
                    </p>
                  </div>
                </div>
              </div>
            )
          )
        )}
      </div>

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

export default IncomeAndExpenseTab;