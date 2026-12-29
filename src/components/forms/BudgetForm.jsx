import { formatCurrency } from "../../Lib/displayFormats";
import { useOrganization } from "../../firebase/organizationContext";
import { createWorkspaceScope } from "../../Lib/firestoreScope";
import { useEffect, useMemo, useState } from 'react';
import { addDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { ArrowLeft, CalendarDays, CheckCircle2, ChevronDown, PiggyBank, TrendingUp } from 'lucide-react';
import FormField from './FormField';
import { initializeAccounts, subscribeToAccounts, getAccountOptions, createCategory, createItem } from '../../Lib/accountService';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const YEAR_OPTIONS = Array.from({ length: 41 }, (_, i) => String(2000 + i));
const ADD_NEW_ITEM_VALUE = '__add_new_item__';

const getMonthNameFromDate = (dateString) => {
  if (!dateString) return '';
  const parsed = new Date(dateString);
  if (Number.isNaN(parsed.getTime())) return '';
  return MONTHS[parsed.getMonth()] || '';
};

const getOccurrenceMonths = (itemSetup) => {
  if (itemSetup.whenType === 'full-year') {
    return [...MONTHS];
  }

  if (itemSetup.whenType === 'single-month') {
    return itemSetup.singleMonth ? [itemSetup.singleMonth] : [];
  }

  if (itemSetup.whenType === 'multiple-months') {
    return [...itemSetup.multipleMonths].sort(
      (a, b) => MONTHS.indexOf(a) - MONTHS.indexOf(b)
    );
  }

  if (itemSetup.whenType === 'specific-date') {
    const month = getMonthNameFromDate(itemSetup.specificDate);
    return month ? [month] : [];
  }

  return [];
};

const buildEvenSpreadMap = (months, totalAmount) => {
  if (!months.length) return {};

  const totalCents = Math.round((Number(totalAmount) || 0) * 100);
  const baseCents = Math.floor(totalCents / months.length);
  const remainder = totalCents - baseCents * months.length;

  return months.reduce((acc, month, index) => {
    const cents = index === months.length - 1 ? baseCents + remainder : baseCents;
    acc[month] = cents / 100;
    return acc;
  }, {});
};

const buildMonthlyProjectionMap = (months, totalAmount, spreadMethod) => {
  if (!months.length) return {};

  if (spreadMethod === 'custom-values') {
    return months.reduce((acc, month) => {
      acc[month] = 0;
      return acc;
    }, {});
  }

  return buildEvenSpreadMap(months, totalAmount);
};

export default function BudgetForm({ onBack }) {
  const workspace = useOrganization();
  // The dashboard remounts forms when the authorized workspace changes.
  // Use that workspace for every reference, including related transaction records.
  const scope = createWorkspaceScope(workspace);

  const currentYear = String(new Date().getFullYear());

  const [accounts, setAccounts] = useState({ categories: [], items: [] });
  const [accountsReady, setAccountsReady] = useState(false);
  const [accountsError, setAccountsError] = useState('');
  const [retryAccounts, setRetryAccounts] = useState(0);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [categoryError, setCategoryError] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedItemCategory, setSelectedItemCategory] = useState('');
  const [selectedType, setSelectedType] = useState('');
  const [customItemLabel, setCustomItemLabel] = useState('');
  const [previousPeriodActual, setPreviousPeriodActual] = useState(0);
  const [hasPreviousPeriodRecord, setHasPreviousPeriodRecord] = useState(false);
  const [loadingPreviousPeriod, setLoadingPreviousPeriod] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [periodData, setPeriodData] = useState({
    budgetFor: 'year',
    month: MONTHS[new Date().getMonth()],
    year: currentYear,
  });

  const [itemSetup, setItemSetup] = useState({
    itemNature: 'fixed',
    whenType: 'full-year',
    singleMonth: MONTHS[new Date().getMonth()],
    multipleMonths: [],
    specificDate: '',
    spreadMethod: 'evenly',
  });

  const [formData, setFormData] = useState({
    valueMethod: 'manual',
    budgetInput: '',
    reason: '',
    approvedBy: 'Finance Committee',
  });

  // Initialise defaults and subscribe to the shared accounting configuration.
  useEffect(() => {
    let active = true;
    let unsubscribe;
    setAccountsReady(false);
    setAccountsError('');
    const fail = (error) => {
      if (!active) return;
      setAccountsReady(false);
      setAccountsError(error.message || 'Unable to load accounting configuration.');
    };
    initializeAccounts(workspace).then(() => {
      if (!active) return;
      unsubscribe = subscribeToAccounts(workspace, (data) => {
        if (!active) return;
        setAccounts(data);
        setAccountsReady(true);
        setAccountsError('');
      }, fail);
    }).catch(fail);
    return () => { active = false; unsubscribe?.(); };
  }, [retryAccounts]);

  const budgetItems = useMemo(() => getAccountOptions(accounts, periodData.year), [accounts, periodData.year]);
  const categoryDefinition = accounts.categories.find(category =>
    category.isActive && category.type === selectedCategory && category.name === selectedItemCategory
  );

  const handleCreateCategory = async () => {
    if (!newCategoryName.trim() || savingCategory || !accountsReady) return;
    setSavingCategory(true);
    setCategoryError('');
    try {
      const name = newCategoryName.trim();
      await createCategory(workspace, { name, type: selectedCategory });
      setSelectedItemCategory(name);
      setSelectedType('');
      setCustomItemLabel('');
      setNewCategoryName('');
      setShowNewCategory(false);
      setErrorMsg('');
    } catch (error) {
      setCategoryError(error.message || 'Unable to create category.');
    } finally {
      setSavingCategory(false);
    }
  };

  const selectedCategories = useMemo(() => {
    if (!selectedCategory) {
      return [];
    }

    return Object.keys(budgetItems[selectedCategory] || {});
  }, [budgetItems, selectedCategory]);

  const selectedTypes = useMemo(() => {
    if (!selectedCategory || !selectedItemCategory) {
      return [];
    }

    return [
      ...(budgetItems[selectedCategory]?.[selectedItemCategory] || []),
      { value: ADD_NEW_ITEM_VALUE, label: 'Add New Item' },
    ];
  }, [budgetItems, selectedCategory, selectedItemCategory]);

  const selectedItemDefinition = useMemo(() => {
    return selectedTypes.find((item) => item.value === selectedType);
  }, [selectedTypes, selectedType]);

  const selectedItemLabel =
    selectedType === ADD_NEW_ITEM_VALUE
      ? (accounts.items.find(item => item.type === selectedCategory && item.categoryId === categoryDefinition?.id && item.code === customItemLabel.trim().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') && item.isActive)?.name || customItemLabel.trim())
      : selectedItemDefinition?.label || '';

  const selectedItemKey =
    selectedType === ADD_NEW_ITEM_VALUE
      ? customItemLabel.trim().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      : selectedItemDefinition?.value || '';

  const comparisonPeriod = useMemo(() => {
    if (periodData.budgetFor === 'month') {
      const currentMonthIndex = MONTHS.indexOf(periodData.month);

      if (currentMonthIndex === 0) {
        return {
          budgetFor: 'month',
          year: String(Number(periodData.year) - 1),
          month: 'December',
          label: 'Previous Month Actual',
          referenceText: 'last month',
        };
      }

      return {
        budgetFor: 'month',
        year: periodData.year,
        month: MONTHS[currentMonthIndex - 1],
        label: 'Previous Month Actual',
        referenceText: 'last month',
      };
    }

    return {
      budgetFor: 'year',
      year: String(Number(periodData.year) - 1),
      month: '',
      label: 'Previous Year Actual',
      referenceText: 'last year',
    };
  }, [periodData.budgetFor, periodData.month, periodData.year]);

  const periodLabel =
    periodData.budgetFor === 'month'
      ? `${periodData.month} ${periodData.year}`
      : periodData.year;

  const sanitizeNumber = (value) => {
    if (value === null || value === undefined) return 0;
    const cleaned = String(value).replace(/,/g, '').trim();
    if (!cleaned) return 0;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
    setErrorMsg('');
  };

  const handleValueMethodChange = (method) => {
    if (!hasPreviousPeriodRecord && method !== 'manual') {
      return;
    }

    setFormData((prev) => ({
      ...prev,
      valueMethod: method,
      budgetInput: '',
      reason: method === 'manual' ? prev.reason : '',
    }));
    setErrorMsg('');
  };

  useEffect(() => {
    const fetchPreviousPeriodActual = async () => {
      if (!selectedCategory || !selectedItemCategory || !selectedItemKey || !comparisonPeriod.year) {
        setPreviousPeriodActual(0);
        setHasPreviousPeriodRecord(false);
        return;
      }

      setLoadingPreviousPeriod(true);

      try {
        let budgetQuery;

        if (comparisonPeriod.budgetFor === 'month') {
          budgetQuery = query(
            scope.collection('budget-items'),
            where('categoryType', '==', selectedCategory),
            where('itemCategory', '==', selectedItemCategory),
            where('itemKey', '==', selectedItemKey),
            where('budgetFor', '==', 'month'),
            where('year', '==', comparisonPeriod.year),
            where('month', '==', comparisonPeriod.month),
            limit(1)
          );
        } else {
          budgetQuery = query(
            scope.collection('budget-items'),
            where('categoryType', '==', selectedCategory),
            where('itemCategory', '==', selectedItemCategory),
            where('itemKey', '==', selectedItemKey),
            where('budgetFor', '==', 'year'),
            where('year', '==', comparisonPeriod.year),
            limit(1)
          );
        }

        const snapshot = await getDocs(budgetQuery);

        if (!snapshot.empty) {
          const item = snapshot.docs[0].data();
          const previousValue =
            Number(item.annualAmount) ||
            Number(item.monthlyAmount) ||
            Number(item.budgetAmount) ||
            Number(item.proposedAmount) ||
            Number(item.manualValue) ||
            Number(item.inputValue) ||
            0;

          if (previousValue > 0) {
            setPreviousPeriodActual(previousValue);
            setHasPreviousPeriodRecord(true);
          } else {
            setPreviousPeriodActual(0);
            setHasPreviousPeriodRecord(false);
          }
        } else {
          setPreviousPeriodActual(0);
          setHasPreviousPeriodRecord(false);
        }
      } catch (error) {
        console.error('Error fetching previous period budget:', error);
        setPreviousPeriodActual(0);
        setHasPreviousPeriodRecord(false);
      } finally {
        setLoadingPreviousPeriod(false);
      }
    };

    fetchPreviousPeriodActual();
  }, [selectedCategory, selectedItemCategory, selectedItemKey, comparisonPeriod]);

  useEffect(() => {
    if (!hasPreviousPeriodRecord && formData.valueMethod !== 'manual') {
      setFormData((prev) => ({
        ...prev,
        valueMethod: 'manual',
        budgetInput: '',
      }));
    }
  }, [hasPreviousPeriodRecord, formData.valueMethod]);

  const amountLabel = periodData.budgetFor === 'year' ? 'Annual Amount' : 'Monthly Amount';

  const reason = useMemo(() => {
    const inputValue = sanitizeNumber(formData.budgetInput);

    if (formData.valueMethod === 'manual') {
      return formData.reason.trim();
    }

    if (formData.valueMethod === 'percentage-increase') {
      return inputValue
        ? `${inputValue}% increase from ${comparisonPeriod.referenceText}`
        : `Percentage increase from ${comparisonPeriod.referenceText}`;
    }

    if (formData.valueMethod === 'percentage-decrease') {
      return inputValue
        ? `${inputValue}% decrease from ${comparisonPeriod.referenceText}`
        : `Percentage decrease from ${comparisonPeriod.referenceText}`;
    }

    if (formData.valueMethod === 'fixed-amount-add') {
      return inputValue
        ? `Add ${formatCurrency(inputValue)} to ${comparisonPeriod.referenceText}`
        : `Add fixed amount to ${comparisonPeriod.referenceText}`;
    }

    if (formData.valueMethod === 'fixed-amount-subtract') {
      return inputValue
        ? `Subtract ${formatCurrency(inputValue)} from ${comparisonPeriod.referenceText}`
        : `Subtract fixed amount from ${comparisonPeriod.referenceText}`;
    }

    return '';
  }, [comparisonPeriod.referenceText, formData.budgetInput, formData.reason, formData.valueMethod]);

  const calculatedBudgetAmount = useMemo(() => {
    const inputValue = sanitizeNumber(formData.budgetInput);

    if (formData.valueMethod === 'manual') {
      return inputValue;
    }

    if (!hasPreviousPeriodRecord) {
      return 0;
    }

    if (formData.valueMethod === 'percentage-increase') {
      return previousPeriodActual * (1 + inputValue / 100);
    }

    if (formData.valueMethod === 'percentage-decrease') {
      return previousPeriodActual * (1 - inputValue / 100);
    }

    if (formData.valueMethod === 'fixed-amount-add') {
      return previousPeriodActual + inputValue;
    }

    if (formData.valueMethod === 'fixed-amount-subtract') {
      return previousPeriodActual - inputValue;
    }

    return 0;
  }, [formData.budgetInput, formData.valueMethod, hasPreviousPeriodRecord, previousPeriodActual]);

  const occurrenceMonths = useMemo(() => {
    if (periodData.budgetFor === 'month') {
      return [periodData.month];
    }

    return getOccurrenceMonths(itemSetup);
  }, [itemSetup, periodData.budgetFor, periodData.month]);

  const occurrenceSummary = useMemo(() => {
    if (periodData.budgetFor === 'month') {
      return periodData.month;
    }

    if (itemSetup.whenType === 'full-year') {
      return 'Full year';
    }

    if (itemSetup.whenType === 'single-month') {
      return itemSetup.singleMonth;
    }

    if (itemSetup.whenType === 'multiple-months') {
      return itemSetup.multipleMonths
        .slice()
        .sort((a, b) => MONTHS.indexOf(a) - MONTHS.indexOf(b))
        .join(', ');
    }

    if (itemSetup.whenType === 'specific-date') {
      return itemSetup.specificDate;
    }

    return '';
  }, [itemSetup, periodData.budgetFor, periodData.month]);

  const monthlyProjectionMap = useMemo(() => {
    if (periodData.budgetFor !== 'year') {
      return {};
    }

    return buildMonthlyProjectionMap(
      occurrenceMonths,
      calculatedBudgetAmount,
      itemSetup.spreadMethod
    );
  }, [periodData.budgetFor, occurrenceMonths, calculatedBudgetAmount, itemSetup.spreadMethod]);

  const spreadMethodLabel = useMemo(() => {
    if (periodData.budgetFor !== 'year') {
      return 'Monthly override';
    }

    if (itemSetup.spreadMethod === 'custom-values') {
      return 'Custom values in monthly budget';
    }

    return 'Spread evenly across selected months';
  }, [periodData.budgetFor, itemSetup.spreadMethod]);

  const resetForm = () => {
    setSelectedCategory('');
    setSelectedItemCategory('');
    setSelectedType('');
    setCustomItemLabel('');
    setPreviousPeriodActual(0);
    setHasPreviousPeriodRecord(false);
    setLoadingPreviousPeriod(false);
    setIsLoading(false);
    setSuccessMsg('');
    setErrorMsg('');
    setPeriodData({
      budgetFor: 'year',
      month: MONTHS[new Date().getMonth()],
      year: currentYear,
    });
    setItemSetup({
      itemNature: 'fixed',
      whenType: 'full-year',
      singleMonth: MONTHS[new Date().getMonth()],
      multipleMonths: [],
      specificDate: '',
      spreadMethod: 'evenly',
    });
    setFormData({
      valueMethod: 'manual',
      budgetInput: '',
      reason: '',
      approvedBy: 'Finance Committee',
    });
  };

  const toggleMultipleMonth = (month) => {
    setItemSetup((prev) => {
      const nextMonths = prev.multipleMonths.includes(month)
        ? prev.multipleMonths.filter((item) => item !== month)
        : [...prev.multipleMonths, month];

      return {
        ...prev,
        multipleMonths: nextMonths.sort((a, b) => MONTHS.indexOf(a) - MONTHS.indexOf(b)),
      };
    });
    setErrorMsg('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!workspace.can("budget.manage")) {
      setErrorMsg("You do not have permission to submit this form.");
      return;
    }
    setIsLoading(true);
    setSuccessMsg('');
    setErrorMsg('');

    const rawInput = formData.budgetInput.trim();
    const numericInput = sanitizeNumber(formData.budgetInput);

    if (!accountsReady || !categoryDefinition || !selectedItemKey || (selectedType !== ADD_NEW_ITEM_VALUE && !selectedItemDefinition?.accountItemId)) {
      setErrorMsg('Select a valid active accounting category and item.');
      setIsLoading(false);
      return;
    }

    if (!selectedCategory || !selectedItemCategory || !selectedType) {
      setErrorMsg('Please select a budget category, item category, and item type.');
      setIsLoading(false);
      return;
    }

    if (!periodData.year) {
      setErrorMsg('Please select a year.');
      setIsLoading(false);
      return;
    }

    if (periodData.budgetFor === 'month' && !periodData.month) {
      setErrorMsg('Please select a month.');
      setIsLoading(false);
      return;
    }

    if (selectedType === ADD_NEW_ITEM_VALUE && !customItemLabel.trim()) {
      setErrorMsg('Please enter the new item name.');
      setIsLoading(false);
      return;
    }

    if (!rawInput) {
      if (formData.valueMethod === 'manual') {
        setErrorMsg(`Please enter the ${amountLabel.toLowerCase()}.`);
      } else if (formData.valueMethod === 'percentage-increase' || formData.valueMethod === 'percentage-decrease') {
        setErrorMsg('Please enter a percentage value.');
      } else {
        setErrorMsg('Please enter an amount.');
      }
      setIsLoading(false);
      return;
    }

    if (numericInput <= 0) {
      if (formData.valueMethod === 'manual') {
        setErrorMsg(`Please enter a valid ${amountLabel.toLowerCase()} greater than zero.`);
      } else if (formData.valueMethod === 'percentage-increase' || formData.valueMethod === 'percentage-decrease') {
        setErrorMsg('Please enter a valid percentage greater than zero.');
      } else {
        setErrorMsg('Please enter a valid amount greater than zero.');
      }
      setIsLoading(false);
      return;
    }

    if (!hasPreviousPeriodRecord && formData.valueMethod !== 'manual') {
      setErrorMsg(`Only manual input is allowed when no ${comparisonPeriod.referenceText} value exists.`);
      setIsLoading(false);
      return;
    }

    if (formData.valueMethod === 'manual' && !formData.reason.trim()) {
      setErrorMsg('Please enter a reason for the manual input.');
      setIsLoading(false);
      return;
    }

    if (calculatedBudgetAmount < 0) {
      setErrorMsg(`${amountLabel} cannot be less than zero.`);
      setIsLoading(false);
      return;
    }

    if (periodData.budgetFor === 'year' && occurrenceMonths.length === 0) {
      setErrorMsg('Please select when this item happens.');
      setIsLoading(false);
      return;
    }

    if (itemSetup.whenType === 'multiple-months' && itemSetup.multipleMonths.length === 0) {
      setErrorMsg('Please select at least one month.');
      setIsLoading(false);
      return;
    }

    if (itemSetup.whenType === 'specific-date' && !itemSetup.specificDate) {
      setErrorMsg('Please select a date.');
      setIsLoading(false);
      return;
    }

    try {
      // Register a custom item once, then reuse its permanent accounting code.
      let accountItemId = selectedItemDefinition?.accountItemId;
      if (selectedType === ADD_NEW_ITEM_VALUE) {
        const existing = accounts.items.find(item => item.type === selectedCategory && item.code === selectedItemKey);
        if (existing) {
          if (!existing.isActive || existing.categoryId !== categoryDefinition.id) {
            throw new Error('This accounting code already exists in another category or is archived.');
          }
          accountItemId = existing.id;
        } else {
          accountItemId = await createItem(workspace, { name: customItemLabel, categoryId: categoryDefinition.id });
        }
      }
      await addDoc(scope.collection('budget-items'), {
        accountItemId,
        categoryId: categoryDefinition.id,
        budgetFor: periodData.budgetFor,
        year: periodData.year,
        month: periodData.budgetFor === 'month' ? periodData.month : '',
        periodLabel,
        categoryType: selectedCategory,
        itemCategory: selectedItemCategory,
        itemKey: selectedItemKey,
        itemType: selectedItemLabel,
        customItemLabel: selectedType === ADD_NEW_ITEM_VALUE ? customItemLabel.trim() : '',
        previousPeriodActual: hasPreviousPeriodRecord ? previousPeriodActual : null,
        comparisonBudgetFor: comparisonPeriod.budgetFor,
        comparisonYear: comparisonPeriod.year,
        comparisonMonth: comparisonPeriod.month,
        hasPreviousPeriodRecord,
        valueMethod: formData.valueMethod,
        inputValue: numericInput,
        annualAmount: periodData.budgetFor === 'year' ? calculatedBudgetAmount : null,
        monthlyAmount: periodData.budgetFor === 'month' ? calculatedBudgetAmount : null,
        budgetAmount: calculatedBudgetAmount,
        reason,
        approvedBy: formData.approvedBy.trim(),
        itemNature: itemSetup.itemNature,
        whenType: periodData.budgetFor === 'year' ? itemSetup.whenType : 'single-month',
        singleMonth:
          periodData.budgetFor === 'month'
            ? periodData.month
            : itemSetup.whenType === 'single-month'
              ? itemSetup.singleMonth
              : '',
        multipleMonths:
          periodData.budgetFor === 'year' && itemSetup.whenType === 'multiple-months'
            ? itemSetup.multipleMonths
            : [],
        specificDate:
          periodData.budgetFor === 'year' && itemSetup.whenType === 'specific-date'
            ? itemSetup.specificDate
            : '',
        occurrenceMonths,
        occurrenceSummary,
        spreadMethod: periodData.budgetFor === 'year' ? itemSetup.spreadMethod : 'monthly-override',
        monthlyProjectionMap,
        monthlyOverrideValue: periodData.budgetFor === 'month' ? calculatedBudgetAmount : null,
        monthlyOverrideMonth: periodData.budgetFor === 'month' ? periodData.month : '',
        isMonthlyOverride: periodData.budgetFor === 'month',
        timestamp: new Date().toISOString(),
      });

      setSuccessMsg('Budget item added successfully!');

      setTimeout(() => {
        resetForm();
        onBack?.();
      }, 1500);
    } catch (error) {
      console.error('Error saving budget item:', error);
      setErrorMsg(error.message || 'Failed to add budget item. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const assignmentOptions = hasPreviousPeriodRecord
    ? [
        { value: 'manual', label: 'Manual Input', desc: `Enter the full ${amountLabel.toLowerCase()} directly.` },
        { value: 'percentage-increase', label: 'Percentage Increase', desc: `Increase ${comparisonPeriod.referenceText} by a percentage.` },
        { value: 'percentage-decrease', label: 'Percentage Decrease', desc: `Decrease ${comparisonPeriod.referenceText} by a percentage.` },
        { value: 'fixed-amount-add', label: 'Add Fixed Amount', desc: `Add a fixed amount to ${comparisonPeriod.referenceText}.` },
        { value: 'fixed-amount-subtract', label: 'Subtract Fixed Amount', desc: `Subtract a fixed amount from ${comparisonPeriod.referenceText}.` },
      ]
    : [
        { value: 'manual', label: 'Manual Input', desc: `Enter the full ${amountLabel.toLowerCase()} directly.` },
      ];

  return (
    <div className="max-w-3xl mx-auto min-w-0 space-y-5 animate-page-enter">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow mb-2 text-primary">Financial planning</p>
          <h2 className="page-heading">Create Budget Item</h2>
          <p className="page-description mt-2">
            Fill in the details below to add a new budget item.
          </p>
        </div>
        <div className="hidden sm:flex w-12 h-12 rounded-2xl bg-secondary text-primary items-center justify-center shrink-0">
          <PiggyBank size={24} strokeWidth={1.8} />
        </div>
      </div>

      <div className="surface-card animate-card-enter p-5 sm:p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl bg-secondary text-primary flex items-center justify-center shrink-0">
            <CalendarDays size={18} strokeWidth={1.8} />
          </div>
          <div>
            <h3 className="section-heading">Budget Period</h3>
            <p className="text-xs text-muted-foreground">Choose the period this budget applies to.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Period Type</label>
            <div className="flex rounded-xl border border-border overflow-hidden">
              <button
                type="button"
                onClick={() => setPeriodData((p) => ({ ...p, budgetFor: 'year' }))}
                aria-pressed={periodData.budgetFor === 'year'}
                className={`flex-1 h-10 text-sm font-semibold transition-colors ${
                  periodData.budgetFor === 'year'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-background text-muted-foreground hover:bg-muted'
                }`}
              >
                Year
              </button>
              <button
                type="button"
                onClick={() => setPeriodData((p) => ({ ...p, budgetFor: 'month' }))}
                aria-pressed={periodData.budgetFor === 'month'}
                className={`flex-1 h-10 text-sm font-semibold transition-colors ${
                  periodData.budgetFor === 'month'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-background text-muted-foreground hover:bg-muted'
                }`}
              >
                Month
              </button>
            </div>
          </div>

          {periodData.budgetFor === 'month' && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Month</label>
              <div className="relative">
                <select
                  aria-label="Budget month"
                  value={periodData.month}
                  onChange={(e) => setPeriodData((p) => ({ ...p, month: e.target.value }))}
                  className="w-full h-10 pl-3 pr-9 border border-border rounded-xl bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary appearance-none"
                >
                  {MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Year</label>
            <div className="relative">
              <select
                aria-label="Budget year"
                  value={periodData.year}
                onChange={(e) => setPeriodData((p) => ({ ...p, year: e.target.value }))}
                className="w-full h-10 pl-3 pr-9 border border-border rounded-xl bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary appearance-none"
              >
                {YEAR_OPTIONS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            </div>
          </div>
        </div>
      </div>

      <div className="surface-card animate-card-enter p-5 sm:p-6">
        <h3 className="section-heading mb-1">Budget Category</h3>
        <p className="text-xs text-muted-foreground mb-4">Is this budget item for income or an expense?</p>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setNewCategoryName('');
              setShowNewCategory(false);
              setCategoryError('');
              setSelectedCategory('income');
              setSelectedItemCategory('');
              setSelectedType('');
              setCustomItemLabel('');
              setErrorMsg('');
            }}
            disabled={savingCategory || isLoading}
            aria-pressed={selectedCategory === 'income'}
                className={`rounded-xl p-4 border text-left transition-all ${
              selectedCategory === 'income'
                ? 'border-success bg-success-soft shadow-sm'
                : 'border-border bg-background hover:border-success/50 hover:bg-success-soft/40'
            }`}
          >
            <p className={`text-sm font-bold ${selectedCategory === 'income' ? 'text-success' : 'text-foreground'}`}>Income</p>
            <p className={`text-xs mt-0.5 ${selectedCategory === 'income' ? 'text-success' : 'text-muted-foreground'}`}>Regular, special, fundraising, designated</p>
          </button>

          <button
            type="button"
            onClick={() => {
              setNewCategoryName('');
              setShowNewCategory(false);
              setCategoryError('');
              setSelectedCategory('expense');
              setSelectedItemCategory('');
              setSelectedType('');
              setCustomItemLabel('');
              setErrorMsg('');
            }}
            disabled={savingCategory || isLoading}
            aria-pressed={selectedCategory === 'expense'}
                className={`rounded-xl p-4 border text-left transition-all ${
              selectedCategory === 'expense'
                ? 'border-destructive bg-destructive-soft shadow-sm'
                : 'border-border bg-background hover:border-destructive/50 hover:bg-destructive-soft/40'
            }`}
          >
            <p className={`text-sm font-bold ${selectedCategory === 'expense' ? 'text-destructive' : 'text-foreground'}`}>Expense</p>
            <p className={`text-xs mt-0.5 ${selectedCategory === 'expense' ? 'text-destructive' : 'text-muted-foreground'}`}>Administration, ministry, programs, savings</p>
          </button>
        </div>
      </div>

      {!accountsReady && (
        <div role="status" className="surface-card p-4 text-sm">
          {accountsError || 'Loading accounting configuration...'}
          {accountsError && <button type="button" className="ml-3 text-primary font-semibold" onClick={() => setRetryAccounts(n => n + 1)}>Retry</button>}
        </div>
      )}
      {selectedCategory && accountsReady && (
        <div className="surface-card animate-card-enter p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="section-heading">Item Category</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Select the category this budget item belongs to.</p>
            </div>
            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
              selectedCategory === 'income' ? 'bg-success-soft text-success' : 'bg-destructive-soft text-destructive'
            }`}>
              {selectedCategory === 'income' ? 'Income' : 'Expense'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {selectedCategories.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => {
                  setSelectedItemCategory(category);
                  setSelectedType('');
                  setCustomItemLabel('');
                  setErrorMsg('');
                }}
                aria-pressed={selectedItemCategory === category}
                className={`rounded-xl px-3 py-2.5 border text-sm font-medium text-left transition-all ${
                  selectedItemCategory === category
                    ? 'border-primary bg-secondary text-primary shadow-sm'
                    : 'border-border bg-background text-foreground hover:border-primary/40 hover:bg-muted/30'
                }`}
              >
                {category}
              </button>
            ))}
          </div>
          <button type="button" disabled={savingCategory || isLoading} aria-expanded={showNewCategory}
            onClick={() => { setShowNewCategory(v => !v); setCategoryError(''); }}
            className="mt-3 w-full rounded-xl border border-dashed border-primary/50 px-3 py-3 text-sm font-semibold text-primary hover:bg-secondary disabled:opacity-50">
            {showNewCategory ? 'Cancel new category' : '+ Add New Category'}
          </button>
          {showNewCategory && (
            <div className="mt-3 space-y-2">
              <label className="text-sm font-medium" htmlFor="new-account-category">New category name</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input id="new-account-category" disabled={savingCategory} placeholder="e.g. Property Expenses" value={newCategoryName} onChange={e => { setNewCategoryName(e.target.value); setCategoryError(''); }} className="flex-1 min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-sm" />
                <button type="button" disabled={savingCategory || !newCategoryName.trim()} onClick={handleCreateCategory} className="rounded-xl bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold disabled:opacity-50">{savingCategory ? 'Saving...' : 'Save Category'}</button>
              </div>
              {categoryError && <p role="alert" className="text-sm text-destructive">{categoryError}</p>}
            </div>
          )}
          {errorMsg && !selectedType && <p role="alert" className="mt-2 text-sm text-destructive">{errorMsg}</p>}
        </div>
      )}

      {accountsReady && selectedCategory && categoryDefinition && (
        <div className="surface-card animate-card-enter p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="section-heading">Item Type</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Select the specific budget line item.</p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-muted text-foreground">
              {selectedItemCategory}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {selectedTypes.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => {
                  setSelectedType(item.value);
                  if (item.value !== ADD_NEW_ITEM_VALUE) {
                    setCustomItemLabel('');
                  }
                  setErrorMsg('');
                }}
                aria-pressed={selectedType === item.value}
                className={`rounded-xl px-3 py-2.5 border text-sm font-medium text-left transition-all ${
                  selectedType === item.value
                    ? 'border-primary bg-secondary text-primary shadow-sm'
                    : 'border-border bg-background text-foreground hover:border-primary/40 hover:bg-muted/30'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {selectedType === ADD_NEW_ITEM_VALUE && (
            <div className="mt-4">
              <FormField
                label="New Item Name"
                name="customItemLabel"
                value={customItemLabel}
                onChange={(e) => {
                  setCustomItemLabel(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="Enter item name"
                required
              />
            </div>
          )}
        </div>
      )}

      {accountsReady && categoryDefinition && selectedType && selectedItemLabel && (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="surface-card animate-card-enter p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="section-heading">Budget Item Setup</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Set the type of item, when it happens, and how yearly values should flow into monthly projections.</p>
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Type</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2">
                {['fixed', 'one-off', 'seasonal'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      setItemSetup((prev) => ({ ...prev, itemNature: type }));
                      setErrorMsg('');
                    }}
                    aria-pressed={itemSetup.itemNature === type}
                className={`rounded-xl px-3 py-2.5 border text-sm font-medium text-left transition-all ${
                      itemSetup.itemNature === type
                        ? 'border-primary bg-secondary text-primary shadow-sm'
                        : 'border-border bg-background text-foreground hover:border-primary/40 hover:bg-muted/30'
                    }`}
                  >
                    {type === 'one-off' ? 'One-off' : type.charAt(0).toUpperCase() + type.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            {periodData.budgetFor === 'year' && (
              <>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">When It Happens</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                    {[
                      { value: 'full-year', label: 'Full Year' },
                      { value: 'single-month', label: 'Single Month' },
                      { value: 'multiple-months', label: 'Multiple Months' },
                      { value: 'specific-date', label: 'Particular Date' },
                    ].map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => {
                          setItemSetup((prev) => ({ ...prev, whenType: option.value }));
                          setErrorMsg('');
                        }}
                        aria-pressed={itemSetup.whenType === option.value}
                className={`rounded-xl px-3 py-2.5 border text-sm font-medium text-left transition-all ${
                          itemSetup.whenType === option.value
                            ? 'border-primary bg-secondary text-primary shadow-sm'
                            : 'border-border bg-background text-foreground hover:border-primary/40 hover:bg-muted/30'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                {itemSetup.whenType === 'single-month' && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Month</label>
                    <div className="relative">
                      <select
                        aria-label="Occurrence month"
                  value={itemSetup.singleMonth}
                        onChange={(e) => {
                          setItemSetup((prev) => ({ ...prev, singleMonth: e.target.value }));
                          setErrorMsg('');
                        }}
                        className="w-full h-10 pl-3 pr-9 border border-border rounded-xl bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary appearance-none"
                      >
                        {MONTHS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                    </div>
                  </div>
                )}

                {itemSetup.whenType === 'multiple-months' && (
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Months</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                      {MONTHS.map((month) => (
                        <button
                          key={month}
                          type="button"
                          onClick={() => toggleMultipleMonth(month)}
                          aria-pressed={itemSetup.multipleMonths.includes(month)}
                className={`rounded-xl px-3 py-2.5 border text-sm font-medium text-left transition-all ${
                            itemSetup.multipleMonths.includes(month)
                              ? 'border-primary bg-secondary text-primary shadow-sm'
                              : 'border-border bg-background text-foreground hover:border-primary/40 hover:bg-muted/30'
                          }`}
                        >
                          {month}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {itemSetup.whenType === 'specific-date' && (
                  <FormField
                    label="Date"
                    type="date"
                    name="specificDate"
                    value={itemSetup.specificDate}
                    onChange={(e) => {
                      setItemSetup((prev) => ({ ...prev, specificDate: e.target.value }));
                      setErrorMsg('');
                    }}
                    required
                  />
                )}

                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Spread Method</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setItemSetup((prev) => ({ ...prev, spreadMethod: 'evenly' }));
                        setErrorMsg('');
                      }}
                      aria-pressed={itemSetup.spreadMethod === 'evenly'}
                className={`rounded-xl px-3 py-2.5 border text-sm font-medium text-left transition-all ${
                        itemSetup.spreadMethod === 'evenly'
                          ? 'border-primary bg-secondary text-primary shadow-sm'
                          : 'border-border bg-background text-foreground hover:border-primary/40 hover:bg-muted/30'
                      }`}
                    >
                      Spread Evenly
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setItemSetup((prev) => ({ ...prev, spreadMethod: 'custom-values' }));
                        setErrorMsg('');
                      }}
                      aria-pressed={itemSetup.spreadMethod === 'custom-values'}
                className={`rounded-xl px-3 py-2.5 border text-sm font-medium text-left transition-all ${
                        itemSetup.spreadMethod === 'custom-values'
                          ? 'border-primary bg-secondary text-primary shadow-sm'
                          : 'border-border bg-background text-foreground hover:border-primary/40 hover:bg-muted/30'
                      }`}
                    >
                      Custom Values Later
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">
                    Spread Evenly divides the yearly amount across the months this item occurs in. Custom Values Later records zero for those months so the monthly budget can be set manually and overwrite later.
                  </p>
                </div>
              </>
            )}

            {periodData.budgetFor === 'month' && (
              <div className="rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-sm text-warning">
                You are setting a monthly override for {periodData.month}. This monthly value should overwrite the yearly derived value for this month.
              </div>
            )}
          </div>

          <div className="surface-card animate-card-enter p-5 sm:p-6">
            <div className="flex items-center justify-between mb-1">
              <h3 className="section-heading">Selected Item Summary</h3>
              <span className="text-xs text-muted-foreground bg-muted px-2.5 py-1 rounded-full font-medium">{periodLabel}</span>
            </div>
            <p className="text-base font-semibold text-foreground mt-1">
              {selectedCategory === 'income' ? 'Income' : 'Expense'} — {selectedItemLabel}
            </p>
            <p className="text-sm text-muted-foreground mt-1">{selectedItemCategory}</p>
            <div className="mt-3 pt-3 border-t border-border flex items-center justify-between">
              <span className="text-xs text-muted-foreground">{comparisonPeriod.label}</span>
              <span className="section-heading">
                {loadingPreviousPeriod
                  ? 'Loading...'
                  : hasPreviousPeriodRecord
                    ? `${formatCurrency(previousPeriodActual)}`
                    : `No ${comparisonPeriod.referenceText} record`}
              </span>
            </div>
          </div>

          <div className="surface-card animate-card-enter p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="section-heading">Budget Assignment Method</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Choose how the {amountLabel.toLowerCase()} is calculated.</p>
            </div>

            {!loadingPreviousPeriod && !hasPreviousPeriodRecord && formData.valueMethod !== 'manual' && (
              <div className="rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-sm text-warning">
                No previous comparison value was found for this item, so only manual input is available.
              </div>
            )}

            {!loadingPreviousPeriod && !hasPreviousPeriodRecord && formData.valueMethod === 'manual' && (
              <div className="rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-sm text-warning">
                No previous comparison value was found for this item, so only manual input is available.
              </div>
            )}

            <div className="grid grid-cols-1 gap-2">
              {assignmentOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleValueMethodChange(opt.value)}
                  aria-pressed={formData.valueMethod === opt.value}
                className={`w-full text-left rounded-xl border px-4 py-3 transition-all flex items-start gap-3 ${
                    formData.valueMethod === opt.value
                      ? 'border-primary bg-secondary shadow-sm'
                      : 'border-border bg-background hover:border-primary/30 hover:bg-muted/20'
                  }`}
                >
                  <div className={`w-4 h-4 rounded-full border-2 mt-0.5 shrink-0 flex items-center justify-center ${
                    formData.valueMethod === opt.value ? 'border-primary' : 'border-border'
                  }`}>
                    {formData.valueMethod === opt.value && (
                      <div className="w-2 h-2 rounded-full bg-primary" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">{opt.label}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{opt.desc}</p>
                  </div>
                </button>
              ))}
            </div>

            <FormField
              label={
                formData.valueMethod === 'manual'
                  ? amountLabel
                  : formData.valueMethod === 'percentage-increase' || formData.valueMethod === 'percentage-decrease'
                    ? 'Percentage (%)'
                    : 'Amount'
              }
              type="number"
              name="budgetInput"
              value={formData.budgetInput}
              onChange={handleInputChange}
              placeholder={
                formData.valueMethod === 'manual'
                  ? `Enter ${amountLabel.toLowerCase()}`
                  : formData.valueMethod === 'percentage-increase' || formData.valueMethod === 'percentage-decrease'
                    ? 'e.g. 15'
                    : 'Enter amount'
              }
              required
            />

            {formData.valueMethod === 'manual' && (
              <FormField
                label="Reason"
                name="reason"
                value={formData.reason}
                onChange={handleInputChange}
                placeholder="Enter reason"
                required
              />
            )}
          </div>

          <div className="surface-card animate-card-enter p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <TrendingUp size={16} className="text-primary" />
              <h3 className="section-heading">Calculation Preview</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl bg-muted/40 border border-border px-4 py-3">
                <p className="text-xs text-muted-foreground mb-1">Reason</p>
                <p className="text-sm font-semibold text-foreground">{reason || '—'}</p>
              </div>
              <div className="balance-card px-5 py-4">
                <p className="text-xs text-white/80 mb-1">{amountLabel}</p>
                <p className="financial-value text-2xl text-white">{formatCurrency(calculatedBudgetAmount)}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl bg-muted/40 border border-border px-4 py-3">
                <p className="text-xs text-muted-foreground mb-1">When It Happens</p>
                <p className="text-sm font-semibold text-foreground">{occurrenceSummary || '—'}</p>
              </div>
              <div className="rounded-xl bg-muted/40 border border-border px-4 py-3">
                <p className="text-xs text-muted-foreground mb-1">Spread Method</p>
                <p className="text-sm font-semibold text-foreground">{spreadMethodLabel}</p>
              </div>
            </div>

            {periodData.budgetFor === 'year' && occurrenceMonths.length > 0 && (
              <div className="rounded-xl bg-muted/40 border border-border px-4 py-3">
                <p className="text-xs text-muted-foreground mb-3">Monthly Projection Preview</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {occurrenceMonths.map((month) => (
                    <div key={month} className="flex items-center justify-between rounded-lg bg-background border border-border px-3 py-2">
                      <span className="text-sm text-foreground">{month}</span>
                      <span className="text-sm financial-value text-foreground">
                        {formatCurrency(Number(monthlyProjectionMap[month] || 0))}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <FormField
              label="Approved By"
              name="approvedBy"
              value={formData.approvedBy}
              onChange={handleInputChange}
              placeholder="Name of approver"
              required
            />
          </div>

          {errorMsg && (
            <p role="alert" className="text-sm font-medium text-destructive bg-destructive-soft border border-destructive/20 rounded-xl px-4 py-3">{errorMsg}</p>
          )}

          {successMsg && (
            <div role="status" className="flex items-center gap-2 rounded-xl border border-success/25 bg-success-soft px-4 py-3 text-success text-sm font-medium">
              <CheckCircle2 size={18} />
              {successMsg}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-border bg-muted/40 hover:bg-muted text-foreground font-semibold text-sm transition-colors"
            >
              <ArrowLeft size={16} />
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading || loadingPreviousPeriod || !accountsReady || !!successMsg}
              className="flex-1 px-5 py-3 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? 'Saving...' : 'Add to Budget'}
            </button>
          </div>
        </form>
      )}

      {!(accountsReady && categoryDefinition && selectedType && selectedItemLabel) && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-border bg-muted/40 hover:bg-muted text-foreground font-semibold text-sm transition-colors"
        >
          <ArrowLeft size={16} />
          Back
        </button>
      )}
    </div>
  );
}