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
  const [filterType, setFilterType] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);

  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedQuarter, setSelectedQuarter] = useState(
    Math.floor(now.getMonth() / 3) + 1
  );
  const [selectedQYear, setSelectedQYear] = useState(now.getFullYear());

  useEffect(() => {
    const unsubscribeServices = subscribeToServiceRecords(
      (data) => {
        setServiceRecords(data);
        setServicesLoading(false);
      },
      (error) => {
        console.error("Error loading service records:", error);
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
        console.error("Error loading incomes:", error);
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
        console.error("Error loading expenses:", error);
        setExpensesLoading(false);
      }
    );

    return () => {
      unsubscribeServices();
      unsubscribeIncomes();
      unsubscribeExpenses();
    };
  }, []);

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

  const loading = servicesLoading || incomesLoading || expensesLoading;

  const getTimestampValue = (value) => {
    if (!value) return 0;
    if (typeof value?.toDate === "function") return value.toDate().getTime();
    if (typeof value?.seconds === "number") return value.seconds * 1000;
    const parsed = new Date(value).getTime();
    return Number.isNaN(parsed) ? 0 : parsed;
  };

  const parseDate = (dateStr) => {
    if (!dateStr) return null;
    const parsed = new Date(dateStr);
    if (Number.isNaN(parsed.getTime())) return null;
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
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

  const formatCurrency = (amount) => {
    const value = Number(amount) || 0;
    return `GH₵${value.toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })}`;
  };

  const getServiceIncomeAmount = (record) =>
    Number(record.offering || 0) +
    Number(record.childrenOffering || 0) +
    Number(record.contributions || 0) +
    Number(record.tithe || 0);

  const serviceTransactions = useMemo(() => {
    return serviceRecords
      .filter((record) => parseDate(record.date))
      .map((record) => {
        const isSunday =
          record.type === "sunday-service" || record.serviceType === "sunday";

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

  const allTransactions = useMemo(() => {
    return [...serviceTransactions, ...incomeTransactions, ...expenseTransactions].sort(
      (a, b) => {
        const dateDiff =
          (parseDate(b.date)?.getTime() || 0) - (parseDate(a.date)?.getTime() || 0);

        if (dateDiff !== 0) return dateDiff;

        return getTimestampValue(b.timestamp) - getTimestampValue(a.timestamp);
      }
    );
  }, [serviceTransactions, incomeTransactions, expenseTransactions]);

  const filteredTransactions = useMemo(() => {
    const today = new Date();
    const normalizedToday = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate()
    );

    return allTransactions.filter((transaction) => {
      const transDate = parseDate(transaction.date);

      if (!transDate) return filterType === "all";

      switch (filterType) {
        case "today":
          return transDate.getTime() === normalizedToday.getTime();

        case "week": {
          const weekAgo = new Date(normalizedToday);
          weekAgo.setDate(weekAgo.getDate() - 7);
          return transDate >= weekAgo && transDate <= normalizedToday;
        }

        case "month": {
          const monthAgo = new Date(normalizedToday);
          monthAgo.setDate(monthAgo.getDate() - 30);
          return transDate >= monthAgo && transDate <= normalizedToday;
        }

        case "monthly": {
          const monthStart = new Date(selectedYear, selectedMonth, 1);
          const monthEnd = new Date(selectedYear, selectedMonth + 1, 0);
          return transDate >= monthStart && transDate <= monthEnd;
        }

        case "quarterly": {
          const quarterStart = new Date(selectedQYear, (selectedQuarter - 1) * 3, 1);
          const quarterEnd = new Date(selectedQYear, selectedQuarter * 3, 0);
          return transDate >= quarterStart && transDate <= quarterEnd;
        }

        default:
          return true;
      }
    });
  }, [allTransactions, filterType, selectedMonth, selectedYear, selectedQuarter, selectedQYear]);

  const allTimeTotals = useMemo(() => {
    return allTransactions.reduce(
      (acc, transaction) => ({
        income: acc.income + (transaction.type === "income" ? transaction.amount : 0),
        expense:
          acc.expense + (transaction.type === "expense" ? transaction.amount : 0),
      }),
      { income: 0, expense: 0 }
    );
  }, [allTransactions]);

  const totals = useMemo(() => {
    return filteredTransactions.reduce(
      (acc, transaction) => ({
        income: acc.income + (transaction.type === "income" ? transaction.amount : 0),
        expense:
          acc.expense + (transaction.type === "expense" ? transaction.amount : 0),
      }),
      { income: 0, expense: 0 }
    );
  }, [filteredTransactions]);

  const currentBalance = allTimeTotals.income - allTimeTotals.expense;
  const netBalance = totals.income - totals.expense;

  const totalPages = Math.max(
    1,
    Math.ceil(filteredTransactions.length / ITEMS_PER_PAGE)
  );

  const paginatedTransactions = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredTransactions.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredTransactions, currentPage]);

  const exportTransactionsToCSV = (transactions) => {
    const headers = ["Date", "Type", "Description", "Approved By", "Amount"];
    const rows = transactions.map((transaction) => [
      transaction.date || "",
      transaction.type || "",
      `"${String(transaction.description || "").replace(/"/g, '""')}"`,
      `"${String(transaction.approvedBy || "").replace(/"/g, '""')}"`,
      formatCurrency(transaction.amount),
    ]);

    const csvContent = [headers.join(","), ...rows.map((row) => row.join(","))].join(
      "\n"
    );
    const blob = new Blob([csvContent], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const stamp = new Date().toISOString().split("T")[0];

    link.href = url;
    link.setAttribute("download", `income_expense_records_${stamp}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="text-center py-12 text-muted-foreground text-sm">
        Loading financial records...
      </div>
    );
  }

  return (
    <div className="space-y-6 p-1">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-foreground">
            Income & Expense Records
          </h2>
          <p className="text-muted-foreground mt-1 text-sm sm:text-base">
            Complete history of all income and expense transactions
          </p>
        </div>

        <button
          onClick={() => exportTransactionsToCSV(filteredTransactions)}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1C5181] hover:bg-[#17456d] text-white rounded-lg font-semibold text-sm transition-colors shadow-sm self-start"
        >
          <Download size={15} />
          <span className="hidden sm:inline">Export to CSV</span>
          <span className="sm:hidden">Export</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: "all", label: "All Time" },
          { id: "today", label: "Today" },
          { id: "week", label: "Last 7 Days" },
          { id: "month", label: "Last 30 Days" },
          { id: "monthly", label: "By Month" },
          { id: "quarterly", label: "By Quarter" },
        ].map((filter) => (
          <button
            key={filter.id}
            onClick={() => setFilterType(filter.id)}
            className={`h-9 sm:h-10 px-3 sm:px-4 rounded-lg font-medium text-xs sm:text-sm transition-all ${
              filterType === filter.id
                ? "bg-primary text-primary-foreground shadow-sm"
                : "bg-muted text-foreground hover:bg-muted/80"
            }`}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {filterType === "monthly" && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
          <button
            type="button"
            onClick={() => {
              if (selectedMonth === 0) {
                setSelectedMonth(11);
                setSelectedYear((prev) => prev - 1);
              } else {
                setSelectedMonth((prev) => prev - 1);
              }
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted"
          >
            <ChevronLeft size={14} />
            Previous
          </button>

          <div className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
            <CalendarDays size={15} className="text-muted-foreground" />
            {MONTH_NAMES[selectedMonth]} {selectedYear}
          </div>

          <button
            type="button"
            onClick={() => {
              if (selectedMonth === 11) {
                setSelectedMonth(0);
                setSelectedYear((prev) => prev + 1);
              } else {
                setSelectedMonth((prev) => prev + 1);
              }
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted"
          >
            Next
            <ChevronRight size={14} />
          </button>
        </div>
      )}

      {filterType === "quarterly" && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
          <button
            type="button"
            onClick={() => {
              if (selectedQuarter === 1) {
                setSelectedQuarter(4);
                setSelectedQYear((prev) => prev - 1);
              } else {
                setSelectedQuarter((prev) => prev - 1);
              }
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted"
          >
            <ChevronLeft size={14} />
            Previous
          </button>

          <div className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
            <CalendarDays size={15} className="text-muted-foreground" />
            Q{selectedQuarter} {selectedQYear}
          </div>

          <button
            type="button"
            onClick={() => {
              if (selectedQuarter === 4) {
                setSelectedQuarter(1);
                setSelectedQYear((prev) => prev + 1);
              } else {
                setSelectedQuarter((prev) => prev + 1);
              }
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted"
          >
            Next
            <ChevronRight size={14} />
          </button>
        </div>
      )}

      {allTransactions.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          {[
            {
              icon: <Landmark size={16} />,
              label: "Current Balance",
              value: formatCurrency(currentBalance),
              cls: currentBalance >= 0 ? "text-[#1C5181]" : "text-red-600",
            },
            {
              icon: <TrendingUp size={16} />,
              label: "Total Income",
              value: formatCurrency(totals.income),
              cls: "text-emerald-600",
            },
            {
              icon: <TrendingDown size={16} />,
              label: "Total Expenses",
              value: formatCurrency(totals.expense),
              cls: "text-red-600",
            },
            {
              icon: <Wallet size={16} />,
              label: "Net Balance",
              value: formatCurrency(netBalance),
              cls: netBalance >= 0 ? "text-[#1C5181]" : "text-red-600",
            },
          ].map(({ icon, label, value, cls }) => (
            <div
              key={label}
              className="bg-card rounded-xl p-4 sm:p-5 border border-border shadow-sm"
            >
              <div className="flex items-center gap-1.5 sm:gap-2 text-muted-foreground mb-1.5 sm:mb-2">
                {icon}
                <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wide">
                  {label}
                </p>
              </div>
              <p className={`text-xl sm:text-2xl font-bold ${cls}`}>{value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="hidden md:block overflow-x-auto rounded-xl border border-border shadow-sm">
        <table className="w-full">
          <thead>
            <tr className="bg-primary text-primary-foreground">
              {[
                { label: "Date", align: "left" },
                { label: "Type", align: "left" },
                { label: "Description", align: "left" },
                { label: "Approved By", align: "left" },
                { label: "Amount", align: "right" },
              ].map(({ label, align }) => (
                <th
                  key={label}
                  className={`px-6 py-4 font-semibold text-sm whitespace-nowrap ${
                    align === "right" ? "text-right" : "text-left"
                  }`}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {paginatedTransactions.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-6 py-16 text-center text-muted-foreground text-sm"
                >
                  {allTransactions.length === 0
                    ? "No financial records yet."
                    : "No transactions match the selected filter."}
                </td>
              </tr>
            ) : (
              paginatedTransactions.map((transaction, idx) => (
                <tr
                  key={transaction.id}
                  className={`border-b border-border transition-colors hover:bg-muted/40 ${
                    idx % 2 !== 0 ? "bg-muted/20" : ""
                  }`}
                >
                  <td className="px-6 py-4 text-foreground font-medium text-sm whitespace-nowrap">
                    {formatDate(transaction.date)}
                  </td>
                  <td className="px-6 py-4 text-sm">
                    {transaction.type === "income" ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
                        <TrendingUp size={11} />
                        Income
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-700">
                        <TrendingDown size={11} />
                        Expense
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-sm text-foreground">
                    {transaction.description || "-"}
                  </td>
                  <td className="px-6 py-4 text-sm text-foreground">
                    {transaction.approvedBy || "-"}
                  </td>
                  <td
                    className={`px-6 py-4 text-right text-sm font-semibold tabular-nums ${
                      transaction.type === "income"
                        ? "text-emerald-600"
                        : "text-red-600"
                    }`}
                  >
                    {formatCurrency(transaction.amount)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="md:hidden space-y-3">
        {paginatedTransactions.length === 0 ? (
          <div className="rounded-xl border border-border bg-card px-5 py-12 text-center text-muted-foreground text-sm">
            {allTransactions.length === 0
              ? "No financial records yet."
              : "No transactions match the selected filter."}
          </div>
        ) : (
          paginatedTransactions.map((transaction) => (
            <div
              key={transaction.id}
              className="rounded-xl border border-border bg-card p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-foreground">
                  {formatDateShort(transaction.date)}
                </p>

                {transaction.type === "income" ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700">
                    <TrendingUp size={10} />
                    Income
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-red-100 text-red-700">
                    <TrendingDown size={10} />
                    Expense
                  </span>
                )}
              </div>

              <div className="space-y-2 text-xs">
                <div>
                  <p className="text-muted-foreground">Description</p>
                  <p className="font-medium text-foreground leading-relaxed">
                    {transaction.description || "-"}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 pt-2 border-t border-border">
                  <div>
                    <p className="text-muted-foreground">Approved By</p>
                    <p className="font-medium text-foreground">
                      {transaction.approvedBy || "-"}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-muted-foreground">Amount</p>
                    <p
                      className={`font-bold text-sm tabular-nums ${
                        transaction.type === "income"
                          ? "text-emerald-600"
                          : "text-red-600"
                      }`}
                    >
                      {formatCurrency(transaction.amount)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {filteredTransactions.length > ITEMS_PER_PAGE && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-sm text-muted-foreground">
            Showing{" "}
            <span className="font-medium text-foreground">
              {(currentPage - 1) * ITEMS_PER_PAGE + 1}
            </span>{" "}
            to{" "}
            <span className="font-medium text-foreground">
              {Math.min(currentPage * ITEMS_PER_PAGE, filteredTransactions.length)}
            </span>{" "}
            of{" "}
            <span className="font-medium text-foreground">
              {filteredTransactions.length}
            </span>{" "}
            records
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
              disabled={currentPage === 1}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted"
            >
              <ChevronLeft size={14} />
              Previous
            </button>

            <span className="text-sm text-foreground font-medium px-2">
              Page {currentPage} of {totalPages}
            </span>

            <button
              type="button"
              onClick={() =>
                setCurrentPage((prev) => Math.min(prev + 1, totalPages))
              }
              disabled={currentPage === totalPages}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted"
            >
              Next
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default IncomeAndExpenseTab;