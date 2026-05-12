import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
} from 'firebase/firestore';
import { Trash2, Printer, TrendingUp, TrendingDown, Scale } from 'lucide-react';
import { db } from '../firebase/firebase';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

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

const getFirstNumericValue = (record, keys) => {
  for (const key of keys) {
    const value = Number(record?.[key]);
    if (Number.isFinite(value)) return value;
  }
  return 0;
};

const getMonthKeyFromParts = (year, monthIndex) =>
  `${year}-${String(monthIndex + 1).padStart(2, '0')}`;

const getMonthKeyFromDate = (value) => {
  const date = parseDateValue(value);
  if (!date) return '';
  return getMonthKeyFromParts(date.getFullYear(), date.getMonth());
};

const getLedgerMonthKey = (record) =>
  record.monthKey ||
  record.month_key ||
  getMonthKeyFromDate(record.date) ||
  getMonthKeyFromDate(record.timestamp) ||
  getMonthKeyFromDate(record.createdAt);

const isLedgerInSelectedMonth = (record, monthIndex, year) =>
  getLedgerMonthKey(record) === getMonthKeyFromParts(year, monthIndex);

const isLedgerInSelectedYear = (record, year) => {
  const monthKey = getLedgerMonthKey(record);
  if (monthKey) {
    return String(monthKey).startsWith(`${year}-`);
  }

  const parsedDate = parseDateValue(record.date);
  if (!parsedDate) return false;
  return parsedDate.getFullYear() === Number(year);
};

const toTitleCase = (value) =>
  String(value || '')
    .split('-')
    .join(' ')
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

const getOccursInLabel = (item) => {
  if (item.occursIn) return item.occursIn;
  if (item.whenType === 'full-year') return 'Full year';
  if (item.whenType === 'single-month') return item.singleMonth || 'Single month';
  if (item.whenType === 'multiple-months') {
    return Array.isArray(item.multipleMonths) && item.multipleMonths.length > 0
      ? item.multipleMonths.join(', ')
      : 'Selected months';
  }
  if (item.whenType === 'specific-date') return item.specificDate || 'Particular date';
  return '—';
};

const getReasonLabel = (item) => item.reason || item.driverType || '—';

const normalizeBudgetItem = (docSnap) => {
  const item = docSnap.data();
  const rawProjectionMap =
    item.monthlyProjectionMap && typeof item.monthlyProjectionMap === 'object'
      ? item.monthlyProjectionMap
      : {};

  const normalizedProjectionMap = Object.entries(rawProjectionMap).reduce((acc, [month, value]) => {
    acc[month] = Number(value) || 0;
    return acc;
  }, {});

  return {
    id: docSnap.id,
    categoryType: item.categoryType || 'expense',
    itemCategory: item.itemCategory || 'Uncategorized',
    itemKey: item.itemKey || '',
    type: item.customItemLabel || item.itemType || item.type || 'Untitled',
    previousYearActual: Number(item.previousPeriodActual) || Number(item.previousYearActual) || 0,
    proposedAmount: Number(item.annualAmount) || Number(item.budgetAmount) || Number(item.proposedAmount) || 0,
    annualAmount: Number(item.annualAmount) || Number(item.budgetAmount) || Number(item.proposedAmount) || 0,
    monthlyAmount: Number(item.monthlyAmount) || Number(item.budgetAmount) || 0,
    reason: item.reason || '',
    driverType: item.driverType || '',
    budgetType: item.itemNature || item.budgetType || '',
    approvedBy: item.approvedBy || '',
    occursIn: item.occurrenceSummary || '',
    spreadMethod: item.spreadMethod || '',
    whenType: item.whenType || '',
    singleMonth: item.singleMonth || '',
    multipleMonths: Array.isArray(item.multipleMonths) ? item.multipleMonths : [],
    occurrenceMonths: Array.isArray(item.occurrenceMonths) ? item.occurrenceMonths : [],
    monthlyProjectionMap: normalizedProjectionMap,
    specificDate: item.specificDate || '',
    budgetFor: item.budgetFor || 'year',
    year: item.year || '',
    month: item.month || '',
    isMonthlyOverride: Boolean(item.isMonthlyOverride) || item.budgetFor === 'month',
    monthlyOverrideMonth: item.monthlyOverrideMonth || item.month || '',
    monthlyOverrideValue:
      Number(item.monthlyOverrideValue) ||
      Number(item.monthlyAmount) ||
      Number(item.budgetAmount) ||
      0,
    timestamp: item.timestamp || '',
  };
};

const normalizeLedgerEntry = (docSnap) => {
  const raw = unwrapRecord(docSnap.data());

  return {
    id: docSnap.id,
    budgetCode: raw.budgetCode || raw.budget_code || raw.itemKey || raw.code || '',
    entryType: normalizeText(raw.entryType || raw.type || raw.categoryType || raw.incomeExpense),
    amount: getFirstNumericValue(raw, ['amount', 'value', 'total', 'incomeAmount', 'expenseAmount', 'netAmount']),
    monthKey: raw.monthKey || raw.month_key || getMonthKeyFromDate(raw.date) || getMonthKeyFromDate(raw.timestamp),
    date: raw.date || raw.timestamp || raw.createdAt || '',
    raw,
  };
};

const matchesBudgetType = (record, budgetType) => {
  const budgetKey = normalizeText(budgetType);
  const candidateValues = [
    record.itemType, record.category, record.categoryType, record.type,
    record.name, record.title, record.source, record.label,
    record.description, record.serviceType, record.recordType,
    record.incomeType, record.expenseType,
  ].map(normalizeText).filter(Boolean);

  return candidateValues.some(
    (c) => c === budgetKey || c.includes(budgetKey) || budgetKey.includes(c)
  );
};

const matchesLedgerItem = (ledgerEntry, budgetItem) => {
  const ledgerCode = normalizeText(ledgerEntry.budgetCode);
  const itemCode = normalizeText(budgetItem.itemKey);

  if (ledgerCode && itemCode) {
    return ledgerCode === itemCode;
  }

  return matchesBudgetType(ledgerEntry.raw || {}, budgetItem.type);
};

const occursInMonth = (item, monthName) => {
  if (item.budgetFor === 'month') {
    return item.month === monthName;
  }

  if (Array.isArray(item.occurrenceMonths) && item.occurrenceMonths.length > 0) {
    return item.occurrenceMonths.includes(monthName);
  }

  if (item.whenType === 'full-year') return true;
  if (item.whenType === 'single-month') return item.singleMonth === monthName;
  if (item.whenType === 'multiple-months') return item.multipleMonths.includes(monthName);

  if (item.whenType === 'specific-date' && item.specificDate) {
    const date = parseDateValue(item.specificDate);
    if (!date) return false;
    return MONTHS[date.getMonth()] === monthName;
  }

  return false;
};

const deriveMonthlyProjection = (item, monthName) => {
  if (item.monthlyProjectionMap && Object.prototype.hasOwnProperty.call(item.monthlyProjectionMap, monthName)) {
    return Number(item.monthlyProjectionMap[monthName]) || 0;
  }

  const annualAmount = Number(item.annualAmount) || Number(item.proposedAmount) || 0;

  if (!annualAmount) return 0;

  if (item.whenType === 'full-year') {
    return annualAmount / 12;
  }

  if (item.whenType === 'single-month') {
    return item.singleMonth === monthName ? annualAmount : 0;
  }

  if (item.whenType === 'specific-date') {
    const date = parseDateValue(item.specificDate);
    if (!date) return 0;
    return MONTHS[date.getMonth()] === monthName ? annualAmount : 0;
  }

  if (item.whenType === 'multiple-months') {
    const months = Array.isArray(item.multipleMonths) ? item.multipleMonths : [];
    if (!months.includes(monthName) || months.length === 0) return 0;
    return annualAmount / months.length;
  }

  return 0;
};

const getLedgerActualForItem = (item, ledgerEntries) => {
  return ledgerEntries.reduce((sum, entry) => {
    if (!matchesLedgerItem(entry, item)) return sum;
    return sum + (Number(entry.amount) || 0);
  }, 0);
};

const groupByParentCategory = (items) => {
  return items.reduce((acc, item) => {
    const key = item.itemCategory || 'Uncategorized';
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});
};

const sortItems = (items) =>
  [...items].sort((a, b) => {
    const categoryCompare = String(a.itemCategory || '').localeCompare(String(b.itemCategory || ''));
    if (categoryCompare !== 0) return categoryCompare;
    return String(a.type || '').localeCompare(String(b.type || ''));
  });

const FragmentSection = ({ categoryLabel, colSpan, rows }) => {
  return (
    <>
      <tr className="bg-slate-100 border-t border-b border-slate-200">
        <td colSpan={colSpan} className="px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          {categoryLabel}
        </td>
      </tr>
      {rows}
    </>
  );
};

const DeleteConfirmModal = ({ item, isDeleting, onCancel, onConfirm }) => {
  if (!item || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[200]">
      <div
        className="absolute inset-0 bg-black/50"
        onClick={isDeleting ? undefined : onCancel}
      />
      <div className="relative min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl ring-1 ring-black/5 p-6">
          <h3 className="text-lg font-bold text-slate-900">Delete budget item?</h3>
          <p className="mt-2 text-sm text-slate-600">
            Are you sure you want to delete <span className="font-semibold text-slate-900">{item.type}</span>?
            This action will remove it from both the frontend and Firestore.
          </p>

          <div className="mt-6 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onCancel}
              disabled={isDeleting}
              className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={isDeleting}
              className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-50"
            >
              {isDeleting ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

const EmptyTableRow = ({ colSpan, text }) => {
  return (
    <tr className="bg-white">
      <td colSpan={colSpan} className="px-4 py-10 text-center text-sm text-slate-400">
        {text}
      </td>
    </tr>
  );
};

const BudgetManagementTab = () => {
  const now = new Date();

  const [viewType, setViewType] = useState('yearly');
  const [budgetList, setBudgetList] = useState([]);
  const [yearLedgerEntries, setYearLedgerEntries] = useState([]);
  const [monthLedgerEntries, setMonthLedgerEntries] = useState([]);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [displayMotionKey, setDisplayMotionKey] = useState(0);
  const [pendingDeleteItem, setPendingDeleteItem] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedMonthYear, setSelectedMonthYear] = useState(now.getFullYear());

  useEffect(() => {
    loadBudgetData();
  }, [selectedYear, selectedMonth, selectedMonthYear, viewType]);

  const navigatePrev = () => {
    setDisplayMotionKey((prev) => prev + 1);

    if (viewType === 'yearly') {
      setSelectedYear((y) => y - 1);
    } else if (selectedMonth === 0) {
      setSelectedMonth(11);
      setSelectedMonthYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const navigateNext = () => {
    setDisplayMotionKey((prev) => prev + 1);

    if (viewType === 'yearly') {
      setSelectedYear((y) => y + 1);
    } else if (selectedMonth === 11) {
      setSelectedMonth(0);
      setSelectedMonthYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  const loadBudgetData = async () => {
    setIsRefreshing(true);

    try {
      const targetYear = String(viewType === 'yearly' ? selectedYear : selectedMonthYear);

      const [budgetSnapshot, ledgerSnapshot] = await Promise.all([
        getDocs(collection(db, 'budget-items')),
        getDocs(collection(db, 'unified_ledger')),
      ]);

      const normalizedBudgetItems = budgetSnapshot.docs
        .map(normalizeBudgetItem)
        .filter((item) => String(item.year) === targetYear)
        .sort((a, b) => {
          const categoryCompare = String(a.itemCategory || '').localeCompare(String(b.itemCategory || ''));
          if (categoryCompare !== 0) return categoryCompare;

          const aT = a.timestamp ? new Date(a.timestamp).getTime() : 0;
          const bT = b.timestamp ? new Date(b.timestamp).getTime() : 0;
          if (aT !== bT) return bT - aT;

          return String(a.type || '').localeCompare(String(b.type || ''));
        });

      const normalizedAllLedgerEntries = ledgerSnapshot.docs.map(normalizeLedgerEntry);

      const normalizedYearLedgerEntries = normalizedAllLedgerEntries.filter((entry) =>
        isLedgerInSelectedYear(entry, targetYear)
      );

      const normalizedMonthLedgerEntries = normalizedAllLedgerEntries.filter((entry) =>
        isLedgerInSelectedMonth(entry, selectedMonth, selectedMonthYear)
      );

      setBudgetList(normalizedBudgetItems);
      setYearLedgerEntries(normalizedYearLedgerEntries);
      setMonthLedgerEntries(normalizedMonthLedgerEntries);
      setHasLoadedOnce(true);
    } catch (error) {
      console.error('Error loading budget data:', error);
      setHasLoadedOnce(true);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleDeleteItem = (item) => {
    setPendingDeleteItem(item);
  };

  const confirmDeleteItem = async () => {
    if (!pendingDeleteItem) return;

    const itemToDelete = pendingDeleteItem;
    const previousBudgetList = budgetList;

    setIsDeleting(true);
    setBudgetList((prev) => prev.filter((item) => item.id !== itemToDelete.id));
    setPendingDeleteItem(null);

    try {
      await deleteDoc(doc(db, 'budget-items', itemToDelete.id));
    } catch (error) {
      console.error('Error deleting budget item:', error);
      setBudgetList(previousBudgetList);
    } finally {
      setIsDeleting(false);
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

  const selectedMonthName = MONTHS[selectedMonth];

  const yearlyBudgetItems = useMemo(
    () => budgetList.filter((item) => item.budgetFor === 'year'),
    [budgetList]
  );

  const monthlyOverrideItems = useMemo(
    () =>
      budgetList.filter(
        (item) =>
          item.budgetFor === 'month' &&
          item.year === String(selectedMonthYear) &&
          item.month === selectedMonthName
      ),
    [budgetList, selectedMonthName, selectedMonthYear]
  );

  const incomeItems = useMemo(
    () => sortItems(yearlyBudgetItems.filter((i) => i.categoryType === 'income')),
    [yearlyBudgetItems]
  );

  const expenseItems = useMemo(
    () => sortItems(yearlyBudgetItems.filter((i) => i.categoryType === 'expense')),
    [yearlyBudgetItems]
  );

  const yearlyIncomeRows = useMemo(
    () =>
      incomeItems.map((item) => ({
        ...item,
        actualYtd: getLedgerActualForItem(item, yearLedgerEntries),
      })),
    [incomeItems, yearLedgerEntries]
  );

  const yearlyExpenseRows = useMemo(
    () =>
      expenseItems.map((item) => ({
        ...item,
        actualYtd: getLedgerActualForItem(item, yearLedgerEntries),
      })),
    [expenseItems, yearLedgerEntries]
  );

  const totalIncome = useMemo(
    () => yearlyIncomeRows.reduce((s, i) => s + (i.proposedAmount || 0), 0),
    [yearlyIncomeRows]
  );

  const totalExpense = useMemo(
    () => yearlyExpenseRows.reduce((s, i) => s + (i.proposedAmount || 0), 0),
    [yearlyExpenseRows]
  );

  const projectedSurplus = totalIncome - totalExpense;

  const buildMonthlyRows = (categoryType) => {
    const applicableYearItems = yearlyBudgetItems.filter(
      (item) =>
        item.categoryType === categoryType &&
        occursInMonth(item, selectedMonthName)
    );

    const applicableOverrideItems = monthlyOverrideItems.filter(
      (item) => item.categoryType === categoryType
    );

    const rowsByKey = new Map();

    applicableYearItems.forEach((item) => {
      const projection = deriveMonthlyProjection(item, selectedMonthName);
      const actual = getLedgerActualForItem(item, monthLedgerEntries);
      rowsByKey.set(item.itemKey || item.id, {
        ...item,
        projection,
        actual,
        variance: categoryType === 'income' ? actual - projection : projection - actual,
      });
    });

    applicableOverrideItems.forEach((override) => {
      const key = override.itemKey || override.id;
      const actual = getLedgerActualForItem(override, monthLedgerEntries);
      const projection = Number(override.monthlyOverrideValue) || Number(override.monthlyAmount) || Number(override.budgetAmount) || 0;
      const existing = rowsByKey.get(key);

      rowsByKey.set(key, {
        ...(existing || override),
        ...override,
        projection,
        actual,
        variance: categoryType === 'income' ? actual - projection : projection - actual,
      });
    });

    return sortItems(Array.from(rowsByKey.values()));
  };

  const monthlyIncomeRows = useMemo(
    () => buildMonthlyRows('income'),
    [yearlyBudgetItems, monthlyOverrideItems, monthLedgerEntries, selectedMonthName]
  );

  const monthlyExpenseRows = useMemo(
    () => buildMonthlyRows('expense'),
    [yearlyBudgetItems, monthlyOverrideItems, monthLedgerEntries, selectedMonthName]
  );

  const monthlyProjectionTotal = useMemo(
    () => monthlyIncomeRows.reduce((s, i) => s + i.projection, 0),
    [monthlyIncomeRows]
  );

  const monthlyEarningsTotal = useMemo(
    () => monthlyIncomeRows.reduce((s, i) => s + i.actual, 0),
    [monthlyIncomeRows]
  );

  const monthlyVarianceTotal = monthlyEarningsTotal - monthlyProjectionTotal;

  const actualYear = selectedYear - 1;
  const proposedYear = selectedYear;
  const monthLabel = new Date(selectedMonthYear, selectedMonth).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const thCls = 'px-4 py-2.5 font-semibold border-r border-slate-200 last:border-r-0 bg-slate-50 text-slate-500 text-[11px] uppercase tracking-wider';
  const tdCls = 'px-4 py-3 border-r border-slate-100 last:border-r-0 align-top text-sm';

  const YearlyTable = ({ items, title, accent, isLoading }) => {
    const isIncome = accent === 'income';
    const headerBg = isIncome ? 'bg-[#1C5181]' : 'bg-[#7f1d1d]';
    const amountCls = isIncome ? 'text-[#166534]' : 'text-[#991b1b]';
    const actualCls = isIncome ? 'text-[#1C5181]' : 'text-[#7f1d1d]';
    const footerBg = isIncome ? 'bg-[#f0f4f9] border-[#c8d9ec]' : 'bg-rose-50 border-rose-200';
    const footerText = isIncome ? 'text-[#1C5181]' : 'text-[#7f1d1d]';
    const totalProjected = items.reduce((s, i) => s + (i.proposedAmount || 0), 0);
    const totalActual = items.reduce((s, i) => s + (i.actualYtd || 0), 0);
    const groupedItems = groupByParentCategory(items);

    return (
      <div className="rounded-xl border border-slate-200 overflow-hidden bg-white shadow-sm budget-table-card">
        <div className={`${headerBg} text-white px-5 py-3.5 flex items-center gap-2`}>
          <h3 className="text-sm font-semibold tracking-wide">{title}</h3>
          <span className="ml-auto text-xs font-normal opacity-70 no-print">
            {items.length} {items.length === 1 ? 'item' : 'items'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[1220px]" style={{ tableLayout: 'fixed' }}>
            <colgroup>
              <col style={{ width: '16%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '17%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '6%' }} />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-200">
                <th className={`${thCls} text-left`}>Budget Item</th>
                <th className={`${thCls} text-center`}>{actualYear} Actual</th>
                <th className={`${thCls} text-center`}>{proposedYear} Proposed</th>
                <th className={`${thCls} text-center`}>{proposedYear} Actual</th>
                <th className={`${thCls} text-left`}>Driver / Reason</th>
                <th className={`${thCls} text-left`}>Budget Type</th>
                <th className={`${thCls} text-left`}>Approved By</th>
                <th className={`${thCls} text-left`}>Occurs In</th>
                <th className={`${thCls} text-left no-print`}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.length === 0 ? (
                <EmptyTableRow
                  colSpan={9}
                  text={isLoading && !hasLoadedOnce ? 'Loading budget items...' : 'No budget items found for this period.'}
                />
              ) : (
                Object.entries(groupedItems).map(([parentCategory, categoryItems]) => (
                  <FragmentSection
                    key={parentCategory}
                    categoryLabel={parentCategory}
                    colSpan={9}
                    rows={categoryItems.map((item, idx) => (
                      <tr key={item.id} className={`budget-row transition-colors hover:bg-blue-50/30 ${idx % 2 === 1 ? 'bg-slate-50/40' : 'bg-white'}`}>
                        <td className={`${tdCls} font-medium text-slate-800`}>{item.type}</td>
                        <td className={`${tdCls} text-center text-slate-500 tabular-nums`}>{formatCurrency(item.previousYearActual)}</td>
                        <td className={`${tdCls} text-center font-semibold tabular-nums ${amountCls}`}>{formatCurrency(item.proposedAmount)}</td>
                        <td className={`${tdCls} text-center font-semibold tabular-nums ${actualCls}`}>{formatCurrency(item.actualYtd)}</td>
                        <td className={`${tdCls} text-slate-500 text-xs leading-relaxed`}>{getReasonLabel(item)}</td>
                        <td className={`${tdCls} text-slate-500 text-xs`}>{item.budgetType ? toTitleCase(item.budgetType) : '—'}</td>
                        <td className={`${tdCls} text-slate-500 text-xs`}>{item.approvedBy || '—'}</td>
                        <td className={`${tdCls} text-slate-500 text-xs`}>{getOccursInLabel(item)}</td>
                        <td className={`${tdCls} no-print`}>
                          <div className="flex items-center justify-center">
                            <button
                              onClick={() => handleDeleteItem(item)}
                              className="p-1 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className={`px-5 py-3.5 border-t-2 ${footerBg}`}>
          <div className="flex justify-between items-center flex-wrap gap-3">
            <p className={`font-semibold text-sm ${footerText}`}>Total {isIncome ? 'Income' : 'Expenses'}</p>
            <div className="flex gap-5 text-sm">
              <span className={`${footerText} tabular-nums`}>Projected: {formatCurrency(totalProjected)}</span>
              <span className={`${footerText} tabular-nums`}>Actual: {formatCurrency(totalActual)}</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const MonthlyTable = ({ rows, title, actualLabel, accent, isLoading }) => {
    const isIncome = accent === 'income';
    const headerBg = isIncome ? 'bg-[#1C5181]' : 'bg-[#7f1d1d]';
    const footerBg = isIncome ? 'bg-[#f0f4f9] border-[#c8d9ec]' : 'bg-rose-50 border-rose-200';
    const footerText = isIncome ? 'text-[#1C5181]' : 'text-[#7f1d1d]';
    const projTotal = rows.reduce((s, r) => s + r.projection, 0);
    const actualTotal = rows.reduce((s, r) => s + r.actual, 0);
    const varTotal = isIncome ? actualTotal - projTotal : projTotal - actualTotal;
    const groupedRows = groupByParentCategory(rows);

    return (
      <div className="rounded-xl border border-slate-200 overflow-hidden bg-white shadow-sm budget-table-card">
        <div className={`${headerBg} text-white px-5 py-3.5 flex items-center gap-2`}>
          <h3 className="text-sm font-semibold tracking-wide">{title}</h3>
          <span className="ml-auto text-xs font-normal opacity-70 no-print">
            {rows.length} {rows.length === 1 ? 'item' : 'items'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[800px]" style={{ tableLayout: 'fixed' }}>
            <colgroup>
              <col style={{ width: '28%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '12%' }} />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-200">
                <th className={`${thCls} text-left`}>Budget Item</th>
                <th className={`${thCls} text-center`}>Projection</th>
                <th className={`${thCls} text-center`}>{actualLabel}</th>
                <th className={`${thCls} text-center`}>Variance</th>
                <th className={`${thCls} text-center no-print`}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <EmptyTableRow
                  colSpan={5}
                  text={isLoading && !hasLoadedOnce ? 'Loading budget items...' : 'No budget items found for this period.'}
                />
              ) : (
                Object.entries(groupedRows).map(([parentCategory, categoryItems]) => (
                  <FragmentSection
                    key={parentCategory}
                    categoryLabel={parentCategory}
                    colSpan={5}
                    rows={categoryItems.map((item, idx) => {
                      const surplus = item.variance >= 0;
                      return (
                        <tr key={item.id} className={`budget-row transition-colors hover:bg-blue-50/30 ${idx % 2 === 1 ? 'bg-slate-50/40' : 'bg-white'}`}>
                          <td className={`${tdCls} font-medium text-slate-800`}>{item.type}</td>
                          <td className={`${tdCls} text-center text-slate-500 tabular-nums`}>{formatCurrency(item.projection)}</td>
                          <td className={`${tdCls} text-center text-slate-500 tabular-nums`}>{formatCurrency(item.actual)}</td>
                          <td className={`${tdCls} text-center`}>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold tabular-nums ${
                              surplus ? 'bg-green-50 text-[#166534]' : 'bg-red-50 text-[#991b1b]'
                            }`}>
                              {surplus ? '+' : '-'} {formatCurrency(Math.abs(item.variance))}
                            </span>
                          </td>
                          <td className={`${tdCls} no-print`}>
                            <div className="flex items-center justify-center">
                              <button
                                onClick={() => handleDeleteItem(item)}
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
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className={`px-5 py-3.5 border-t-2 ${footerBg}`}>
          <div className="flex justify-between items-center flex-wrap gap-2">
            <p className={`font-semibold text-sm ${footerText}`}>Total</p>
            <div className="flex gap-5 text-sm">
              <span className={`${footerText} tabular-nums`}>Proj: {formatCurrency(projTotal)}</span>
              <span className={`${footerText} tabular-nums`}>Actual: {formatCurrency(actualTotal)}</span>
              <span className={`font-bold tabular-nums ${varTotal >= 0 ? 'text-[#166534]' : 'text-[#991b1b]'}`}>
                {varTotal >= 0 ? '+' : '-'} {formatCurrency(Math.abs(varTotal))}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  };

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
      value: `${projectedSurplus >= 0 ? '+' : '-'}${formatCurrency(Math.abs(projectedSurplus))}`,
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
  const displayLabel = viewType === 'yearly' ? selectedYear : monthLabel;

  return (
    <>
      <style>{`
        @page { size: auto; margin: 12mm; }

        @keyframes fadeSlideIn {
          from {
            opacity: 0;
            transform: translateY(4px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .date-label-enter {
          animation: fadeSlideIn 180ms ease;
        }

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
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
              Budget Management
            </h2>
            <p className="text-slate-500 mt-1 text-sm">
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

        <div className="no-print flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 gap-1">
            {['yearly', 'monthly'].map((v) => (
              <button
                key={v}
                onClick={() => setViewType(v)}
                className={`px-4 py-1.5 rounded-md text-sm font-semibold transition-all duration-200 capitalize ${
                  viewType === v
                    ? 'bg-[#1C5181] text-white shadow-sm'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                {v === 'yearly' ? 'Yearly View' : 'Monthly View'}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-2">
            <button
              onClick={navigatePrev}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 active:scale-95 transition-all duration-150"
            >
              Prev
            </button>
            <span
              key={`${viewType}-${displayLabel}-${displayMotionKey}`}
              className="date-label-enter text-sm font-bold text-foreground min-w-[130px] text-center"
            >
              {displayLabel}
            </span>
            <button
              onClick={navigateNext}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 active:scale-95 transition-all duration-150"
            >
              Next
            </button>
          </div>

          {isRefreshing && (
            <span className="no-print text-xs text-slate-400 font-medium">
              Updating...
            </span>
          )}
        </div>

        <div className={`transition-opacity duration-200 ${isRefreshing ? 'opacity-80' : 'opacity-100'}`}>
          <div className="budget-stat-grid budget-keep grid grid-cols-1 sm:grid-cols-3 gap-4">
            {statCards.map(({ label, value, icon, cls, note }) => (
              <div key={label} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                <div className="flex items-center gap-2 text-slate-400 mb-2">
                  {icon}
                  <p className="text-[10px] font-semibold uppercase tracking-wider">{label}</p>
                </div>
                <p className={`text-2xl font-bold ${cls}`}>{value}</p>
                <p className="text-[10px] text-slate-400 mt-1.5 leading-snug">{note}</p>
              </div>
            ))}
          </div>

          <div className="budget-tables-col space-y-5 mt-6">
            {viewType === 'yearly' ? (
              <>
                <YearlyTable
                  items={yearlyIncomeRows}
                  title="Income Budget"
                  accent="income"
                  isLoading={isRefreshing}
                />
                <YearlyTable
                  items={yearlyExpenseRows}
                  title="Expense Budget"
                  accent="expense"
                  isLoading={isRefreshing}
                />
              </>
            ) : (
              <>
                <MonthlyTable
                  rows={monthlyIncomeRows}
                  title="Monthly Income Performance"
                  actualLabel="Actual"
                  accent="income"
                  isLoading={isRefreshing}
                />
                <MonthlyTable
                  rows={monthlyExpenseRows}
                  title="Monthly Expense Performance"
                  actualLabel="Actual"
                  accent="expense"
                  isLoading={isRefreshing}
                />
              </>
            )}
          </div>
        </div>
      </div>

      <DeleteConfirmModal
        item={pendingDeleteItem}
        isDeleting={isDeleting}
        onCancel={() => {
          if (!isDeleting) setPendingDeleteItem(null);
        }}
        onConfirm={confirmDeleteItem}
      />
    </>
  );
};

export default BudgetManagementTab;