'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
} from 'firebase/firestore';
import { Trash2, Printer, TrendingUp, TrendingDown, Scale } from 'lucide-react';
import { db } from '../firebase/firebase';

const formatCurrency = (value) => {
  return new Intl.NumberFormat('en-GH', {
    style: 'currency',
    currency: 'GHS',
    minimumFractionDigits: 2,
  }).format(Number(value) || 0);
};

const normalizeText = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const parseDateValue = (value) => {
  if (!value) return null;
  if (typeof value?.toDate === 'function') return value.toDate();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const unwrapRecord = (raw) => {
  const nested =
    raw?.data && typeof raw.data === 'object' && !Array.isArray(raw.data)
      ? raw.data
      : {};
  return { ...raw, ...nested };
};

const getRecordDate = (record) =>
  parseDateValue(record.date) ||
  parseDateValue(record.timestamp) ||
  parseDateValue(record.createdAt) ||
  parseDateValue(record.serviceDate);

const isInSelectedMonth = (record, monthIndex, year) => {
  const date = getRecordDate(record);
  if (!date) return false;
  return date.getMonth() === monthIndex && date.getFullYear() === year;
};

const getFirstNumericValue = (record, keys) => {
  for (const key of keys) {
    const value = Number(record?.[key]);
    if (Number.isFinite(value)) return value;
  }
  return 0;
};

const matchesBudgetType = (record, budgetType) => {
  const budgetKey = normalizeText(budgetType);
  const candidateValues = [
    record.itemType, record.category, record.categoryType, record.type,
    record.name, record.title, record.source, record.label,
    record.description, record.serviceType, record.recordType,
  ].map(normalizeText).filter(Boolean);
  return candidateValues.some(
    (c) => c === budgetKey || c.includes(budgetKey) || budgetKey.includes(c)
  );
};

const getDriverTypeLabel = (item) => {
  if (item.valueMethod === 'percentage' && item.percentageValue > 0)
    return `${item.percentageValue}% increase from prior year`;
  if (item.valueMethod === 'fixed-amount' && item.fixedAmountValue > 0)
    return `+${formatCurrency(item.fixedAmountValue)} fixed from prior year`;
  return item.driverType || 'Manual input';
};

const getIncomeActualForItem = (item, monthlySources) => {
  const typeKey = normalizeText(item.type);
  if (typeKey === 'sunday offering')
    return monthlySources.serviceRecords.reduce((s, r) => s + getFirstNumericValue(r, ['offering']), 0);
  if (typeKey === 'children offering')
    return monthlySources.serviceRecords.reduce((s, r) => s + getFirstNumericValue(r, ['childrenOffering']), 0);
  if (typeKey === 'tithes')
    return monthlySources.serviceRecords.reduce((s, r) => s + getFirstNumericValue(r, ['tithe']), 0);
  if (typeKey === 'special contributions')
    return monthlySources.serviceRecords.reduce((s, r) => s + getFirstNumericValue(r, ['contributions']), 0);
  return monthlySources.incomeRecords.reduce((sum, record) => {
    if (!matchesBudgetType(record, item.type)) return sum;
    return sum + getFirstNumericValue(record, ['amount', 'value', 'total', 'incomeAmount', 'earnedAmount', 'netAmount']);
  }, 0);
};

const getExpenseActualForItem = (item, monthlySources) =>
  monthlySources.expenseRecords.reduce((sum, record) => {
    if (!matchesBudgetType(record, item.type)) return sum;
    return sum + getFirstNumericValue(record, ['amount', 'value', 'total', 'expenseAmount', 'netAmount']);
  }, 0);

/* ─── Main Component ─── */

const BudgetManagementTab = () => {
  const now = new Date();

  const [viewType, setViewType] = useState('yearly');
  const [budgetList, setBudgetList] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedMonthYear, setSelectedMonthYear] = useState(now.getFullYear());

  const [monthlySources, setMonthlySources] = useState({
    incomeRecords: [], expenseRecords: [], serviceRecords: [],
  });

  useEffect(() => { loadBudgetData(); }, [viewType, selectedYear, selectedMonth, selectedMonthYear]);

  const normalizeBudgetItem = (docSnap) => {
    const item = docSnap.data();
    return {
      id: docSnap.id,
      categoryType: item.categoryType || 'expense',
      type: item.customItemLabel || item.itemType || item.type || 'Untitled',
      previousYearActual: Number(item.previousYearActual) || 0,
      proposedAmount: Number(item.budgetAmount) || Number(item.proposedAmount) || 0,
      driverType: item.driverType || 'Manual input',
      valueMethod: item.valueMethod || 'manual',
      percentageValue: Number(item.percentageValue) || 0,
      fixedAmountValue: Number(item.fixedAmountValue) || 0,
      budgetFor: item.budgetFor || 'year',
      year: item.year || '',
      month: item.month || '',
      timestamp: item.timestamp || '',
    };
  };

  const loadBudgetData = async () => {
    setLoading(true);
    try {
      const targetYear = viewType === 'yearly' ? String(selectedYear) : String(selectedMonthYear);
      const [budgetSnapshot, incomeSnapshot, expenseSnapshot, serviceSnapshot] = await Promise.all([
        getDocs(query(collection(db, 'budget-items'), where('year', '==', targetYear))),
        getDocs(collection(db, 'incomes')),
        getDocs(collection(db, 'expenses')),
        getDocs(collection(db, 'service-records')),
      ]);

      const annualBudgetItems = budgetSnapshot.docs
        .map(normalizeBudgetItem)
        .filter((item) => item.budgetFor === 'year')
        .sort((a, b) => {
          const aT = a.timestamp ? new Date(a.timestamp).getTime() : 0;
          const bT = b.timestamp ? new Date(b.timestamp).getTime() : 0;
          return bT - aT;
        });

      const selectedMonthRecords = {
        incomeRecords: incomeSnapshot.docs.map((d) => unwrapRecord(d.data()))
          .filter((r) => isInSelectedMonth(r, selectedMonth, selectedMonthYear)),
        expenseRecords: expenseSnapshot.docs.map((d) => unwrapRecord(d.data()))
          .filter((r) => isInSelectedMonth(r, selectedMonth, selectedMonthYear)),
        serviceRecords: serviceSnapshot.docs.map((d) => unwrapRecord(d.data()))
          .filter((r) => isInSelectedMonth(r, selectedMonth, selectedMonthYear)),
      };

      setBudgetList(annualBudgetItems);
      setMonthlySources(selectedMonthRecords);
    } catch (error) {
      console.error('Error loading budget data:', error);
      setBudgetList([]);
      setMonthlySources({ incomeRecords: [], expenseRecords: [], serviceRecords: [] });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteItem = async (id) => {
    if (!window.confirm('Are you sure you want to delete this budget item?')) return;
    try {
      await deleteDoc(doc(db, 'budget-items', id));
      await loadBudgetData();
    } catch (error) {
      console.error('Error deleting budget item:', error);
    }
  };

  const handlePrint = () => {
    const original = document.title;
    const label = viewType === 'yearly'
      ? `${selectedYear} Annual Budget`
      : `${new Date(selectedMonthYear, selectedMonth).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} Budget`;
    document.title = `St Monica Anglican Church — Budget Management — ${label}`;
    window.print();
    setTimeout(() => { document.title = original; }, 1000);
  };

  /* ── Derived data ── */
  const incomeItems  = useMemo(() => budgetList.filter((i) => i.categoryType === 'income'),  [budgetList]);
  const expenseItems = useMemo(() => budgetList.filter((i) => i.categoryType === 'expense'), [budgetList]);
  const totalIncome   = useMemo(() => incomeItems.reduce((s, i) => s + (i.proposedAmount || 0), 0),  [incomeItems]);
  const totalExpense  = useMemo(() => expenseItems.reduce((s, i) => s + (i.proposedAmount || 0), 0), [expenseItems]);
  const projectedSurplus = totalIncome - totalExpense;

  const monthlyIncomeRows = useMemo(() => incomeItems.map((item) => {
    const projection = item.proposedAmount / 12;
    const actual = getIncomeActualForItem(item, monthlySources);
    return { ...item, projection, actual, variance: actual - projection };
  }), [incomeItems, monthlySources]);

  const monthlyExpenseRows = useMemo(() => expenseItems.map((item) => {
    const projection = item.proposedAmount / 12;
    const actual = getExpenseActualForItem(item, monthlySources);
    return { ...item, projection, actual, variance: projection - actual };
  }), [expenseItems, monthlySources]);

  const monthlyProjectionTotal = useMemo(() => monthlyIncomeRows.reduce((s, i) => s + i.projection, 0), [monthlyIncomeRows]);
  const monthlyEarningsTotal   = useMemo(() => monthlyIncomeRows.reduce((s, i) => s + i.actual, 0),     [monthlyIncomeRows]);
  const monthlyVarianceTotal   = monthlyEarningsTotal - monthlyProjectionTotal;

  const actualYear   = selectedYear - 1;
  const proposedYear = selectedYear;

  const monthLabel = new Date(selectedMonthYear, selectedMonth).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const [openMenuId, setOpenMenuId] = useState(null);

  // Close menu on outside click
  useEffect(() => {
    const handler = () => setOpenMenuId(null);
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  /* ─── Render helpers ─── */

  const YearlyTable = ({ items, title, accent }) => {
    const isIncome = accent === 'income';
    const headerBg   = isIncome ? 'bg-[#1C5181]' : 'bg-[#7f1d1d]';
    const amountCls  = isIncome ? 'text-[#166534]' : 'text-[#991b1b]';
    const footerBg   = isIncome ? 'bg-slate-50 border-slate-200' : 'bg-rose-50 border-rose-200';
    const footerText = isIncome ? 'text-[#1C5181]' : 'text-[#7f1d1d]';
    const total = items.reduce((s, i) => s + (i.proposedAmount || 0), 0);

    const thCls = 'px-4 py-2.5 font-semibold border-r border-border last:border-r-0';
    const tdCls = 'px-4 py-3 border-r border-border/50 last:border-r-0';

    return (
      <div className="rounded-xl border border-border overflow-hidden bg-card shadow-sm budget-table-card">
        <div className={`${headerBg} text-white px-5 py-3.5 flex items-center gap-2`}>
          <h3 className="text-sm font-semibold tracking-wide">{title}</h3>
          <span className="ml-auto text-xs font-normal opacity-70">{items.length} {items.length === 1 ? 'item' : 'items'}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ tableLayout: 'fixed' }}>
            <colgroup>
              <col style={{ width: '22%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '34%' }} />
              <col style={{ width: '12%' }} />
            </colgroup>
            <thead>
              <tr className="bg-slate-50 text-slate-500 text-[11px] uppercase tracking-wider border-b border-border">
                <th className={`${thCls} text-left`}>Category</th>
                <th className={`${thCls} text-center`}>{actualYear} Actual</th>
                <th className={`${thCls} text-center`}>{proposedYear} Proposed</th>
                <th className={`${thCls} text-left`}>Driver / Basis</th>
                <th className={`${thCls} text-center no-print`}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {items.map((item, idx) => (
                <tr key={item.id} className={`budget-row transition-colors hover:bg-slate-50/80 ${idx % 2 === 1 ? 'bg-slate-50/30' : ''}`}>
                  <td className={`${tdCls} font-medium text-foreground`}>{item.type}</td>
                  <td className={`${tdCls} text-center text-slate-500 tabular-nums`}>{formatCurrency(item.previousYearActual)}</td>
                  <td className={`${tdCls} text-center font-semibold tabular-nums ${amountCls}`}>{formatCurrency(item.proposedAmount)}</td>
                  <td className={`${tdCls} text-slate-400 text-xs leading-relaxed`}>{getDriverTypeLabel(item)}</td>
                  <td className={`${tdCls} no-print`}>
                    <div className="flex items-center justify-center gap-1">
                      {/* Three-dot menu */}
                      <div className="relative">
                        <button
                          onClick={(e) => { e.stopPropagation(); setOpenMenuId(openMenuId === item.id + '-menu' ? null : item.id + '-menu'); }}
                          className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors"
                          title="More options"
                        >
                          <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                            <circle cx="4" cy="10" r="1.5"/><circle cx="10" cy="10" r="1.5"/><circle cx="16" cy="10" r="1.5"/>
                          </svg>
                        </button>
                        {openMenuId === item.id + '-menu' && (
                          <div className="absolute right-0 top-7 z-50 bg-white border border-border rounded-lg shadow-lg py-1 min-w-[150px]">
                            <button
                              onClick={() => { setOpenMenuId(null); alert('Add sub-category for: ' + item.type); }}
                              className="w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 transition-colors"
                            >
                              + Add Sub-category
                            </button>
                          </div>
                        )}
                      </div>
                      {/* Delete */}
                      <button
                        onClick={() => handleDeleteItem(item.id)}
                        className="p-1 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={`px-4 py-3 border-t-2 ${footerBg}`}>
          <div className="flex justify-between items-center">
            <p className={`font-semibold text-sm ${footerText}`}>Total {isIncome ? 'Income' : 'Expenses'}</p>
            <p className={`text-sm font-bold tabular-nums ${footerText}`}>{formatCurrency(total)}</p>
          </div>
        </div>
      </div>
    );
  };

  const MonthlyTable = ({ rows, title, actualLabel, accent }) => {
    const isIncome = accent === 'income';
    const headerBg   = isIncome ? 'bg-[#1C5181]' : 'bg-[#7f1d1d]';
    const footerBg   = isIncome ? 'bg-slate-50 border-slate-200' : 'bg-rose-50 border-rose-200';
    const footerText = isIncome ? 'text-[#1C5181]' : 'text-[#7f1d1d]';
    const projTotal   = rows.reduce((s, r) => s + r.projection, 0);
    const actualTotal = rows.reduce((s, r) => s + r.actual, 0);
    const varTotal    = isIncome ? actualTotal - projTotal : projTotal - actualTotal;

    const thCls = 'px-4 py-2.5 font-semibold border-r border-border last:border-r-0';
    const tdCls = 'px-4 py-3 border-r border-border/50 last:border-r-0';

    return (
      <div className="rounded-xl border border-border overflow-hidden bg-card shadow-sm budget-table-card">
        <div className={`${headerBg} text-white px-5 py-3.5 flex items-center gap-2`}>
          <h3 className="text-sm font-semibold tracking-wide">{title}</h3>
          <span className="ml-auto text-xs font-normal opacity-70">{rows.length} {rows.length === 1 ? 'item' : 'items'}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ tableLayout: 'fixed' }}>
            <colgroup>
              <col style={{ width: '22%' }} />
              <col style={{ width: '18%' }} />
              <col style={{ width: '18%' }} />
              <col style={{ width: '30%' }} />
              <col style={{ width: '12%' }} />
            </colgroup>
            <thead>
              <tr className="bg-slate-50 text-slate-500 text-[11px] uppercase tracking-wider border-b border-border">
                <th className={`${thCls} text-left`}>Category</th>
                <th className={`${thCls} text-center`}>Projection</th>
                <th className={`${thCls} text-center`}>{actualLabel}</th>
                <th className={`${thCls} text-center`}>Variance</th>
                <th className={`${thCls} text-center no-print`}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {rows.map((item, idx) => {
                const surplus = item.variance >= 0;
                return (
                  <tr key={item.id} className={`budget-row transition-colors hover:bg-slate-50/80 ${idx % 2 === 1 ? 'bg-slate-50/30' : ''}`}>
                    <td className={`${tdCls} font-medium text-foreground`}>{item.type}</td>
                    <td className={`${tdCls} text-center text-slate-500 tabular-nums`}>{formatCurrency(item.projection)}</td>
                    <td className={`${tdCls} text-center text-slate-500 tabular-nums`}>{formatCurrency(item.actual)}</td>
                    <td className={`${tdCls} text-center`}>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold tabular-nums ${
                        surplus ? 'bg-green-50 text-[#166534]' : 'bg-red-50 text-[#991b1b]'
                      }`}>
                        {surplus ? '▲' : '▼'} {formatCurrency(Math.abs(item.variance))}
                      </span>
                    </td>
                    <td className={`${tdCls} no-print`}>
                      <div className="flex items-center justify-center gap-1">
                        <div className="relative">
                          <button
                            onClick={(e) => { e.stopPropagation(); setOpenMenuId(openMenuId === item.id + '-menu' ? null : item.id + '-menu'); }}
                            className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors"
                            title="More options"
                          >
                            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                              <circle cx="4" cy="10" r="1.5"/><circle cx="10" cy="10" r="1.5"/><circle cx="16" cy="10" r="1.5"/>
                            </svg>
                          </button>
                          {openMenuId === item.id + '-menu' && (
                            <div className="absolute right-0 top-7 z-50 bg-white border border-border rounded-lg shadow-lg py-1 min-w-[150px]">
                              <button
                                onClick={() => { setOpenMenuId(null); alert('Add sub-category for: ' + item.type); }}
                                className="w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 transition-colors"
                              >
                                + Add Sub-category
                              </button>
                            </div>
                          )}
                        </div>
                        <button
                          onClick={() => handleDeleteItem(item.id)}
                          className="p-1 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className={`px-4 py-3 border-t-2 ${footerBg}`}>
          <div className="flex justify-between items-center flex-wrap gap-2">
            <p className={`font-semibold text-sm ${footerText}`}>Total</p>
            <div className="flex gap-5 text-sm">
              <span className={`${footerText} tabular-nums`}>Proj: {formatCurrency(projTotal)}</span>
              <span className={`${footerText} tabular-nums`}>Actual: {formatCurrency(actualTotal)}</span>
              <span className={`font-bold tabular-nums ${varTotal >= 0 ? 'text-[#166534]' : 'text-[#991b1b]'}`}>
                {varTotal >= 0 ? '▲' : '▼'} {formatCurrency(Math.abs(varTotal))}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  /* ─── Loading ─── */
  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-muted-foreground text-sm">
        Loading budget…
      </div>
    );
  }

  /* ─── Stat cards config ─── */
  const yearlyStatCards = [
    {
      label: 'Total Income Budget',
      value: formatCurrency(totalIncome),
      icon: <TrendingUp size={15} />,
      cls: 'text-[#166534]',
      note: `Projected income for ${selectedYear}`,
    },
    {
      label: 'Total Expense Budget',
      value: formatCurrency(totalExpense),
      icon: <TrendingDown size={15} />,
      cls: 'text-[#991b1b]',
      note: `Projected expenses for ${selectedYear}`,
    },
    {
      label: 'Projected Surplus',
      value: `${projectedSurplus >= 0 ? '+' : ''}${formatCurrency(Math.abs(projectedSurplus))}`,
      icon: <Scale size={15} />,
      cls: projectedSurplus >= 0 ? 'text-[#166534]' : 'text-[#991b1b]',
      note: 'Income minus Expenses',
    },
  ];

  const monthlyStatCards = [
    {
      label: 'Monthly Projection',
      value: formatCurrency(monthlyProjectionTotal),
      icon: <Scale size={15} />,
      cls: 'text-[#1C5181]',
      note: `Expected income for ${monthLabel}`,
    },
    {
      label: 'Actual Earnings',
      value: formatCurrency(monthlyEarningsTotal),
      icon: <TrendingUp size={15} />,
      cls: 'text-[#166534]',
      note: `Total earnings recorded in ${monthLabel}`,
    },
    {
      label: monthlyVarianceTotal >= 0 ? 'Surplus' : 'Deficit',
      value: formatCurrency(Math.abs(monthlyVarianceTotal)),
      icon: <TrendingDown size={15} />,
      cls: monthlyVarianceTotal >= 0 ? 'text-[#166534]' : 'text-[#991b1b]',
      note: 'Earnings vs Projection',
    },
  ];

  const statCards = viewType === 'yearly' ? yearlyStatCards : monthlyStatCards;

  /* ─── JSX ─── */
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

          body > * { display: none !important; }

          body > *:has(.budget-print-root),
          body > * > *:has(.budget-print-root),
          body > * > * > *:has(.budget-print-root),
          body > * > * > * > *:has(.budget-print-root) {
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

          .budget-print-root {
            display: block !important;
            width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
            background: white !important;
          }

          .budget-stat-grid {
            display: grid !important;
            grid-template-columns: repeat(3, 1fr) !important;
            gap: 12px !important;
          }

          .budget-tables-col {
            display: flex !important;
            flex-direction: column !important;
            gap: 20px !important;
          }

          .budget-table-card {
            break-inside: auto !important;
            page-break-inside: auto !important;
            overflow: visible !important;
            max-height: none !important;
          }

          .budget-row {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }

          .budget-keep {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}</style>

      <div className="budget-print-root space-y-6 p-1">

        {/* ── Page Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
              Budget Management
            </h2>
            <p className="text-muted-foreground mt-1 text-sm">
              {viewType === 'yearly'
                ? `${selectedYear} Annual Budget — income and expense projections`
                : `${monthLabel} — monthly performance vs projection`}
            </p>
          </div>
          <button
            onClick={handlePrint}
            className="no-print inline-flex items-center gap-2 px-4 py-2.5 bg-[#1C5181] hover:bg-[#17456d] text-white rounded-lg font-semibold text-sm transition-colors shadow-sm self-start shrink-0"
          >
            <Printer size={14} />
            Print Report
          </button>
        </div>

        {/* ── View Toggle + Navigator ── */}
        <div className="no-print flex flex-col sm:flex-row sm:items-center gap-3">
          {/* Toggle pills */}
          <div className="inline-flex rounded-lg border border-border bg-muted p-1 gap-1">
            {['yearly', 'monthly'].map((v) => (
              <button
                key={v}
                onClick={() => setViewType(v)}
                className={`px-4 py-1.5 rounded-md text-sm font-semibold transition-colors capitalize ${
                  viewType === v
                    ? 'bg-[#1C5181] text-white shadow-sm'
                    : 'text-foreground hover:bg-background'
                }`}
              >
                {v === 'yearly' ? 'Yearly View' : 'Monthly View'}
              </button>
            ))}
          </div>

          {/* Navigator */}
          <div className="inline-flex items-center gap-2">
            <button
              onClick={() => {
                if (viewType === 'yearly') {
                  setSelectedYear((y) => y - 1);
                } else if (selectedMonth === 0) {
                  setSelectedMonth(11); setSelectedMonthYear((y) => y - 1);
                } else {
                  setSelectedMonth((m) => m - 1);
                }
              }}
              className="px-3 py-1.5 rounded-lg border border-border text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              ← Prev
            </button>
            <span className="text-sm font-bold text-foreground min-w-[120px] text-center">
              {viewType === 'yearly' ? selectedYear : monthLabel}
            </span>
            <button
              onClick={() => {
                if (viewType === 'yearly') {
                  setSelectedYear((y) => y + 1);
                } else if (selectedMonth === 11) {
                  setSelectedMonth(0); setSelectedMonthYear((y) => y + 1);
                } else {
                  setSelectedMonth((m) => m + 1);
                }
              }}
              className="px-3 py-1.5 rounded-lg border border-border text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              Next →
            </button>
          </div>
        </div>

        {/* ── Stat Cards ── */}
        <div className="budget-stat-grid budget-keep grid grid-cols-1 sm:grid-cols-3 gap-4">
          {statCards.map(({ label, value, icon, cls, note }) => (
            <div key={label} className="bg-card rounded-xl border border-border p-5 shadow-sm">
              <div className="flex items-center gap-2 text-muted-foreground mb-2">
                {icon}
                <p className="text-[10px] font-semibold uppercase tracking-wider">{label}</p>
              </div>
              <p className={`text-2xl font-bold ${cls}`}>{value}</p>
              <p className="text-[10px] text-muted-foreground mt-1.5 leading-snug">{note}</p>
            </div>
          ))}
        </div>

        {/* ── Tables ── */}
        {budgetList.length === 0 ? (
          <div className="text-center py-16 bg-card rounded-xl border-2 border-dashed border-border">
            <p className="text-muted-foreground text-sm">
              No budget items found. Go to New Entries to create budget items.
            </p>
          </div>
        ) : (
          <div className="budget-tables-col space-y-5">
            {viewType === 'yearly' ? (
              <>
                {incomeItems.length > 0 && (
                  <YearlyTable items={incomeItems} title="Income Budget" accent="income" />
                )}
                {expenseItems.length > 0 && (
                  <YearlyTable items={expenseItems} title="Expense Budget" accent="expense" />
                )}
              </>
            ) : (
              <>
                {monthlyIncomeRows.length > 0 && (
                  <MonthlyTable
                    rows={monthlyIncomeRows}
                    title="Monthly Income Performance"
                    actualLabel="Earnings"
                    accent="income"
                  />
                )}
                {monthlyExpenseRows.length > 0 && (
                  <MonthlyTable
                    rows={monthlyExpenseRows}
                    title="Monthly Expense Performance"
                    actualLabel="Actual"
                    accent="expense"
                  />
                )}
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
};

export default BudgetManagementTab;