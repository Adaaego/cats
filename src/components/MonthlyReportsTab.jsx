import { useEffect, useMemo, useState } from "react";
import {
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
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const YEAR_OPTIONS = Array.from({ length: 41 }, (_, i) => String(2000 + i));

const getWeeksForMonth = (year, monthIndex) => {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const weeks = [];

  for (let startDay = 1, weekNumber = 1; startDay <= daysInMonth; startDay += 7, weekNumber += 1) {
    const endDay = Math.min(startDay + 6, daysInMonth);
    const start = new Date(year, monthIndex, startDay);
    const end = new Date(year, monthIndex, endDay);

    weeks.push({
      value: weekNumber - 1,
      weekNumber,
      start,
      end,
      shortLabel: `Week ${weekNumber} (${startDay}–${endDay})`,
      fullLabel: `Week ${weekNumber} of ${MONTHS[monthIndex]} ${year} (${startDay}–${endDay})`,
    });
  }

  return weeks;
};

const MonthlyReportsTab = () => {
  const now = new Date();

  const [reportView, setReportView] = useState("monthly");
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedWeekIndex, setSelectedWeekIndex] = useState(Math.floor((now.getDate() - 1) / 7));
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
        setIncomes(snapshot.docs.map((doc) => ({ id: doc.id, type: "income", ...doc.data() })));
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
        setExpenses(snapshot.docs.map((doc) => ({ id: doc.id, type: "expense", ...doc.data() })));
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
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  const formatDateObject = (date) => {
    if (!date || Number.isNaN(date.getTime())) return "-";
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  const formatCurrency = (value) => {
    const absoluteAmount = Math.abs(Number(value) || 0);
    return `GH₵${absoluteAmount.toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })}`;
  };

  const formatSignedCurrency = (value) => {
    const amount = Number(value) || 0;
    if (amount > 0) return `+${formatCurrency(amount)}`;
    if (amount < 0) return `-${formatCurrency(amount)}`;
    return formatCurrency(amount);
  };

  const getServiceIncomeAmount = (service) =>
    Number(service.offering || 0) +
    Number(service.childrenOffering || 0) +
    Number(service.contributions || 0) +
    Number(service.tithe || 0);

  const currentMonthStart = useMemo(
    () => new Date(selectedYear, selectedMonth, 1),
    [selectedMonth, selectedYear]
  );

  const currentMonthEnd = useMemo(
    () => new Date(selectedYear, selectedMonth + 1, 0),
    [selectedMonth, selectedYear]
  );

  const weekOptions = useMemo(
    () => getWeeksForMonth(selectedYear, selectedMonth),
    [selectedMonth, selectedYear]
  );

  useEffect(() => {
    if (selectedWeekIndex > weekOptions.length - 1) {
      setSelectedWeekIndex(Math.max(0, weekOptions.length - 1));
    }
  }, [selectedWeekIndex, weekOptions]);

  const selectedWeek = weekOptions[selectedWeekIndex] || weekOptions[0] || null;

  const periodStart = useMemo(() => {
    if (reportView === "weekly" && selectedWeek) {
      return selectedWeek.start;
    }
    return currentMonthStart;
  }, [reportView, selectedWeek, currentMonthStart]);

  const periodEnd = useMemo(() => {
    if (reportView === "weekly" && selectedWeek) {
      return selectedWeek.end;
    }
    return currentMonthEnd;
  }, [reportView, selectedWeek, currentMonthEnd]);

  const periodLabel = useMemo(() => {
    if (reportView === "weekly" && selectedWeek) {
      return selectedWeek.fullLabel;
    }
    return `${MONTHS[selectedMonth]} ${selectedYear}`;
  }, [reportView, selectedMonth, selectedYear, selectedWeek]);

  const periodStartLabel = formatDateObject(periodStart);
  const periodEndLabel = formatDateObject(periodEnd);

  const isInPeriod = (date) => {
    if (!date || !periodStart || !periodEnd) return false;
    return date >= periodStart && date <= periodEnd;
  };

  const serviceIncomeTransactions = useMemo(
    () =>
      serviceRecords
        .filter((s) => parseDate(s.date))
        .map((service) => {
          const isSunday = service.type === "sunday-service" || service.serviceType === "sunday";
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
        }),
    [serviceRecords]
  );

  const manualIncomeTransactions = useMemo(
    () =>
      incomes
        .filter((i) => parseDate(i.date))
        .map((income) => ({
          id: `income-${income.id}`,
          source: "income",
          type: "income",
          date: income.date,
          amount: Number(income.amount) || 0,
          description: income.incomeType || income.description || "Income",
          approvedBy: income.approvedBy || "-",
          raw: income,
        })),
    [incomes]
  );

  const expenseTransactions = useMemo(
    () =>
      expenses
        .filter((e) => parseDate(e.date))
        .map((expense) => ({
          id: `expense-${expense.id}`,
          source: "expense",
          type: "expense",
          date: expense.date,
          amount: Number(expense.amount) || 0,
          description: expense.expenseType || expense.description || "Expense",
          approvedBy: expense.approvedBy || "-",
          raw: expense,
        })),
    [expenses]
  );

  const allTransactions = useMemo(
    () =>
      [...serviceIncomeTransactions, ...manualIncomeTransactions, ...expenseTransactions].sort(
        (a, b) => (parseDate(a.date)?.getTime() || 0) - (parseDate(b.date)?.getTime() || 0)
      ),
    [serviceIncomeTransactions, manualIncomeTransactions, expenseTransactions]
  );

  const periodTransactions = useMemo(
    () =>
      allTransactions.filter((t) => {
        const d = parseDate(t.date);
        return d && isInPeriod(d);
      }),
    [allTransactions, periodStart, periodEnd]
  );

  const servicesInPeriod = useMemo(
    () =>
      serviceRecords.filter((s) => {
        const d = parseDate(s.date);
        return d && isInPeriod(d);
      }),
    [serviceRecords, periodStart, periodEnd]
  );

  const sortDesc = (a, b) => (parseDate(b.date)?.getTime() || 0) - (parseDate(a.date)?.getTime() || 0);

  const allIncome = useMemo(
    () => periodTransactions.filter((t) => t.type === "income").sort(sortDesc),
    [periodTransactions]
  );

  const allExpenses = useMemo(
    () => periodTransactions.filter((t) => t.type === "expense").sort(sortDesc),
    [periodTransactions]
  );

  const totalIncome = useMemo(
    () => allIncome.reduce((s, i) => s + i.amount, 0),
    [allIncome]
  );

  const totalExpense = useMemo(
    () => allExpenses.reduce((s, e) => s + e.amount, 0),
    [allExpenses]
  );

  const balanceAtStart = useMemo(
    () =>
      allTransactions.reduce((sum, t) => {
        const d = parseDate(t.date);
        if (!d || d >= periodStart) return sum;
        return sum + (t.type === "income" ? t.amount : -t.amount);
      }, 0),
    [allTransactions, periodStart]
  );

  const netBalance = totalIncome - totalExpense;
  const balanceAtEnd = balanceAtStart + netBalance;
  const balanceRatio = totalIncome > 0 ? (netBalance / totalIncome) * 100 : 0;

  const handlePrint = () => {
    const original = document.title;
    document.title = `St Monica Anglican Church Baatsona - ${reportView === "monthly" ? "Monthly" : "Weekly"} Financial Report - ${periodLabel}`;
    window.print();
    setTimeout(() => {
      document.title = original;
    }, 1000);
  };

  if (loading) {
    return <div className="text-center py-12 text-muted-foreground text-sm">Loading report...</div>;
  }

  const statCards = [
    {
      label: "Start Balance",
      value: formatSignedCurrency(balanceAtStart),
      icon: <Landmark size={15} />,
      cls: balanceAtStart >= 0 ? "text-success" : "text-destructive",
      note: `Balance carried forward as at ${periodStartLabel}`,
    },
    {
      label: "Total Income",
      value: formatSignedCurrency(totalIncome),
      icon: <TrendingUp size={15} />,
      cls: "text-success",
      note: `Sum of all income entries recorded in ${periodLabel}`,
    },
    {
      label: "Total Expenses",
      value: formatSignedCurrency(-totalExpense),
      icon: <TrendingDown size={15} />,
      cls: "text-destructive",
      note: `Sum of all approved expense entries recorded in ${periodLabel}`,
    },
    {
      label: "Net Change",
      value: formatSignedCurrency(netBalance),
      icon: <Scale size={15} />,
      cls: netBalance >= 0 ? "text-success" : "text-destructive",
      note: "Total Income minus Total Expenses for the selected period",
    },
    {
      label: "End Balance",
      value: formatSignedCurrency(balanceAtEnd),
      icon: <Wallet size={15} />,
      cls: balanceAtEnd >= 0 ? "text-primary" : "text-destructive",
      note: `Closing balance as at ${periodEndLabel}`,
    },
    {
      label: "Balance Ratio",
      value: `${Number(balanceRatio).toFixed(1)}%`,
      icon: <Landmark size={15} />,
      cls: "text-primary",
      border: "border-2 border-primary/20",
      note: "Net Change as a percentage of Total Income",
    },
  ];

  return (
    <>
      <style>{`
        @page { size: auto; margin: 12mm; }

        @media print {
          .financial-report-print, .financial-report-print * {
            animation: none !important;
            transition: none !important;
            opacity: 1 !important;
            transform: none !important;
          }
          .financial-report-print .report-stat-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
          }
          .financial-report-print .report-stat-card,
          .financial-report-print .report-table-card {
            background: white !important;
            box-shadow: none !important;
            border: 1px solid #ddd !important;
          }
          .financial-report-print .balance-card * { color: #233538 !important; }
          .financial-report-print .balance-card::before,
          .financial-report-print .balance-card::after { display: none !important; }

          html, body {
            height: auto !important;
            overflow: visible !important;
            background: white !important;
            margin: 0 !important;
            padding: 0 !important;
          }

          body > * { display: none !important; }

          body > *:has(.financial-report-print),
          body > * > *:has(.financial-report-print),
          body > * > * > *:has(.financial-report-print),
          body > * > * > * > *:has(.financial-report-print) {
            display: block !important;
            width: 100% !important;
            height: auto !important;
            overflow: visible !important;
            margin: 0 !important;
            padding: 0 !important;
            background: white !important;
            position: static !important;
          }

          .no-print, nav, aside, header,
          [class*="sidebar"], [class*="Sidebar"],
          [class*="nav-"], [class*="Nav"] {
            display: none !important;
          }

          .financial-report-print {
            display: block !important;
            width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
            background: white !important;
          }

          .financial-report-print .report-keep-together {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }

          .financial-report-print .report-breakdown-grid {
            display: grid !important;
            grid-template-columns: 1fr 1fr !important;
            gap: 16px !important;
          }

          .financial-report-print .report-table-card {
            break-inside: auto !important;
            page-break-inside: auto !important;
            overflow: visible !important;
            max-height: none !important;
            height: auto !important;
          }

          .financial-report-print .report-row {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}</style>

      <div className="financial-report-print space-y-6 animate-page-enter">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <p className="eyebrow text-primary mb-2">Parish finances</p>
            <h2 className="page-heading">
              Financial Report
            </h2>
            <p className="page-description mt-2">
              Monthly and weekly breakdown of church finances
            </p>
          </div>
          <button
            onClick={handlePrint}
            className="no-print inline-flex items-center gap-2 px-4 py-2.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-semibold text-sm transition-colors shadow-card self-start"
          >
            <Printer size={14} />
            Print Report
          </button>
        </div>

        <div className="no-print surface-card p-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-muted rounded-lg p-1 border border-border">
            {["monthly", "weekly"].map((view) => (
              <button
                key={view}
                onClick={() => setReportView(view)}
                aria-pressed={reportView === view}
                className={`px-4 py-1.5 rounded-md text-sm font-semibold transition-all capitalize ${
                  reportView === view
                    ? "bg-primary text-primary-foreground shadow-card"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {view}
              </button>
            ))}
          </div>

          <div className="hidden sm:block w-px h-6 bg-border mx-1" />

          <select
            aria-label="Month"
            value={selectedMonth}
            onChange={(e) => {
              setSelectedMonth(Number(e.target.value));
              setSelectedWeekIndex(0);
            }}
            className="h-9 px-3 border border-border rounded-lg bg-card text-sm text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-ring transition-colors"
          >
            {MONTHS.map((month, index) => (
              <option key={month} value={index}>
                {month}
              </option>
            ))}
          </select>

          <select
            aria-label="Year"
            value={selectedYear}
            onChange={(e) => {
              setSelectedYear(Number(e.target.value));
              setSelectedWeekIndex(0);
            }}
            className="h-9 px-3 border border-border rounded-lg bg-card text-sm text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-ring transition-colors"
          >
            {YEAR_OPTIONS.map((year) => (
              <option key={year} value={Number(year)}>
                {year}
              </option>
            ))}
          </select>

          {reportView === "weekly" && (
            <select
              aria-label="Week"
            value={selectedWeekIndex}
              onChange={(e) => setSelectedWeekIndex(Number(e.target.value))}
              className="h-9 px-3 border border-border rounded-lg bg-card text-sm text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-ring transition-colors"
            >
              {weekOptions.map((week) => (
                <option key={week.value} value={week.value}>
                  {week.shortLabel}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="text-center">
          <h3 className="text-xl sm:text-2xl font-bold text-foreground">
            {periodLabel}
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            {periodStartLabel} – {periodEndLabel}
          </p>
        </div>

        <div className="report-keep-together report-stat-grid grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {statCards.map(({ label, value, icon, cls, note }, index) => {
            const featured = label === "End Balance";
            const iconTone = label === "Total Expenses" || cls === "text-destructive"
              ? "bg-destructive-soft text-destructive"
              : label === "Balance Ratio"
                ? "bg-warning-soft text-warning"
                : label === "Total Income" || label === "Net Change"
                  ? "bg-success-soft text-success"
                  : "bg-secondary text-primary";

            return (
              <div
                key={label}
                style={{ "--delay": `${index * 60}ms` }}
                className={`report-stat-card min-w-0 p-5 animate-card-enter ${featured ? "balance-card" : "surface-card"}`}
              >
                <div className={`flex size-10 items-center justify-center rounded-xl mb-4 ${featured ? "bg-white/15 text-white" : iconTone}`}>
                  {icon}
                </div>
                <p className={`text-sm font-medium ${featured ? "text-white/80" : "text-muted-foreground"}`}>{label}</p>
                <p className={`financial-value break-words text-2xl mt-2 ${featured ? "text-white" : cls}`}>{value}</p>
                <p className={`text-xs mt-2 leading-relaxed ${featured ? "text-white/80" : "text-muted-foreground"}`}>{note}</p>
              </div>
            );
          })}
        </div>

        <div className="report-breakdown-grid grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="report-table-card rounded-xl border border-border overflow-hidden bg-card shadow-card flex flex-col">
            <div className="bg-success-soft text-success px-5 py-3.5">
              <h3 className="text-sm font-semibold tracking-wide">Income Breakdown ({allIncome.length})</h3>
            </div>
            <div className="flex flex-1 flex-col">
              <div className="divide-y divide-border flex-1">
                {allIncome.length === 0 ? (
                  <div className="px-6 py-8 text-center text-muted-foreground text-sm">No income recorded</div>
                ) : (
                  allIncome.map((income) => (
                    <div key={income.id} className="report-row px-5 py-3.5 hover:bg-accent/40 transition-colors">
                      <div className="flex justify-between items-start gap-4">
                        <div>
                          <p className="font-semibold text-foreground text-sm">{income.description}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{formatDate(income.date)}</p>
                        </div>
                        <p className="font-bold text-success text-sm whitespace-nowrap">
                          {formatSignedCurrency(income.amount)}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="px-5 py-3.5 bg-success-soft border-t-2 border-success/20 mt-auto">
                <div className="flex justify-between items-center">
                  <p className="font-semibold text-primary text-sm">Total Income</p>
                  <p className="text-sm font-bold text-primary tabular-nums">{formatCurrency(totalIncome)}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="report-table-card rounded-xl border border-border overflow-hidden bg-card shadow-card flex flex-col">
            <div className="bg-destructive-soft text-destructive px-5 py-3.5">
              <h3 className="text-sm font-semibold tracking-wide">Expense Breakdown ({allExpenses.length})</h3>
            </div>
            <div className="flex flex-1 flex-col">
              <div className="divide-y divide-border flex-1">
                {allExpenses.length === 0 ? (
                  <div className="px-6 py-8 text-center text-muted-foreground text-sm">No expenses recorded</div>
                ) : (
                  allExpenses.map((expense) => (
                    <div key={expense.id} className="report-row px-5 py-3.5 hover:bg-destructive-soft/40 transition-colors">
                      <div className="flex justify-between items-start gap-4">
                        <div>
                          <p className="font-semibold text-foreground text-sm">{expense.description}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">Approved by {expense.approvedBy}</p>
                          <p className="text-xs text-muted-foreground">{formatDate(expense.date)}</p>
                        </div>
                        <p className="font-bold text-destructive text-sm whitespace-nowrap">
                          {formatSignedCurrency(-expense.amount)}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="px-5 py-3.5 bg-destructive-soft border-t-2 border-destructive/20 mt-auto">
                <div className="flex justify-between items-center">
                  <p className="font-semibold text-destructive text-sm">Total Expenses</p>
                  <p className="text-sm font-bold text-destructive tabular-nums">{formatCurrency(totalExpense)}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="report-keep-together rounded-xl border border-border overflow-hidden bg-card shadow-card">
          <div className="bg-secondary text-secondary-foreground px-5 py-3.5">
            <h3 className="text-sm font-semibold tracking-wide">Summary</h3>
          </div>
          <div className="px-6 py-5 space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Services Held</p>
                <p className="text-2xl font-bold text-foreground mt-1">{servicesInPeriod.length}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Transactions</p>
                <p className="text-2xl font-bold text-foreground mt-1">{periodTransactions.length}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Expense Count</p>
                <p className="text-2xl font-bold text-destructive mt-1">{allExpenses.length}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Income Count</p>
                <p className="text-2xl font-bold text-success mt-1">{allIncome.length}</p>
              </div>
            </div>
            <div className="border-t border-border pt-4">
              <p className="text-xs text-muted-foreground uppercase tracking-wide">
                {reportView === "monthly" ? "Monthly Net Change" : "Weekly Net Change"}
              </p>
              <p className={`text-3xl font-bold mt-2 ${netBalance >= 0 ? "text-success" : "text-destructive"}`}>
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