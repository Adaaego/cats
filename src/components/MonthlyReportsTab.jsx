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
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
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
      (data) => { setServiceRecords(data); setLoadingServices(false); },
      (error) => { console.error("Error loading service records:", error); setLoadingServices(false); }
    );
    const unsubscribeIncomes = onSnapshot(
      collection(db, "incomes"),
      (snapshot) => {
        setIncomes(snapshot.docs.map((doc) => ({ id: doc.id, type: "income", ...doc.data() })));
        setLoadingIncomes(false);
      },
      (error) => { console.error("Error loading incomes:", error); setLoadingIncomes(false); }
    );
    const unsubscribeExpenses = onSnapshot(
      collection(db, "expenses"),
      (snapshot) => {
        setExpenses(snapshot.docs.map((doc) => ({ id: doc.id, type: "expense", ...doc.data() })));
        setLoadingExpenses(false);
      },
      (error) => { console.error("Error loading expenses:", error); setLoadingExpenses(false); }
    );
    return () => { unsubscribeServices(); unsubscribeIncomes(); unsubscribeExpenses(); };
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
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  const formatCurrency = (value) => {
    const absoluteAmount = Math.abs(Number(value) || 0);
    return `GH₵${absoluteAmount.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  };

  const formatSignedCurrency = (value) => {
    const amount = Number(value) || 0;
    if (amount > 0) return `+${formatCurrency(amount)}`;
    if (amount < 0) return `-${formatCurrency(amount)}`;
    return formatCurrency(amount);
  };

  const getServiceIncomeAmount = (service) =>
    Number(service.offering || 0) + Number(service.childrenOffering || 0) +
    Number(service.contributions || 0) + Number(service.tithe || 0);

  const currentMonthStart = useMemo(() => new Date(selectedYear, selectedMonth, 1), [selectedMonth, selectedYear]);
  const currentMonthEnd   = useMemo(() => new Date(selectedYear, selectedMonth + 1, 0), [selectedMonth, selectedYear]);

  const serviceIncomeTransactions = useMemo(() =>
    serviceRecords.filter((s) => parseDate(s.date)).map((service) => {
      const isSunday = service.type === "sunday-service" || service.serviceType === "sunday";
      return {
        id: `service-${service.id}`, source: "service", type: "income",
        date: service.date, amount: getServiceIncomeAmount(service),
        description: isSunday ? "Sunday Service Offering" : "Midweek Service Offering",
        approvedBy: "Service Record", raw: service,
      };
    }), [serviceRecords]);

  const manualIncomeTransactions = useMemo(() =>
    incomes.filter((i) => parseDate(i.date)).map((income) => ({
      id: `income-${income.id}`, source: "income", type: "income",
      date: income.date, amount: Number(income.amount) || 0,
      description: income.description || "Income", approvedBy: income.approvedBy || "-", raw: income,
    })), [incomes]);

  const expenseTransactions = useMemo(() =>
    expenses.filter((e) => parseDate(e.date)).map((expense) => ({
      id: `expense-${expense.id}`, source: "expense", type: "expense",
      date: expense.date, amount: Number(expense.amount) || 0,
      description: expense.description || "Expense", approvedBy: expense.approvedBy || "-", raw: expense,
    })), [expenses]);

  const allTransactions = useMemo(() =>
    [...serviceIncomeTransactions, ...manualIncomeTransactions, ...expenseTransactions]
      .sort((a, b) => (parseDate(a.date)?.getTime() || 0) - (parseDate(b.date)?.getTime() || 0)),
    [serviceIncomeTransactions, manualIncomeTransactions, expenseTransactions]);

  const monthTransactions = useMemo(() =>
    allTransactions.filter((t) => { const d = parseDate(t.date); return d && d >= currentMonthStart && d <= currentMonthEnd; }),
    [allTransactions, currentMonthStart, currentMonthEnd]);

  const servicesInMonth = useMemo(() =>
    serviceRecords.filter((s) => { const d = parseDate(s.date); return d && d >= currentMonthStart && d <= currentMonthEnd; }),
    [serviceRecords, currentMonthStart, currentMonthEnd]);

  const sortDesc = (a, b) => (parseDate(b.date)?.getTime() || 0) - (parseDate(a.date)?.getTime() || 0);

  const allIncome   = useMemo(() => monthTransactions.filter((t) => t.type === "income").sort(sortDesc),   [monthTransactions]);
  const allExpenses = useMemo(() => monthTransactions.filter((t) => t.type === "expense").sort(sortDesc), [monthTransactions]);

  const totalIncome  = useMemo(() => allIncome.reduce((s, i) => s + i.amount, 0),   [allIncome]);
  const totalExpense = useMemo(() => allExpenses.reduce((s, e) => s + e.amount, 0), [allExpenses]);

  const balanceAtStart = useMemo(() =>
    allTransactions.reduce((sum, t) => {
      const d = parseDate(t.date);
      if (!d || d >= currentMonthStart) return sum;
      return sum + (t.type === "income" ? t.amount : -t.amount);
    }, 0), [allTransactions, currentMonthStart]);

  const netBalance  = totalIncome - totalExpense;
  const balanceAtEnd = balanceAtStart + netBalance;
  const balanceRatio = totalIncome > 0 ? (netBalance / totalIncome) * 100 : 0;

  const monthLabel      = `${MONTHS[selectedMonth]} ${selectedYear}`;
  const monthStartLabel = `${MONTHS[selectedMonth]} 1, ${selectedYear}`;

  const handlePreviousMonth = () => {
    if (selectedMonth === 0) { setSelectedMonth(11); setSelectedYear((y) => y - 1); }
    else setSelectedMonth((m) => m - 1);
  };

  const handleNextMonth = () => {
    if (selectedMonth === 11) { setSelectedMonth(0); setSelectedYear((y) => y + 1); }
    else setSelectedMonth((m) => m + 1);
  };

  const handlePrint = () => {
    const original = document.title;
    document.title = `St Monica Anglican Church Baatsona - Monthly Financial Report - ${monthLabel}`;
    window.print();
    setTimeout(() => { document.title = original; }, 1000);
  };

  if (loading) {
    return <div className="text-center py-12 text-muted-foreground text-sm">Loading report...</div>;
  }

  const statCards = [
    {
      label: "Start Balance",
      value: formatCurrency(balanceAtStart),
      icon: <Landmark size={16} />,
      cls: balanceAtStart >= 0 ? "text-emerald-600" : "text-red-600",
      note: `Balance carried forward as at ${monthStartLabel}`,
    },
    {
      label: "Total Income",
      value: formatSignedCurrency(totalIncome),
      icon: <TrendingUp size={16} />,
      cls: "text-emerald-600",
      note: `Sum of all income entries recorded in ${monthLabel}`,
    },
    {
      label: "Total Expenses",
      value: formatSignedCurrency(-totalExpense),
      icon: <TrendingDown size={16} />,
      cls: "text-red-600",
      note: `Sum of all approved expense entries recorded in ${monthLabel}`,
    },
    {
      label: "Net Change",
      value: formatSignedCurrency(netBalance),
      icon: <Scale size={16} />,
      cls: netBalance >= 0 ? "text-emerald-600" : "text-red-600",
      note: "Total Income minus Total Expenses for the month",
    },
    {
      label: "End Balance",
      value: formatCurrency(balanceAtEnd),
      icon: <Wallet size={16} />,
      cls: balanceAtEnd >= 0 ? "text-[#1C5181]" : "text-red-600",
      note: "Start Balance plus Net Change — closing balance for the month",
    },
    {
      label: "Balance Ratio",
      value: `${Number(balanceRatio).toFixed(1)}%`,
      icon: <Landmark size={16} />,
      cls: "text-[#1C5181]",
      border: "border-2 border-[#1C5181]/20",
      note: "Net Change as a percentage of Total Income",
    },
  ];

  return (
    <>
      <style>{`
        @page { size: auto; margin: 12mm; }

        @media print {
          html, body {
            height: auto !important;
            overflow: visible !important;
            background: white !important;
            margin: 0 !important;
            padding: 0 !important;
          }

          /* 1. Collapse everything */
          body > * { display: none !important; }

          /* 2. Restore only the ancestor chain that wraps the report */
          body > *:has(.monthly-report-print),
          body > * > *:has(.monthly-report-print),
          body > * > * > *:has(.monthly-report-print),
          body > * > * > * > *:has(.monthly-report-print) {
            display: block !important;
            width: 100% !important;
            height: auto !important;
            overflow: visible !important;
            margin: 0 !important;
            padding: 0 !important;
            background: white !important;
            position: static !important;
          }

          /* 3. Hide sidebar / navbar / utility elements restored by step 2 */
          .no-print, nav, aside, header,
          [class*="sidebar"], [class*="Sidebar"],
          [class*="nav-"], [class*="Nav"] {
            display: none !important;
          }

          .monthly-report-print {
            display: block !important;
            width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
            background: white !important;
          }

          /* Stat cards + Summary stay unbroken */
          .monthly-report-print .report-keep-together {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }

          /* Income / Expense stay side-by-side on print, matching the screen */
          .monthly-report-print .report-breakdown-grid {
            display: grid !important;
            grid-template-columns: 1fr 1fr !important;
            gap: 16px !important;
          }

          /* Tables themselves can flow across pages */
          .monthly-report-print .report-table-card {
            break-inside: auto !important;
            page-break-inside: auto !important;
            overflow: visible !important;
            max-height: none !important;
            height: auto !important;
          }

          /* Each row stays together */
          .monthly-report-print .report-row {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}</style>

      <div className="monthly-report-print space-y-8 p-1">

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-foreground">Monthly Financial Report</h2>
            <p className="text-muted-foreground mt-2 text-sm sm:text-base">
              Detailed breakdown of church finances by month
            </p>
          </div>
          <button
            onClick={handlePrint}
            className="no-print inline-flex items-center gap-2 px-4 py-2.5 bg-[#1C5181] hover:bg-[#17456d] text-white rounded-lg font-semibold text-sm transition-colors shadow-sm self-start"
          >
            <Printer size={15} />
            Print Report
          </button>
        </div>

        {/* Month navigator — hidden on print */}
        <div className="no-print flex gap-3 items-center justify-center rounded-xl px-4 py-3">
          <button
            onClick={handlePreviousMonth}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border text-foreground hover:bg-muted transition-colors font-medium text-sm"
          >
            <ChevronLeft size={14} /> Previous
          </button>
          <h3 className="text-xl sm:text-2xl font-bold text-foreground min-w-[180px] text-center">
            {monthLabel}
          </h3>
          <button
            onClick={handleNextMonth}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border text-foreground hover:bg-muted transition-colors font-medium text-sm"
          >
            Next <ChevronRight size={14} />
          </button>
        </div>

        {/* Month title — visible on print only */}
        <h3 className="hidden print:block text-xl font-bold text-foreground text-center pb-1">
          {monthLabel}
        </h3>

        {/* Stat cards */}
        <div className="report-keep-together grid grid-cols-2 xl:grid-cols-6 gap-3 sm:gap-4 print:grid-cols-6">
          {statCards.map(({ label, value, icon, cls, border = "border border-border", note }) => (
            <div key={label} className={`bg-card rounded-xl p-4 sm:p-5 ${border} shadow-sm`}>
              <div className="flex items-center gap-2 text-muted-foreground mb-2">
                {icon}
                <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wide">{label}</p>
              </div>
              <p className={`text-xl sm:text-2xl font-bold ${cls}`}>{value}</p>
              <p className="text-[10px] text-muted-foreground mt-2 leading-snug">{note}</p>
            </div>
          ))}
        </div>

        {/* Income & Expense tables — side by side on screen AND print */}
        <div className="report-breakdown-grid grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Income */}
          <div className="report-table-card rounded-xl border border-border overflow-hidden bg-card shadow-sm flex flex-col">
            <div className="bg-[#1C5181] text-white px-6 py-4">
              <h3 className="text-lg font-bold">Income Breakdown ({allIncome.length})</h3>
            </div>
            <div className="flex flex-1 flex-col">
              <div className="divide-y divide-border flex-1">
                {allIncome.length === 0 ? (
                  <div className="px-6 py-8 text-center text-muted-foreground text-sm">No income recorded</div>
                ) : (
                  allIncome.map((income) => (
                    <div key={income.id} className="report-row px-6 py-4 hover:bg-muted/30 transition-colors">
                      <div className="flex justify-between items-start gap-4">
                        <div>
                          <p className="font-semibold text-foreground text-sm">{income.description}</p>
                          <p className="text-xs text-muted-foreground mt-1">{formatDate(income.date)}</p>
                        </div>
                        <p className="font-bold text-emerald-600 text-sm whitespace-nowrap">
                          {formatSignedCurrency(income.amount)}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="px-6 py-4 bg-emerald-50 border-t-2 border-emerald-200 mt-auto">
                <div className="flex justify-between items-center">
                  <p className="font-bold text-emerald-700">Total Income</p>
                  <p className="text-lg font-bold text-emerald-700">{formatCurrency(totalIncome)}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Expenses */}
          <div className="report-table-card rounded-xl border border-border overflow-hidden bg-card shadow-sm flex flex-col">
            <div className="bg-red-600 text-white px-6 py-4">
              <h3 className="text-lg font-bold">Expense Breakdown ({allExpenses.length})</h3>
            </div>
            <div className="flex flex-1 flex-col">
              <div className="divide-y divide-border flex-1">
                {allExpenses.length === 0 ? (
                  <div className="px-6 py-8 text-center text-muted-foreground text-sm">No expenses recorded</div>
                ) : (
                  allExpenses.map((expense) => (
                    <div key={expense.id} className="report-row px-6 py-4 hover:bg-muted/30 transition-colors">
                      <div className="flex justify-between items-start gap-4">
                        <div>
                          <p className="font-semibold text-foreground text-sm">{expense.description}</p>
                          <p className="text-xs text-muted-foreground mt-1">Approved by {expense.approvedBy}</p>
                          <p className="text-xs text-muted-foreground">{formatDate(expense.date)}</p>
                        </div>
                        <p className="font-bold text-red-600 text-sm whitespace-nowrap">
                          {formatSignedCurrency(-expense.amount)}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="px-6 py-4 bg-red-50 border-t-2 border-red-200 mt-auto">
                <div className="flex justify-between items-center">
                  <p className="font-bold text-red-700">Total Expenses</p>
                  <p className="text-lg font-bold text-red-700">{formatCurrency(totalExpense)}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Summary */}
        <div className="report-keep-together rounded-xl border border-border overflow-hidden bg-card shadow-sm">
          <div className="bg-primary text-primary-foreground px-6 py-4">
            <h3 className="text-lg font-bold">Summary</h3>
          </div>
          <div className="px-6 py-6 space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Services Held</p>
                <p className="text-2xl font-bold text-foreground mt-1">{servicesInMonth.length}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Transactions</p>
                <p className="text-2xl font-bold text-foreground mt-1">{monthTransactions.length}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Expense Count</p>
                <p className="text-2xl font-bold text-red-600 mt-1">{allExpenses.length}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Income Count</p>
                <p className="text-2xl font-bold text-emerald-600 mt-1">{allIncome.length}</p>
              </div>
            </div>
            <div className="border-t border-border pt-4 mt-4">
              <p className="text-sm text-muted-foreground">Month-end Balance</p>
              <p className={`text-3xl font-bold mt-2 ${netBalance >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                {formatSignedCurrency(netBalance)}
              </p>
            </div>
          </div>
        </div>

      </div>
    </>
  );
};

export default MonthlyReportsTab;