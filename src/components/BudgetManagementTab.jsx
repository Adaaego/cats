import ReportingPeriodsGate from "./ReportingPeriodsGate";
import { dateKey, todayDate, reportingMonthForDate, reportingMonths, throughToday, containsDate, formatReportingRange } from "../Lib/reportingPeriods";
import { budgetAssessmentInputs, applyAssessmentBudgetActuals } from "../Lib/assessmentReporting";
import { exportTitle, printWithTitle } from "../Lib/exportNaming";
import { createWorkspaceScope } from "../Lib/firestoreScope";
import { useOrganization } from "../firebase/organizationContext";
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import {
  deleteDoc,
  getDocsFromServer,
} from 'firebase/firestore';

import {
  Trash2,
  Printer,
  TrendingUp,
  TrendingDown,
  Scale,
} from 'lucide-react';


const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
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

  if (typeof value?.toDate === 'function') {
    return value.toDate();
  }

  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime())
    ? null
    : parsed;
};

const unwrapRecord = (raw) => {
  const nested =
    raw?.data &&
    typeof raw.data === 'object' &&
    !Array.isArray(raw.data)
      ? raw.data
      : {};

  return {
    ...raw,
    ...nested,
  };
};

const getFirstNumericValue = (record, keys) => {
  for (const key of keys) {
    const value = Number(record?.[key]);

    if (Number.isFinite(value)) {
      return value;
    }
  }

  return 0;
};

const getMonthKeyFromParts = (year, monthIndex) =>
  `${year}-${String(monthIndex + 1).padStart(2, '0')}`;

const getMonthKeyFromDate = (value) => {
  const date = parseDateValue(value);

  if (!date) return '';

  return getMonthKeyFromParts(
    date.getFullYear(),
    date.getMonth()
  );
};

// Use the transaction date, not a stored calendar-month label. Legacy
// month-only entries cannot reliably be allocated to custom reporting months.
const ledgerInRange = (record, range, settings) => {
  const key = dateKey(record.date);
  if (key) return containsDate(range,key);
  if (settings.monthStartsOn !== 1) return false;
  const month = record.monthKey || dateKey(record.raw?.createdAt).slice(0,7);
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= range.start.slice(0,7) && month <= range.end.slice(0,7);
};

const toTitleCase = (value) =>
  String(value || '')
    .split('-')
    .join(' ')
    .split(' ')
    .filter(Boolean)
    .map(
      (word) =>
        word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(' ');

const getOccursInLabel = (item) => {
  if (item.occursIn) {
    return item.occursIn;
  }

  if (item.whenType === 'full-year') {
    return 'Full year';
  }

  if (item.whenType === 'single-month') {
    return item.singleMonth || 'Single month';
  }

  if (item.whenType === 'multiple-months') {
    return Array.isArray(item.multipleMonths) &&
      item.multipleMonths.length > 0
      ? item.multipleMonths.join(', ')
      : 'Selected months';
  }

  if (item.whenType === 'specific-date') {
    return item.specificDate || 'Particular date';
  }

  return '—';
};

const getReasonLabel = (item) =>
  item.reason ||
  item.driverType ||
  '—';

const normalizeBudgetItem = (docSnap) => {
  const item = docSnap.data();

  const rawProjectionMap =
    item.monthlyProjectionMap &&
    typeof item.monthlyProjectionMap === 'object'
      ? item.monthlyProjectionMap
      : {};

  const normalizedProjectionMap =
    Object.entries(rawProjectionMap).reduce(
      (acc, [month, value]) => {
        acc[month] = Number(value) || 0;
        return acc;
      },
      {}
    );

  return {
    id: docSnap.id,

    categoryType:
      item.categoryType || 'expense',

    itemCategory:
      item.itemCategory || 'Uncategorized',

    itemKey:
      item.itemKey || '',

    accountItemId: item.accountItemId || '',

    type:
      item.customItemLabel ||
      item.itemType ||
      item.type ||
      'Untitled',

    previousYearActual:
      Number(item.previousPeriodActual) ||
      Number(item.previousYearActual) ||
      0,

    proposedAmount:
      Number(item.annualAmount) ||
      Number(item.budgetAmount) ||
      Number(item.proposedAmount) ||
      0,

    annualAmount:
      Number(item.annualAmount) ||
      Number(item.budgetAmount) ||
      Number(item.proposedAmount) ||
      0,

    monthlyAmount:
      Number(item.monthlyAmount) ||
      Number(item.budgetAmount) ||
      0,

    reason:
      item.reason || '',

    driverType:
      item.driverType || '',

    budgetType:
      item.itemNature ||
      item.budgetType ||
      '',

    approvedBy:
      item.approvedBy || '',

    occursIn:
      item.occurrenceSummary || '',

    spreadMethod:
      item.spreadMethod || '',

    whenType:
      item.whenType || '',

    singleMonth:
      item.singleMonth || '',

    multipleMonths:
      Array.isArray(item.multipleMonths)
        ? item.multipleMonths
        : [],

    occurrenceMonths:
      Array.isArray(item.occurrenceMonths)
        ? item.occurrenceMonths
        : [],

    monthlyProjectionMap:
      normalizedProjectionMap,

    specificDate:
      item.specificDate || '',

    budgetFor:
      item.budgetFor || 'year',

    year:
      item.year || '',

    month:
      item.month || '',

    isMonthlyOverride:
      Boolean(item.isMonthlyOverride) ||
      item.budgetFor === 'month',

    monthlyOverrideMonth:
      item.monthlyOverrideMonth ||
      item.month ||
      '',

    monthlyOverrideValue:
      Number(item.monthlyOverrideValue) ||
      Number(item.monthlyAmount) ||
      Number(item.budgetAmount) ||
      0,

    timestamp:
      item.timestamp || '',
  };
};

const normalizeLedgerEntry = (docSnap) => {
  const raw = unwrapRecord(docSnap.data());

  return {
    id: docSnap.id,

    budgetCode:
      raw.budgetCode ||
      raw.budget_code ||
      raw.itemKey ||
      raw.code ||
      '',

    entryType: normalizeText(
      raw.entryType ||
        raw.type ||
        raw.categoryType ||
        raw.incomeExpense
    ),

    amount: getFirstNumericValue(raw, [
      'amount',
      'value',
      'total',
      'incomeAmount',
      'expenseAmount',
      'netAmount',
    ]),

    monthKey:
      raw.monthKey ||
      raw.month_key ||
      getMonthKeyFromDate(raw.date) ||
      getMonthKeyFromDate(raw.timestamp),

    date:
      raw.date ||
      raw.timestamp ||
      '',

    raw,
  };
};

const matchesBudgetType = (record, budgetType) => {
  const budgetKey = normalizeText(budgetType);

  const candidateValues = [
    record.itemType,
    record.category,
    record.categoryType,
    record.type,
    record.name,
    record.title,
    record.source,
    record.label,
    record.description,
    record.serviceType,
    record.recordType,
    record.incomeType,
    record.expenseType,
  ]
    .map(normalizeText)
    .filter(Boolean);

  return candidateValues.some(
    (candidate) =>
      candidate === budgetKey ||
      candidate.includes(budgetKey) ||
      budgetKey.includes(candidate)
  );
};

const matchesLedgerItem = (
  ledgerEntry,
  budgetItem
) => {
  // Income and expense account codes can overlap; never match opposite entries.
  if (['income', 'expense'].includes(ledgerEntry.entryType) &&
      ledgerEntry.entryType !== budgetItem.categoryType) return false;
  const ledgerCode = normalizeText(
    ledgerEntry.budgetCode
  );

  const itemCode = normalizeText(
    budgetItem.itemKey
  );

  if (ledgerCode && itemCode) {
    return ledgerCode === itemCode;
  }

  return matchesBudgetType(
    ledgerEntry.raw || {},
    budgetItem.type
  );
};

const occursInMonth = (item, monthName) => {
  if (item.budgetFor === 'month') {
    return item.month === monthName;
  }

  if (
    Array.isArray(item.occurrenceMonths) &&
    item.occurrenceMonths.length > 0
  ) {
    return item.occurrenceMonths.includes(monthName);
  }

  if (item.whenType === 'full-year') {
    return true;
  }

  if (item.whenType === 'single-month') {
    return item.singleMonth === monthName;
  }

  if (item.whenType === 'multiple-months') {
    return item.multipleMonths.includes(monthName);
  }

  if (
    item.whenType === 'specific-date' &&
    item.specificDate
  ) {
    const date = parseDateValue(item.specificDate);

    if (!date) return false;

    return MONTHS[date.getMonth()] === monthName;
  }

  return false;
};

const deriveMonthlyProjection = (
  item,
  monthName
) => {
  if (
    item.monthlyProjectionMap &&
    Object.prototype.hasOwnProperty.call(
      item.monthlyProjectionMap,
      monthName
    )
  ) {
    return (
      Number(
        item.monthlyProjectionMap[monthName]
      ) || 0
    );
  }

  const annualAmount =
    Number(item.annualAmount) ||
    Number(item.proposedAmount) ||
    0;

  if (!annualAmount) {
    return 0;
  }

  if (item.whenType === 'full-year') {
    return annualAmount / 12;
  }

  if (item.whenType === 'single-month') {
    return item.singleMonth === monthName
      ? annualAmount
      : 0;
  }

  if (item.whenType === 'specific-date') {
    const date = parseDateValue(item.specificDate);

    if (!date) return 0;

    return MONTHS[date.getMonth()] === monthName
      ? annualAmount
      : 0;
  }

  if (item.whenType === 'multiple-months') {
    const months =
      Array.isArray(item.multipleMonths)
        ? item.multipleMonths
        : [];

    if (
      !months.includes(monthName) ||
      months.length === 0
    ) {
      return 0;
    }

    return annualAmount / months.length;
  }

  return 0;
};

const getLedgerActualForItem = (
  item,
  ledgerEntries
) => {
  return ledgerEntries.reduce(
    (sum, entry) => {
      if (!matchesLedgerItem(entry, item)) {
        return sum;
      }

      return sum + (Number(entry.amount) || 0);
    },
    0
  );
};

const groupByParentCategory = (items) => {
  return items.reduce((acc, item) => {
    const key =
      item.itemCategory || 'Uncategorized';

    if (!acc[key]) {
      acc[key] = [];
    }

    acc[key].push(item);

    return acc;
  }, {});
};

const sortItems = (items) =>
  [...items].sort((a, b) => {
    const categoryCompare =
      String(
        a.itemCategory || ''
      ).localeCompare(
        String(b.itemCategory || '')
      );

    if (categoryCompare !== 0) {
      return categoryCompare;
    }

    return String(
      a.type || ''
    ).localeCompare(
      String(b.type || '')
    );
  });

/*
 * Category sections deliberately avoid a filled background.
 *
 * The table column headings are the only strong horizontal header.
 * Categories instead use:
 * - whitespace
 * - a thin vertical marker
 * - slightly stronger text
 * - a subtle divider
 *
 * This makes it immediately clear that a category contains the
 * budget items below it rather than being another budget item.
 */
const FragmentSection = ({
  categoryLabel,
  colSpan,
  rows,
  accent,
}) => {
  const accentLine =
    accent === 'income'
      ? 'bg-success'
      : 'bg-destructive';

  return (
    <>
      <tr className="bg-card border-t border-border">
        <td
          colSpan={colSpan}
          data-budget-span={colSpan}
          className="px-4 pt-4 pb-2.5"
        >
          <div className="flex items-center gap-2.5">
            <span
              className={`w-[3px] h-4 rounded-full flex-shrink-0 ${accentLine}`}
            />

            <span className="text-[11px] font-semibold uppercase tracking-[0.055em] text-muted-foreground">
              {categoryLabel}
            </span>
          </div>
        </td>
      </tr>

      {rows}
    </>
  );
};

const DeleteConfirmModal = ({
  item,
  isDeleting,
  onCancel,
  onConfirm,
}) => {
  if (
    !item ||
    typeof document === 'undefined'
  ) {
    return null;
  }

  return createPortal(
    <div className="fixed inset-0 z-[200]">
      <div
        className="absolute inset-0 bg-brand-deep/50 backdrop-blur-sm"
        onClick={
          isDeleting ? undefined : onCancel
        }
      />

      <div className="relative min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-md surface-card shadow-xl p-6 animate-fade-enter">
          <h3 className="text-[18px] font-semibold text-foreground">
            Delete budget item?
          </h3>

          <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
            Are you sure you want to delete{' '}
            <span className="font-semibold text-foreground">
              {item.type}
            </span>
            ? This action will remove it from both the frontend and Firestore.
          </p>

          <div className="mt-6 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onCancel}
              disabled={isDeleting}
              className="px-4 py-2.5 rounded-xl border border-border text-[14px] font-medium text-foreground hover:bg-accent disabled:opacity-50 transition-colors"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={onConfirm}
              disabled={isDeleting}
              className="px-4 py-2.5 rounded-xl bg-destructive text-primary-foreground text-[14px] font-medium hover:bg-destructive/90 disabled:opacity-50 transition-colors"
            >
              {isDeleting
                ? 'Deleting...'
                : 'Delete'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

const EmptyTableRow = ({
  colSpan,
  text,
}) => (
  <tr className="bg-card">
    <td
      colSpan={colSpan}
          data-budget-span={colSpan}
      className="px-4 py-10 text-center text-[14px] text-muted-foreground"
    >
      {text}
    </td>
  </tr>
);

const BudgetManagementTab = ({ reportingPeriods }) => {
  // The dashboard remounts when the authenticated workspace changes.
  const workspace = useOrganization();
  const scope = createWorkspaceScope(workspace);
  const now = new Date();
  const today = todayDate(now);
  const currentMonth = reportingMonthForDate(today,reportingPeriods);

  const [viewType, setViewType] =
    useState('yearly');

  const [budgetList, setBudgetList] =
    useState([]);
  const [assessmentCharges, setAssessmentCharges] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [loadedKey, setLoadedKey] = useState("");
  const requestId = useRef(0);

  const [
    yearLedgerEntries,
    setYearLedgerEntries,
  ] = useState([]);

  const [
    monthLedgerEntries,
    setMonthLedgerEntries,
  ] = useState([]);

  const [
    hasLoadedOnce,
    setHasLoadedOnce,
  ] = useState(false);

  const [
    isRefreshing,
    setIsRefreshing,
  ] = useState(false);

  const [
    displayMotionKey,
    setDisplayMotionKey,
  ] = useState(0);

  const [
    pendingDeleteItem,
    setPendingDeleteItem,
  ] = useState(null);

  const [isDeleting, setIsDeleting] =
    useState(false);

  const [selectedYear, setSelectedYear] =
    useState(currentMonth.year);

  const [
    selectedMonth,
    setSelectedMonth,
  ] = useState(currentMonth.monthIndex);

  const [
    selectedMonthYear,
    setSelectedMonthYear,
  ] = useState(currentMonth.year);

  const yearRange = throughToday(reportingMonths(selectedYear,0,12,reportingPeriods),today);
  const monthRange = throughToday(reportingMonths(selectedMonthYear,selectedMonth,1,reportingPeriods),today);
  const visibleRange = viewType === 'yearly' ? yearRange : monthRange;
  const loadKey = [workspace.organizationId, viewType, selectedYear,
    selectedMonth, selectedMonthYear].join(":");
  const budgetReady = loadedKey === loadKey && !isRefreshing && !loadError;

  useEffect(() => {
    loadBudgetData();
    // Ignore late reads from a previous reporting period or workspace.
    return () => { requestId.current++; };
  }, [loadKey]);

  const navigatePrev = () => {
    setDisplayMotionKey(
      (previous) => previous + 1
    );

    if (viewType === 'yearly') {
      setSelectedYear(
        (year) => year - 1
      );

      return;
    }

    if (selectedMonth === 0) {
      setSelectedMonth(11);

      setSelectedMonthYear(
        (year) => year - 1
      );

      return;
    }

    setSelectedMonth(
      (month) => month - 1
    );
  };

  const navigateNext = () => {
    setDisplayMotionKey(
      (previous) => previous + 1
    );

    if (viewType === 'yearly') {
      setSelectedYear(
        (year) => year + 1
      );

      return;
    }

    if (selectedMonth === 11) {
      setSelectedMonth(0);

      setSelectedMonthYear(
        (year) => year + 1
      );

      return;
    }

    setSelectedMonth(
      (month) => month + 1
    );
  };

  const loadBudgetData = async () => {
    const request = ++requestId.current;
    setIsRefreshing(true);
    setLoadError("");

    try {
      const targetYear = String(
        viewType === 'yearly'
          ? selectedYear
          : selectedMonthYear
      );

      const [
        budgetSnapshot,
        ledgerSnapshot,
        chargeSnapshot,
      ] = await Promise.all([
        getDocsFromServer(
          scope.collection('budget-items')
        ),

        getDocsFromServer(
          scope.collection('unified_ledger')
        ),
        getDocsFromServer(scope.collection('assessment_charges')),
      ]);
      if (request !== requestId.current) return;

      const normalizedBudgetItems =
        budgetSnapshot.docs
          .map(normalizeBudgetItem)
          .filter(
            (item) =>
              String(item.year) ===
              targetYear
          )
          .sort((a, b) => {
            const categoryCompare =
              String(
                a.itemCategory || ''
              ).localeCompare(
                String(
                  b.itemCategory || ''
                )
              );

            if (categoryCompare !== 0) {
              return categoryCompare;
            }

            const aTimestamp =
              a.timestamp
                ? new Date(
                    a.timestamp
                  ).getTime()
                : 0;

            const bTimestamp =
              b.timestamp
                ? new Date(
                    b.timestamp
                  ).getTime()
                : 0;

            if (
              aTimestamp !== bTimestamp
            ) {
              return (
                bTimestamp - aTimestamp
              );
            }

            return String(
              a.type || ''
            ).localeCompare(
              String(b.type || '')
            );
          });

      // Assessment payments are real cash movements but not new expenditure.
      // Use server reads so a partial cached collection cannot omit charges.
      const {cashLedger, charges} = budgetAssessmentInputs(
        chargeSnapshot.docs.map(doc => ({...doc.data(), id: doc.id})),
        ledgerSnapshot.docs.map(doc => ({...unwrapRecord(doc.data()), id: doc.id}))
      );
      const normalizedAllLedgerEntries = cashLedger.map(row =>
        normalizeLedgerEntry({id: row.id, data: () => row})
      );
      setAssessmentCharges(charges);

      if (reportingPeriods.monthStartsOn !== 1 && normalizedAllLedgerEntries.some(entry => entry.amount !== 0 && !dateKey(entry.date))) {
        throw new Error("Some ledger entries have no valid transaction date. Correct those dates before using a custom reporting month.");
      }
      const targetRange = throughToday(reportingMonths(Number(targetYear),0,12,reportingPeriods),today);
      const normalizedYearLedgerEntries = normalizedAllLedgerEntries.filter(entry =>
        targetRange.start <= targetRange.end && ledgerInRange(entry,targetRange,reportingPeriods));
      const normalizedMonthLedgerEntries = normalizedAllLedgerEntries.filter(entry =>
        monthRange.start <= monthRange.end && ledgerInRange(entry,monthRange,reportingPeriods));

      setBudgetList(
        normalizedBudgetItems
      );

      setYearLedgerEntries(
        normalizedYearLedgerEntries
      );

      setMonthLedgerEntries(
        normalizedMonthLedgerEntries
      );

      setLoadedKey(loadKey);
      setHasLoadedOnce(true);
    } catch (error) {
      if (request !== requestId.current) return;
      console.error(
        'Error loading budget data:',
        error
      );

      setLoadError(error.message || "Unable to load budget data.");
    } finally {
      if (request === requestId.current) setIsRefreshing(false);
    }
  };

  const handleDeleteItem = (item) => {
    if (!workspace.can("budget.manage") || item.assessmentOnly) return;
    setPendingDeleteItem(item);
  };

  const confirmDeleteItem = async () => {
    if (!workspace.can("budget.manage")) return;
    if (!pendingDeleteItem) {
      return;
    }

    const itemToDelete =
      pendingDeleteItem;

    const previousBudgetList =
      budgetList;

    setIsDeleting(true);

    setBudgetList(
      (previous) =>
        previous.filter(
          (item) =>
            item.id !==
            itemToDelete.id
        )
    );

    setPendingDeleteItem(null);

    try {
      await deleteDoc(
        scope.doc('budget-items', itemToDelete.id)
      );
    } catch (error) {
      console.error(
        'Error deleting budget item:',
        error
      );

      setBudgetList(
        previousBudgetList
      );
    } finally {
      setIsDeleting(false);
    }
  };

  // Hiding action cells alone leaves their colgroup track and spanning rows
  // in the table layout. Adjust both for printing, then restore the dashboard.
  useEffect(() => {
    const preparePrint = () => {
      document.querySelectorAll('.budget-print-root td[data-budget-span]').forEach((cell) => {
        cell.colSpan = Number(cell.dataset.budgetSpan) - 1;
      });
    };
    const restorePrint = () => {
      document.querySelectorAll('.budget-print-root td[data-budget-span]').forEach((cell) => {
        cell.colSpan = Number(cell.dataset.budgetSpan);
      });
    };
    window.addEventListener('beforeprint', preparePrint);
    window.addEventListener('afterprint', restorePrint);
    return () => {
      window.removeEventListener('beforeprint', preparePrint);
      window.removeEventListener('afterprint', restorePrint);
      restorePrint();
    };
  }, []);

  const handlePrint = () => {
    if (!budgetReady) return;
    const period = formatReportingRange(visibleRange);
    printWithTitle(exportTitle(workspace, 'Budget', period));
  };

  const selectedMonthName =
    MONTHS[selectedMonth];

  const yearlyBudgetItems = useMemo(
    () =>
      budgetList.filter(
        (item) =>
          item.budgetFor === 'year'
      ),
    [budgetList]
  );

  const monthlyOverrideItems =
    useMemo(
      () =>
        budgetList.filter(
          (item) =>
            item.budgetFor ===
              'month' &&
            item.year ===
              String(
                selectedMonthYear
              ) &&
            item.month ===
              selectedMonthName
        ),
      [
        budgetList,
        selectedMonthName,
        selectedMonthYear,
      ]
    );

  const incomeItems = useMemo(
    () =>
      sortItems(
        yearlyBudgetItems.filter(
          (item) =>
            item.categoryType ===
            'income'
        )
      ),
    [yearlyBudgetItems]
  );

  const expenseItems = useMemo(
    () =>
      sortItems(
        yearlyBudgetItems.filter(
          (item) =>
            item.categoryType ===
            'expense'
        )
      ),
    [yearlyBudgetItems]
  );

  const yearlyIncomeRows = useMemo(
    () =>
      incomeItems.map((item) => ({
        ...item,

        actualYtd:
          getLedgerActualForItem(
            item,
            yearLedgerEntries
          ),
      })),
    [
      incomeItems,
      yearLedgerEntries,
    ]
  );

  const yearlyExpenseRows = useMemo(
    () => sortItems(applyAssessmentBudgetActuals(
      expenseItems.map(item => ({
        ...item,
        actualYtd: getLedgerActualForItem(item, yearLedgerEntries),
      })),
      assessmentCharges.filter(charge =>
        containsDate(yearRange,charge.incurredDate))
    )),
    [expenseItems, yearLedgerEntries, assessmentCharges, selectedYear]
  );

  const totalIncome = useMemo(
    () =>
      yearlyIncomeRows.reduce(
        (sum, item) =>
          sum +
          (item.proposedAmount || 0),
        0
      ),
    [yearlyIncomeRows]
  );

  const totalExpense = useMemo(
    () =>
      yearlyExpenseRows.reduce(
        (sum, item) =>
          sum +
          (item.proposedAmount || 0),
        0
      ),
    [yearlyExpenseRows]
  );

  const projectedSurplus =
    totalIncome - totalExpense;

  const buildMonthlyRows = (
    categoryType
  ) => {
    const applicableYearItems =
      yearlyBudgetItems.filter(
        (item) =>
          item.categoryType ===
            categoryType &&
          occursInMonth(
            item,
            selectedMonthName
          )
      );

    const applicableOverrideItems =
      monthlyOverrideItems.filter(
        (item) =>
          item.categoryType ===
          categoryType
      );

    const rowsByKey = new Map();

    applicableYearItems.forEach(
      (item) => {
        const projection =
          deriveMonthlyProjection(
            item,
            selectedMonthName
          );

        const actual =
          getLedgerActualForItem(
            item,
            monthLedgerEntries
          );

        rowsByKey.set(
          item.itemKey || item.id,
          {
            ...item,
            projection,
            actual,

            variance:
              categoryType === 'income'
                ? actual - projection
                : projection - actual,
          }
        );
      }
    );

    applicableOverrideItems.forEach(
      (override) => {
        const key =
          override.itemKey ||
          override.id;

        const actual =
          getLedgerActualForItem(
            override,
            monthLedgerEntries
          );

        const projection =
          Number(
            override.monthlyOverrideValue
          ) ||
          Number(
            override.monthlyAmount
          ) ||
          Number(
            override.budgetAmount
          ) ||
          0;

        const existing =
          rowsByKey.get(key);

        rowsByKey.set(key, {
          ...(existing || override),
          ...override,
          projection,
          actual,

          variance:
            categoryType === 'income'
              ? actual - projection
              : projection - actual,
        });
      }
    );

    return sortItems(
      Array.from(
        rowsByKey.values()
      )
    );
  };

  const monthlyIncomeRows = useMemo(
    () =>
      buildMonthlyRows('income'),
    [
      yearlyBudgetItems,
      monthlyOverrideItems,
      monthLedgerEntries,
      selectedMonthName,
    ]
  );

  const monthlyExpenseRows = useMemo(
    () => sortItems(applyAssessmentBudgetActuals(
      buildMonthlyRows('expense'),
      assessmentCharges.filter(charge =>
        containsDate(monthRange,charge.incurredDate)),
      true
    )),
    [yearlyBudgetItems, monthlyOverrideItems, monthLedgerEntries,
      selectedMonthName, selectedMonthYear, selectedMonth, assessmentCharges]
  );

  const monthlyProjectionTotal =
    useMemo(
      () =>
        monthlyIncomeRows.reduce(
          (sum, item) =>
            sum + item.projection,
          0
        ),
      [monthlyIncomeRows]
    );

  const monthlyEarningsTotal =
    useMemo(
      () =>
        monthlyIncomeRows.reduce(
          (sum, item) =>
            sum + item.actual,
          0
        ),
      [monthlyIncomeRows]
    );

  const monthlyVarianceTotal =
    monthlyEarningsTotal -
    monthlyProjectionTotal;

  const actualYear =
    selectedYear - 1;

  const proposedYear =
    selectedYear;

  const monthLabel = new Date(
    selectedMonthYear,
    selectedMonth
  ).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  /*
   * The column header is intentionally the strongest sage surface
   * inside the table. Category rows below it use the card surface.
   */
  const thCls =
    'px-4 py-2.5 font-semibold border-r border-border last:border-r-0 bg-secondary text-secondary-foreground text-[11px] uppercase tracking-[0.04em]';

  const tdCls =
    'px-4 py-3 border-r border-border last:border-r-0 align-top text-sm';

  const YearlyTable = ({
    items,
    title,
    accent,
    isLoading,
  }) => {
    const isIncome =
      accent === 'income';

    const accentDot =
      isIncome
        ? 'bg-success'
        : 'bg-destructive';

    const accentText =
      isIncome
        ? 'text-success'
        : 'text-destructive';

    const totalProjected =
      items.reduce(
        (sum, item) =>
          sum +
          (item.proposedAmount || 0),
        0
      );

    const totalActual =
      items.reduce(
        (sum, item) =>
          sum +
          (item.actualYtd || 0),
        0
      );

    const groupedItems =
      groupByParentCategory(items);

    return (
      <div className="surface-card overflow-hidden budget-table-card">
        {/* Income / Expense section title */}
        <div className="bg-card border-b border-border px-5 py-3.5 flex items-center gap-2.5">
          <span
            className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${accentDot}`}
          />

          <h3
            className={`text-[14px] font-semibold ${accentText}`}
          >
            {title}
          </h3>

          <span className="ml-auto text-[12px] font-medium text-muted-foreground no-print">
            {items.length}{' '}
            {items.length === 1
              ? 'item'
              : 'items'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table
            className="w-full text-sm min-w-[1220px]"
            style={{
              tableLayout: 'fixed',
            }}
          >
            <colgroup>
              <col style={{ width: '16%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '17%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '8%' }} />
              <col className="budget-action-col" style={{ width: '6%' }} />
            </colgroup>

            <thead>
              <tr className="border-b border-border">
                <th className={`${thCls} text-left`}>
                  Budget Item
                </th>

                <th className={`${thCls} text-center`}>
                  {actualYear} Actual
                </th>

                <th className={`${thCls} text-center`}>
                  {proposedYear} Proposed
                </th>

                <th className={`${thCls} text-center`}>
                  {proposedYear} Actual
                </th>

                <th className={`${thCls} text-left`}>
                  Driver / Reason
                </th>

                <th className={`${thCls} text-left`}>
                  Budget Type
                </th>

                <th className={`${thCls} text-left`}>
                  Approved By
                </th>

                <th className={`${thCls} text-left`}>
                  Occurs In
                </th>

                <th
                  className={`${thCls} text-left no-print`}
                >
                  Action
                </th>
              </tr>
            </thead>

            <tbody>
              {items.length === 0 ? (
                <EmptyTableRow
                  colSpan={9}
                  text={
                    isLoading &&
                    !hasLoadedOnce
                      ? 'Loading budget items...'
                      : 'No budget items found for this period.'
                  }
                />
              ) : (
                Object.entries(
                  groupedItems
                ).map(
                  ([
                    parentCategory,
                    categoryItems,
                  ]) => (
                    <FragmentSection
                      key={parentCategory}
                      categoryLabel={
                        parentCategory
                      }
                      colSpan={9}
                      accent={accent}
                      rows={categoryItems.map(
                        (item) => (
                          <tr
                            key={item.id}
                            className="budget-row bg-card border-b border-border last:border-b-0 hover:bg-muted/40 transition-colors"
                          >
                            {/*
                             * Budget items are slightly indented so
                             * their parent/child relationship with the
                             * category heading is immediately visible.
                             */}
                            <td
                              className={`${tdCls} pl-7 font-medium text-foreground`}
                            >
                              {item.type}
                              {item.assessmentLabels?.length > 0 && <p className="text-xs text-muted-foreground mt-1">{item.assessmentLabels.join(", ")}</p>}
                            </td>

                            <td
                              className={`${tdCls} text-center text-muted-foreground tabular-nums`}
                            >
                              {item.assessmentOnly ? "—" : formatCurrency(item.previousYearActual)}
                            </td>

                            <td
                              className={`${tdCls} text-center font-medium text-foreground tabular-nums`}
                            >
                              {formatCurrency(
                                item.proposedAmount
                              )}
                            </td>

                            <td
                              className={`${tdCls} text-center font-medium text-foreground tabular-nums`}
                            >
                              {formatCurrency(
                                item.actualYtd
                              )}
                            </td>

                            <td
                              className={`${tdCls} text-muted-foreground text-xs leading-relaxed`}
                            >
                              {getReasonLabel(
                                item
                              )}
                            </td>

                            <td
                              className={`${tdCls} text-muted-foreground text-xs`}
                            >
                              {item.budgetType
                                ? toTitleCase(
                                    item.budgetType
                                  )
                                : '—'}
                            </td>

                            <td
                              className={`${tdCls} text-muted-foreground text-xs`}
                            >
                              {item.approvedBy ||
                                '—'}
                            </td>

                            <td
                              className={`${tdCls} text-muted-foreground text-xs`}
                            >
                              {getOccursInLabel(
                                item
                              )}
                            </td>

                            <td
                              className={`${tdCls} no-print`}
                            >
                              <div className="flex items-center justify-center">
                                {item.assessmentOnly ? "—" : <button
                                  disabled={!workspace.can("budget.manage")}
                                  onClick={() =>
                                    handleDeleteItem(
                                      item
                                    )
                                  }
                                  className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive-soft rounded-md transition-colors"
                                  title="Delete"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>}
                              </div>
                            </td>
                          </tr>
                        )
                      )}
                    />
                  )
                )
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-4 bg-muted/40 border-t border-border grid grid-cols-1 sm:grid-cols-4 gap-4 items-center">
          <p className={`font-semibold ${accentText}`}>Total {isIncome ? "Income" : "Expenses"}</p>
          {[["Projected", totalProjected], ["Actual", totalActual], ["Variance", (isIncome ? totalActual - totalProjected : totalProjected - totalActual)]].map(([label, value]) => (
            <div key={label} className="sm:text-right">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className={`font-semibold tabular-nums ${label === "Variance" ? value > 0 ? "text-success" : value < 0 ? "text-destructive" : "text-muted-foreground" : accentText}`}>{label === "Variance" && value !== 0 ? value > 0 ? "+" : "−" : ""}{formatCurrency(Math.abs(value))}</p>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const MonthlyTable = ({
    rows,
    title,
    actualLabel,
    accent,
    isLoading,
  }) => {
    const isIncome =
      accent === 'income';

    const accentDot =
      isIncome
        ? 'bg-success'
        : 'bg-destructive';

    const accentText =
      isIncome
        ? 'text-success'
        : 'text-destructive';

    const projTotal =
      rows.reduce(
        (sum, row) =>
          sum + row.projection,
        0
      );

    const actualTotal =
      rows.reduce(
        (sum, row) =>
          sum + row.actual,
        0
      );

    const varTotal =
      isIncome
        ? actualTotal - projTotal
        : projTotal - actualTotal;

    const groupedRows =
      groupByParentCategory(rows);

    return (
      <div className="surface-card overflow-hidden budget-table-card">
        <div className="bg-card border-b border-border px-5 py-3.5 flex items-center gap-2.5">
          <span
            className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${accentDot}`}
          />

          <h3
            className={`text-[14px] font-semibold ${accentText}`}
          >
            {title}
          </h3>

          <span className="ml-auto text-[12px] font-medium text-muted-foreground no-print">
            {rows.length}{' '}
            {rows.length === 1
              ? 'item'
              : 'items'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table
            className="w-full text-sm min-w-[800px]"
            style={{
              tableLayout: 'fixed',
            }}
          >
            <colgroup>
              <col style={{ width: '28%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '20%' }} />
              <col className="budget-action-col" style={{ width: '12%' }} />
            </colgroup>

            <thead>
              <tr className="border-b border-border">
                <th className={`${thCls} text-left`}>
                  Budget Item
                </th>

                <th className={`${thCls} text-center`}>
                  Projection
                </th>

                <th className={`${thCls} text-center`}>
                  {actualLabel}
                </th>

                <th className={`${thCls} text-center`}>
                  Variance
                </th>

                <th
                  className={`${thCls} text-center no-print`}
                >
                  Action
                </th>
              </tr>
            </thead>

            <tbody>
              {rows.length === 0 ? (
                <EmptyTableRow
                  colSpan={5}
                  text={
                    isLoading &&
                    !hasLoadedOnce
                      ? 'Loading budget items...'
                      : 'No budget items found for this period.'
                  }
                />
              ) : (
                Object.entries(
                  groupedRows
                ).map(
                  ([
                    parentCategory,
                    categoryItems,
                  ]) => (
                    <FragmentSection
                      key={parentCategory}
                      categoryLabel={
                        parentCategory
                      }
                      colSpan={5}
                      accent={accent}
                      rows={categoryItems.map(
                        (item) => {
                          const surplus =
                            item.variance >= 0;

                          return (
                            <tr
                              key={item.id}
                              className="budget-row bg-card border-b border-border last:border-b-0 hover:bg-muted/40 transition-colors"
                            >
                              <td
                                className={`${tdCls} pl-7 font-medium text-foreground`}
                              >
                                {item.type}
                                {item.assessmentLabels?.length > 0 && <p className="text-xs text-muted-foreground mt-1">{item.assessmentLabels.join(", ")}</p>}
                                {item.assessmentOnly && <p className="text-xs text-muted-foreground mt-1">{item.reason}</p>}
                              </td>

                              <td
                                className={`${tdCls} text-center text-muted-foreground tabular-nums`}
                              >
                                {formatCurrency(
                                  item.projection
                                )}
                              </td>

                              <td
                                className={`${tdCls} text-center text-foreground font-medium tabular-nums`}
                              >
                                {formatCurrency(
                                  item.actual
                                )}
                              </td>

                              <td
                                className={`${tdCls} text-center`}
                              >
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium tabular-nums ${
                                    surplus
                                      ? 'bg-success-soft text-success'
                                      : 'bg-destructive-soft text-destructive'
                                  }`}
                                >
                                  {surplus
                                    ? '+'
                                    : '-'}{' '}
                                  {formatCurrency(
                                    Math.abs(
                                      item.variance
                                    )
                                  )}
                                </span>
                              </td>

                              <td
                                className={`${tdCls} no-print`}
                              >
                                <div className="flex items-center justify-center">
                                  {item.assessmentOnly ? "—" : <button
                                    disabled={!workspace.can("budget.manage")}
                                  onClick={() =>
                                      handleDeleteItem(
                                        item
                                      )
                                    }
                                    className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive-soft rounded-md transition-colors"
                                    title="Delete"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>}
                                </div>
                              </td>
                            </tr>
                          );
                        }
                      )}
                    />
                  )
                )
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-4 bg-muted/40 border-t border-border grid grid-cols-1 sm:grid-cols-4 gap-4 items-center">
          <p className={`font-semibold ${accentText}`}>Total</p>
          {[["Projected", projTotal], ["Actual", actualTotal], ["Variance", varTotal]].map(([label, value]) => (
            <div key={label} className="sm:text-right">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className={`font-semibold tabular-nums ${label === "Variance" ? value > 0 ? "text-success" : value < 0 ? "text-destructive" : "text-muted-foreground" : accentText}`}>{label === "Variance" && value !== 0 ? value > 0 ? "+" : "−" : ""}{formatCurrency(Math.abs(value))}</p>
            </div>
          ))}
        </div>
      </div>
    );
  };

  /*
   * Summary cards use semantic icon accents and a featured balance surface.
   */
  const yearlyStatCards = [
    {
      label:
        'Total Income Budget',

      value:
        formatCurrency(
          totalIncome
        ),

      icon: (
        <TrendingUp
          size={17}
          strokeWidth={1.8}
        />
      ),

      note:
        `Projected income for ${selectedYear}`,
    },

    {
      label:
        'Total Expense Budget',

      value:
        formatCurrency(
          totalExpense
        ),

      icon: (
        <TrendingDown
          size={17}
          strokeWidth={1.8}
        />
      ),

      note:
        `Projected expenses for ${selectedYear}`,
    },

    {
      label:
        'Projected Surplus',

      value: `${
        projectedSurplus >= 0
          ? '+'
          : '-'
      }${formatCurrency(
        Math.abs(projectedSurplus)
      )}`,

      icon: (
        <Scale
          size={17}
          strokeWidth={1.8}
        />
      ),

      note:
        'Income minus Expenses',
    },
  ];

  const monthlyStatCards = [
    {
      label:
        'Monthly Projection',

      value:
        formatCurrency(
          monthlyProjectionTotal
        ),

      icon: (
        <Scale
          size={17}
          strokeWidth={1.8}
        />
      ),

      note:
        `Expected income for ${monthLabel}`,
    },

    {
      label:
        'Actual Earnings',

      value:
        formatCurrency(
          monthlyEarningsTotal
        ),

      icon: (
        <TrendingUp
          size={17}
          strokeWidth={1.8}
        />
      ),

      note:
        `Total earnings recorded in ${monthLabel}`,
    },

    {
      label:
        monthlyVarianceTotal >= 0
          ? 'Surplus'
          : 'Deficit',

      value:
        formatCurrency(
          Math.abs(
            monthlyVarianceTotal
          )
        ),

      icon: (
        <TrendingDown
          size={17}
          strokeWidth={1.8}
        />
      ),

      note:
        'Earnings vs Projection',
    },
  ];

  const statCards =
    viewType === 'yearly'
      ? yearlyStatCards
      : monthlyStatCards;

  const displayLabel =
    viewType === 'yearly'
      ? selectedYear
      : monthLabel;

  return (
    <>
      <style>{`
        @page {
          size: auto;
          margin: 12mm;
        }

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

        .budget-report-brand { display: none; }
        @media print {
          @page { size: A4 landscape; margin: 0; }
          html, body { height: auto !important; overflow: visible !important; background: white !important; }
          body *:not(.budget-print-root):not(.budget-print-root *):not(:has(.budget-print-root)) { display: none !important; }
          body *:has(.budget-print-root) { display: block !important; position: static !important; width: auto !important; max-width: none !important; height: auto !important; max-height: none !important; overflow: visible !important; margin: 0 !important; padding: 0 !important; transform: none !important; }
          .budget-print-root { padding: 10mm !important; background: white !important; }
          .budget-print-root, .budget-print-root * { print-color-adjust: exact; -webkit-print-color-adjust: exact; animation: none !important; transition: none !important; }
          .budget-print-root .no-print { display: none !important; }
          /* Remove the action track itself, not just its visible cells. Let the
             remaining columns expand to the full printable table width. */
          .budget-print-root col.budget-action-col { display: none !important; width: 0 !important; }
          .budget-print-root .budget-stat-grid > div { padding: 12px !important; }

          .budget-report-brand { display: flex !important; align-items: center; gap: 16px; border-bottom: 1px solid #dce5e3; padding-bottom: 12px; break-inside: avoid; }
          .budget-print-root .overflow-x-auto { overflow: visible !important; }
          .budget-print-root table { width: 100% !important; min-width: 0 !important; font-size: 9pt !important; }
          .budget-print-root th, .budget-print-root td { padding: 5px !important; overflow-wrap: anywhere; }
          .budget-print-root thead { display: table-header-group; }
          .budget-print-root tr { break-inside: avoid; }
          .budget-print-root h2, .budget-print-root h3 { break-after: avoid; }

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

      <div className="budget-print-root space-y-6 animate-page-enter">
        {/* Print the same dashboard content rather than recalculating budget figures in a second template. */}
        <div className="budget-report-brand">
          {workspace.logoUrl && <img src={workspace.logoUrl} alt="Parish logo" className="h-16 w-16 object-contain" onError={e => { e.currentTarget.hidden = true; }} />}
          <div><h1 className="text-xl font-bold text-primary">{workspace.organization?.name || 'Parish'}</h1><p className="text-sm text-muted-foreground">Budget report · Amounts in GHS</p><p className="text-sm text-muted-foreground">{formatReportingRange(visibleRange)}</p></div>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <p className="eyebrow text-primary mb-2">Financial planning</p>
            <h2 className="page-heading">
              Budget Management
            </h2>

            <p className="mt-2 page-description">
              {viewType === 'yearly'
                ? `${selectedYear} Annual Budget — income and expense projections`
                : `${monthLabel} — monthly performance vs projection`}
            </p>
            <p className="text-sm text-muted-foreground mt-1">Actuals: {formatReportingRange(visibleRange)}</p>
          </div>

          <button
            onClick={handlePrint}
            disabled={!budgetReady}
            className="disabled:opacity-50 no-print inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl font-medium text-[14px] transition-colors self-start shrink-0"
          >
            <Printer
              size={15}
              strokeWidth={1.8}
            />

            Print Report
          </button>
        </div>

        <div className="no-print surface-card p-3 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="inline-flex rounded-xl border border-border bg-card p-1 gap-1 self-start">
            {[
              'yearly',
              'monthly',
            ].map((value) => (
              <button
                key={value}
                onClick={() =>
                  setViewType(value)
                }
                className={`px-4 py-2 rounded-lg text-[14px] font-medium transition-all duration-200 ${
                  viewType === value
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-accent'
                }`}
              >
                {value === 'yearly'
                  ? 'Yearly View'
                  : 'Monthly View'}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-2">
            <button
              onClick={navigatePrev}
              className="px-3 py-2 rounded-lg border border-border bg-card text-[14px] font-medium text-secondary-foreground hover:bg-accent transition-colors"
            >
              Prev
            </button>

            <span
              key={`${viewType}-${displayLabel}-${displayMotionKey}`}
              className="date-label-enter text-[14px] font-semibold text-foreground min-w-[130px] text-center"
            >
              {displayLabel}
            </span>

            <button
              onClick={navigateNext}
              className="px-3 py-2 rounded-lg border border-border bg-card text-[14px] font-medium text-secondary-foreground hover:bg-accent transition-colors"
            >
              Next
            </button>
          </div>

          {isRefreshing && (
            <span className="no-print text-[12px] text-muted-foreground">
              Updating...
            </span>
          )}
        </div>

        {loadError ? <div role="alert" className="surface-card p-5 space-y-2">
          <p className="text-destructive font-medium">Unable to prepare the budget report.</p>
          <p className="text-sm text-muted-foreground">{loadError}</p>
          <button className="no-print text-sm text-primary underline" onClick={loadBudgetData}>Try again</button>
        </div> : !budgetReady ? <p className="surface-card p-5 text-sm text-muted-foreground">Loading budget records...</p> : <div>
          {assessmentCharges.some(charge => viewType === 'yearly'
            ? containsDate(yearRange,charge.incurredDate)
            : containsDate(monthRange,charge.incurredDate)) &&
            <p className="text-xs text-muted-foreground mb-4">Assessment actuals include posted charges, not settlement payments. Unbudgeted assessments have a zero projection.</p>}
          <div className="budget-stat-grid budget-keep grid grid-cols-1 sm:grid-cols-3 gap-4">
            {statCards.map(
              ({
                label,
                value,
                icon,
                note,
              }, index) => (
                <div
                  key={label}
                  style={{ '--delay': `${index * 60}ms` }}
                  className={`p-5 min-w-0 animate-card-enter ${index === 2 ? 'balance-card budget-featured' : 'surface-card'}`}
                >
                  <div className={`no-print icon-container mb-4 ${index === 2 ? 'bg-white/15 text-white' : index === 1 && viewType === 'yearly' ? 'bg-destructive-soft text-destructive' : 'bg-success-soft text-success'}`}>
                    {icon}
                  </div>

                  <p className={`eyebrow ${index === 2 ? 'text-white/80' : ''}`}>
                    {label}
                  </p>

                  <p className={`financial-value text-xl lg:text-2xl break-words mt-1.5 ${index === 2 ? 'text-white' : 'text-foreground'}`}>
                    {value}
                  </p>

                  <p className={`text-xs mt-1.5 leading-snug ${index === 2 ? 'text-white/80' : 'text-muted-foreground'}`}>
                    {note}
                  </p>
                </div>
              )
            )}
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
        </div>}
      </div>

      <DeleteConfirmModal
        item={pendingDeleteItem}
        isDeleting={isDeleting}
        onCancel={() => {
          if (!isDeleting) {
            setPendingDeleteItem(null);
          }
        }}
        onConfirm={confirmDeleteItem}
      />
    </>
  );
};

export default function BudgetManagement() {
  return <ReportingPeriodsGate>{reportingPeriods => <BudgetManagementTab reportingPeriods={reportingPeriods}/>}</ReportingPeriodsGate>;
}