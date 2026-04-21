import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Printer,
  TrendingUp,
  TrendingDown,
  Wallet,
  Landmark,
  Scale,
} from "lucide-react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../firebase/firebase";
import { subscribeToServiceRecords } from "../Lib/serviceRecords";

const MONTHS = [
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

const MonthlyReportsTab = () => {
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [serviceRecords, setServiceRecords] = useState([]);
  const [incomes, setIncomes] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const [loadingIncomes, setLoadingIncomes] = useState(true);
  const [loadingExpenses, setLoadingExpenses] = useState(true);

  useEffect(() => {
    const unsubscribeServices = subscribeToServiceRecords(
      (data) => {
        setServiceRecords(data);
        setLoadingServices(false);
      },
      (error) => {
        console.error("Error loading service records:", error);
        setLoadingServices(false);
      }
    );

    const unsubscribeIncomes = onSnapshot(
      collection(db, "incomes"),
      (snapshot) => {
        setIncomes(
          snapshot.docs.map((doc) => ({
            id: doc.id,
            type: "income",
            ...doc.data(),
          }))
        );
        setLoadingIncomes(false);
      },
      (error) => {
        console.error("Error loading incomes:", error);
        setLoadingIncomes(false);
      }
    );

    const unsubscribeExpenses = onSnapshot(
      collection(db, "expenses"),
      (snapshot) => {
        setExpenses(
          snapshot.docs.map((doc) => ({
            id: doc.id,
            type: "expense",
            ...doc.data(),
          }))
        );
        setLoadingExpenses(false);
      },
      (error) => {
        console.error("Error loading expenses:", error);
        setLoadingExpenses(false);
      }
    );

    return () => {
      unsubscribeServices();
      unsubscribeIncomes();
      unsubscribeExpenses();
    };
  }, []);

  const loading = loadingServices || loadingIncomes || loadingExpenses;

  const parseDate = (dateStr) => {
    if (!dateStr) return null;
    const date = new Date(dateStr);
    if (Number.isNaN(date.getTime())) return null;
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  };

  const formatDate = (dateStr) => {
    const date = parseDate(dateStr);
    if (!date) return "-";
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const getServiceIncomeAmount = (service) =>
    (service.offering || 0) +
    (service.childrenOffering || 0) +
    (service.contributions || 0) +
    (service.tithe || 0);

  const currentMonthStart = useMemo(
    () => new Date(selectedYear, selectedMonth, 1),
    [selectedMonth, selectedYear]
  );

  const currentMonthEnd = useMemo(
    () => new Date(selectedYear, selectedMonth + 1, 0),
    [selectedMonth, selectedYear]
  );

  const serviceIncomeTransactions = useMemo(() => {
    return serviceRecords
      .filter((service) => parseDate(service.date))
      .map((service) => {
        const isSunday =
          service.type === "sunday-service" || service.serviceType === "sunday";

        return {
          id: `service-${service.id}`,
          source: "service",
          type: "income",
          date: service.date,
          amount: getServiceIncomeAmount(service),
          description: isSunday ? "Sunday Service Offering" : "Midweek Service Offering",
          approvedBy: "Service Record",
          raw: service,
        };
      });
  }, [serviceRecords]);

  const manualIncomeTransactions = useMemo(() => {
    return incomes
      .filter((income) => parseDate(income.date))
      .map((income) => ({
        id: `income-${income.id}`,
        source: "income",
        type: "income",
        date: income.date,
        amount: Number(income.amount) || 0,
        description: income.description || "Income",
        approvedBy: income.approvedBy || "-",
        raw: income,
      }));
  }, [incomes]);

  const expenseTransactions = useMemo(() => {
    return expenses
      .filter((expense) => parseDate(expense.date))
      .map((expense) => ({
        id: `expense-${expense.id}`,
        source: "expense",
        type: "expense",
        date: expense.date,
        amount: Number(expense.amount) || 0,
        description: expense.description || "Expense",
        approvedBy: expense.approvedBy || "-",
        raw: expense,
      }));
  }, [expenses]);

  const allTransactions = useMemo(() => {
    return [
      ...serviceIncomeTransactions,
      ...manualIncomeTransactions,
      ...expenseTransactions,
    ].sort((a, b) => {
      const aTime = parseDate(a.date)?.getTime() || 0;
      const bTime = parseDate(b.date)?.getTime() || 0;
      return aTime - bTime;
    });
  }, [serviceIncomeTransactions, manualIncomeTransactions, expenseTransactions]);

  const monthTransactions = useMemo(() => {
    return allTransactions.filter((transaction) => {
      const date = parseDate(transaction.date);
      return date && date >= currentMonthStart && date <= currentMonthEnd;
    });
  }, [allTransactions, currentMonthStart, currentMonthEnd]);

  const servicesInMonth = useMemo(() => {
    return serviceRecords.filter((service) => {
      const date = parseDate(service.date);
      return date && date >= currentMonthStart && date <= currentMonthEnd;
    });
  }, [serviceRecords, currentMonthStart, currentMonthEnd]);

  const allIncome = useMemo(() => {
    return monthTransactions
      .filter((transaction) => transaction.type === "income")
      .sort((a, b) => {
        const aTime = parseDate(a.date)?.getTime() || 0;
        const bTime = parseDate(b.date)?.getTime() || 0;
        return bTime - aTime;
      });
  }, [monthTransactions]);

  const allExpenses = useMemo(() => {
    return monthTransactions
      .filter((transaction) => transaction.type === "expense")
      .sort((a, b) => {
        const aTime = parseDate(a.date)?.getTime() || 0;
        const bTime = parseDate(b.date)?.getTime() || 0;
        return bTime - aTime;
      });
  }, [monthTransactions]);

  const totalIncome = useMemo(() => {
    return allIncome.reduce((sum, item) => sum + item.amount, 0);
  }, [allIncome]);

  const totalExpense = useMemo(() => {
    return allExpenses.reduce((sum, item) => sum + item.amount, 0);
  }, [allExpenses]);

  const balanceAtStart = useMemo(() => {
    return allTransactions.reduce((sum, transaction) => {
      const date = parseDate(transaction.date);
      if (!date || date >= currentMonthStart) return sum;
      return sum + (transaction.type === "income" ? transaction.amount : -transaction.amount);
    }, 0);
  }, [allTransactions, currentMonthStart]);

  const netBalance = totalIncome - totalExpense;
  const balanceAtEnd = balanceAtStart + netBalance;
  const balanceRatio = totalIncome > 0 ? (netBalance / totalIncome) * 100 : 0;

  const handlePreviousMonth = () => {
    if (selectedMonth === 0) {
      setSelectedMonth(11);
      setSelectedYear((prev) => prev - 1);
    } else {
      setSelectedMonth((prev) => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 11) {
      setSelectedMonth(0);
      setSelectedYear((prev) => prev + 1);
    } else {
      setSelectedMonth((prev) => prev + 1);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="text-center py-12 text-muted-foreground text-sm">
        Loading report...
      </div>
    );
  }

  return (
    <div className="space-y-8 p-1">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-foreground">
            Monthly Financial Report
          </h2>
          <p className="text-muted-foreground mt-2 text-sm sm:text-base">
            Detailed breakdown of church finances by month
          </p>
        </div>

        <button
          onClick={handlePrint}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1C5181] hover:bg-[#17456d] text-white rounded-lg font-semibold text-sm transition-colors shadow-sm self-start"
        >
          <Printer size={15} />
          Print Report
        </button>
      </div>

      <div className="flex gap-3 items-center justify-center rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
        <button
          onClick={handlePreviousMonth}
          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border text-foreground hover:bg-muted transition-colors font-medium text-sm"
        >
          <ChevronLeft size={14} />
          Previous
        </button>

        <h3 className="text-xl sm:text-2xl font-bold text-foreground min-w-[180px] text-center">
          {MONTHS[selectedMonth]} {selectedYear}
        </h3>

        <button
          onClick={handleNextMonth}
          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border text-foreground hover:bg-muted transition-colors font-medium text-sm"
        >
          Next
          <ChevronRight size={14} />
        </button>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-6 gap-3 sm:gap-4 print:grid-cols-6">
        {[
          {
            label: "Start Balance",
            value: balanceAtStart,
            icon: <Landmark size={16} />,
            cls: balanceAtStart >= 0 ? "text-emerald-600" : "text-red-600",
          },
          {
            label: "Total Income",
            value: totalIncome,
            icon: <TrendingUp size={16} />,
            cls: "text-emerald-600",
            prefix: "+",
          },
          {
            label: "Total Expenses",
            value: totalExpense,
            icon: <TrendingDown size={16} />,
            cls: "text-red-600",
            prefix: "-",
          },
          {
            label: "Net Change",
            value: Math.abs(netBalance),
            icon: <Scale size={16} />,
            cls: netBalance >= 0 ? "text-emerald-600" : "text-red-600",
            prefix: netBalance >= 0 ? "+" : "-",
          },
          {
            label: "End Balance",
            value: balanceAtEnd,
            icon: <Wallet size={16} />,
            cls: balanceAtEnd >= 0 ? "text-[#1C5181]" : "text-red-600",
          },
          {
            label: "Balance Ratio",
            value: balanceRatio,
            icon: <Landmark size={16} />,
            cls: "text-[#1C5181]",
            suffix: "%",
            border: "border-2 border-[#1C5181]/20",
          },
        ].map(({ label, value, icon, cls, prefix = "", suffix = "", border = "border border-border" }) => (
          <div
            key={label}
            className={`bg-card rounded-xl p-4 sm:p-5 ${border} shadow-sm print:break-inside-avoid`}
          >
            <div className="flex items-center gap-2 text-muted-foreground mb-2">
              {icon}
              <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wide">
                {label}
              </p>
            </div>
            <p className={`text-xl sm:text-2xl font-bold ${cls}`}>
              {prefix}
              {Number(value).toFixed(1)}
              {suffix}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 print:grid-cols-2">
        <div className="rounded-xl border border-border overflow-hidden bg-card shadow-sm print:break-inside-avoid">
          <div className="bg-[#1C5181] text-white px-6 py-4">
            <h3 className="text-lg font-bold">Income Breakdown ({allIncome.length})</h3>
          </div>

          <div className="divide-y divide-border">
            {allIncome.length === 0 ? (
              <div className="px-6 py-8 text-center text-muted-foreground text-sm">
                No income recorded
              </div>
            ) : (
              allIncome.map((income) => (
                <div
                  key={income.id}
                  className="px-6 py-4 hover:bg-muted/30 transition-colors"
                >
                  <div className="flex justify-between items-start gap-4">
                    <div>
                      <p className="font-semibold text-foreground text-sm">
                        {income.description}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {formatDate(income.date)}
                      </p>
                    </div>
                    <p className="font-bold text-emerald-600 text-sm whitespace-nowrap">
                      +{income.amount.toFixed(2)}
                    </p>
                  </div>
                </div>
              ))
            )}

            {allIncome.length > 0 && (
              <div className="px-6 py-4 bg-emerald-50 border-t-2 border-emerald-200">
                <div className="flex justify-between items-center">
                  <p className="font-bold text-emerald-700">Total Income</p>
                  <p className="text-lg font-bold text-emerald-700">
                    {totalIncome.toFixed(2)}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-border overflow-hidden bg-card shadow-sm print:break-inside-avoid">
          <div className="bg-red-600 text-white px-6 py-4">
            <h3 className="text-lg font-bold">Expense Breakdown ({allExpenses.length})</h3>
          </div>

          <div className="divide-y divide-border">
            {allExpenses.length === 0 ? (
              <div className="px-6 py-8 text-center text-muted-foreground text-sm">
                No expenses recorded
              </div>
            ) : (
              allExpenses.map((expense) => (
                <div
                  key={expense.id}
                  className="px-6 py-4 hover:bg-muted/30 transition-colors"
                >
                  <div className="flex justify-between items-start gap-4">
                    <div>
                      <p className="font-semibold text-foreground text-sm">
                        {expense.description}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Approved by {expense.approvedBy}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(expense.date)}
                      </p>
                    </div>
                    <p className="font-bold text-red-600 text-sm whitespace-nowrap">
                      -{expense.amount.toFixed(2)}
                    </p>
                  </div>
                </div>
              ))
            )}

            {allExpenses.length > 0 && (
              <div className="px-6 py-4 bg-red-50 border-t-2 border-red-200">
                <div className="flex justify-between items-center">
                  <p className="font-bold text-red-700">Total Expenses</p>
                  <p className="text-lg font-bold text-red-700">
                    {totalExpense.toFixed(2)}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border overflow-hidden bg-card shadow-sm print:break-inside-avoid">
        <div className="bg-primary text-primary-foreground px-6 py-4">
          <h3 className="text-lg font-bold">Summary</h3>
        </div>

        <div className="px-6 py-6 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">Services Held</p>
              <p className="text-2xl font-bold text-foreground mt-1">
                {servicesInMonth.length}
              </p>
            </div>

            <div>
              <p className="text-sm text-muted-foreground">Transactions</p>
              <p className="text-2xl font-bold text-foreground mt-1">
                {monthTransactions.length}
              </p>
            </div>

            <div>
              <p className="text-sm text-muted-foreground">Expense Count</p>
              <p className="text-2xl font-bold text-red-600 mt-1">
                {allExpenses.length}
              </p>
            </div>

            <div>
              <p className="text-sm text-muted-foreground">Income Count</p>
              <p className="text-2xl font-bold text-emerald-600 mt-1">
                {allIncome.length}
              </p>
            </div>
          </div>

          <div className="border-t border-border pt-4 mt-4">
            <p className="text-sm text-muted-foreground">Month-end Balance</p>
            <p
              className={`text-3xl font-bold mt-2 ${
                netBalance >= 0 ? "text-emerald-600" : "text-red-600"
              }`}
            >
              {netBalance >= 0 ? "+" : "-"}
              {Math.abs(netBalance).toFixed(2)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MonthlyReportsTab;