'use client';

import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import FormField from './FormField';

const INCOME_TYPES = [
  'Sunday Offering',
  'Children Offering',
  'Tithes',
  'Special Contributions',
  'Fundraising',
  'Donations',
];

const EXPENSE_TYPES = [
  'Utilities',
  'Events & Programs',
  'Maintenance',
  'Staff & Honorariums',
  'Outreach',
  'Other',
];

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

export default function BudgetForm({ onBack }) {
  const currentYear = new Date().getFullYear();

  const [step, setStep] = useState('category');
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [selectedType, setSelectedType] = useState('');
  const [previousYearActual, setPreviousYearActual] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingPreviousYear, setLoadingPreviousYear] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [periodData, setPeriodData] = useState({
    budgetScope: 'year',
    year: String(currentYear),
    month: MONTHS[new Date().getMonth()],
  });

  const [formData, setFormData] = useState({
    valueMethod: 'manual',
    manualValue: '',
    percentageValue: '',
    fixedAmountValue: '',
    approvedBy: 'Finance Committee',
  });

  const driverType = useMemo(() => {
    if (formData.valueMethod === 'manual') return 'Manual input';
    if (formData.valueMethod === 'percentage') return 'Percentage increase';
    return 'Fixed amount';
  }, [formData.valueMethod]);

  const periodLabel = useMemo(() => {
    if (periodData.budgetScope === 'month') {
      return `${periodData.month} ${periodData.year}`;
    }
    return periodData.year;
  }, [periodData]);

  const calculateProposedAmount = () => {
    if (formData.valueMethod === 'manual') {
      return parseFloat(formData.manualValue) || 0;
    }

    if (formData.valueMethod === 'percentage') {
      const percentage = parseFloat(formData.percentageValue) || 0;
      return previousYearActual + (previousYearActual * percentage) / 100;
    }

    if (formData.valueMethod === 'fixed-amount') {
      const amount = parseFloat(formData.fixedAmountValue) || 0;
      return previousYearActual + amount;
    }

    return 0;
  };

  useEffect(() => {
    const fetchPreviousYearActual = async () => {
      if (!selectedCategory || !selectedType || !periodData.year) {
        setPreviousYearActual(0);
        return;
      }

      setLoadingPreviousYear(true);

      try {
        const previousYear = String(Number(periodData.year) - 1);
        let budgetQuery;

        if (periodData.budgetScope === 'month') {
          budgetQuery = query(
            collection(db, 'budget-items'),
            where('categoryType', '==', selectedCategory),
            where('itemType', '==', selectedType),
            where('budgetScope', '==', 'month'),
            where('year', '==', previousYear),
            where('month', '==', periodData.month),
            limit(1)
          );
        } else {
          budgetQuery = query(
            collection(db, 'budget-items'),
            where('categoryType', '==', selectedCategory),
            where('itemType', '==', selectedType),
            where('budgetScope', '==', 'year'),
            where('year', '==', previousYear),
            limit(1)
          );
        }

        const snapshot = await getDocs(budgetQuery);

        if (!snapshot.empty) {
          const previousItem = snapshot.docs[0].data();
          setPreviousYearActual(Number(previousItem.proposedAmount) || 0);
        } else {
          setPreviousYearActual(0);
        }
      } catch (error) {
        setPreviousYearActual(0);
      } finally {
        setLoadingPreviousYear(false);
      }
    };

    fetchPreviousYearActual();
  }, [selectedCategory, selectedType, periodData]);

  const handleCategorySelect = (category) => {
    setErrorMsg('');

    if (!periodData.year.trim()) {
      setErrorMsg('Please enter a year before continuing.');
      return;
    }

    if (periodData.budgetScope === 'month' && !periodData.month) {
      setErrorMsg('Please select a month before continuing.');
      return;
    }

    setSelectedCategory(category);
    setStep('type');
  };

  const handleTypeSelect = (type) => {
    setSelectedType(type);
    setStep('value');
    setErrorMsg('');
    setSuccessMsg('');
  };

  const handleValueMethodChange = (method) => {
    setFormData((prev) => ({
      ...prev,
      valueMethod: method,
      manualValue: method === 'manual' ? prev.manualValue : '',
      percentageValue: method === 'percentage' ? prev.percentageValue : '',
      fixedAmountValue: method === 'fixed-amount' ? prev.fixedAmountValue : '',
    }));
    setErrorMsg('');
  };

  const resetForm = () => {
    setStep('category');
    setSelectedCategory(null);
    setSelectedType('');
    setPreviousYearActual(0);
    setFormData({
      valueMethod: 'manual',
      manualValue: '',
      percentageValue: '',
      fixedAmountValue: '',
      approvedBy: 'Finance Committee',
    });
    setSuccessMsg('');
    setErrorMsg('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setSuccessMsg('');
    setErrorMsg('');

    if (!selectedCategory || !selectedType) {
      setErrorMsg('Please complete the category and type selection.');
      setLoading(false);
      return;
    }

    if (!periodData.year.trim()) {
      setErrorMsg('Please enter a year.');
      setLoading(false);
      return;
    }

    if (periodData.budgetScope === 'month' && !periodData.month) {
      setErrorMsg('Please select a month.');
      setLoading(false);
      return;
    }

    if (formData.valueMethod === 'manual' && !formData.manualValue) {
      setErrorMsg('Please enter a budget amount.');
      setLoading(false);
      return;
    }

    if (formData.valueMethod === 'percentage' && !formData.percentageValue) {
      setErrorMsg('Please enter a percentage value.');
      setLoading(false);
      return;
    }

    if (formData.valueMethod === 'fixed-amount' && !formData.fixedAmountValue) {
      setErrorMsg('Please enter a fixed amount.');
      setLoading(false);
      return;
    }

    const proposedAmount = calculateProposedAmount();

    if (proposedAmount <= 0) {
      setErrorMsg('Please enter a valid amount.');
      setLoading(false);
      return;
    }

    const payload = {
      budgetScope: periodData.budgetScope,
      year: periodData.year,
      month: periodData.budgetScope === 'month' ? periodData.month : '',
      periodLabel,
      categoryType: selectedCategory,
      itemType: selectedType,
      valueMethod: formData.valueMethod,
      manualValue: formData.valueMethod === 'manual' ? Number(formData.manualValue) || 0 : 0,
      percentageValue: formData.valueMethod === 'percentage' ? Number(formData.percentageValue) || 0 : 0,
      fixedAmountValue: formData.valueMethod === 'fixed-amount' ? Number(formData.fixedAmountValue) || 0 : 0,
      previousYearActual,
      proposedAmount,
      driverType,
      approvedBy: formData.approvedBy,
      timestamp: new Date().toISOString(),
    };

    try {
      await addDoc(collection(db, 'budget-items'), payload);
      setSuccessMsg('Budget item added successfully!');
      setTimeout(() => {
        resetForm();
        onBack?.();
      }, 1500);
    } catch (error) {
      setErrorMsg('Failed to add budget item.');
    } finally {
      setLoading(false);
    }
  };

  const renderPeriodSection = () => {
    return (
      <div className="bg-card p-6 rounded-lg border border-border mb-8">
        <p className="text-sm font-semibold text-muted-foreground mb-4">Budget Period</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <FormField label="Create Budget For" required>
            <select
              value={periodData.budgetScope}
              onChange={(e) =>
                setPeriodData((prev) => ({
                  ...prev,
                  budgetScope: e.target.value,
                }))
              }
              className="w-full px-3 py-2 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="year">Year</option>
              <option value="month">Month</option>
            </select>
          </FormField>

          {periodData.budgetScope === 'month' && (
            <FormField label="Month" required>
              <select
                value={periodData.month}
                onChange={(e) =>
                  setPeriodData((prev) => ({
                    ...prev,
                    month: e.target.value,
                  }))
                }
                className="w-full px-3 py-2 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
              >
                {MONTHS.map((month) => (
                  <option key={month} value={month}>
                    {month}
                  </option>
                ))}
              </select>
            </FormField>
          )}

          <FormField label="Year" required>
            <input
              type="number"
              value={periodData.year}
              onChange={(e) =>
                setPeriodData((prev) => ({
                  ...prev,
                  year: e.target.value,
                }))
              }
              placeholder="Enter year"
              className="w-full px-3 py-2 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
              required
            />
          </FormField>
        </div>
      </div>
    );
  };

  if (step === 'category') {
    return (
      <div className="max-w-2xl mx-auto">
        <h2 className="text-2xl font-bold text-foreground mb-6">Create Budget Item</h2>
        {renderPeriodSection()}
        <p className="text-muted-foreground mb-8">Step 1: Select Category</p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <button
            type="button"
            onClick={() => handleCategorySelect('income')}
            className="p-8 bg-card border-2 border-emerald-400 rounded-xl hover:border-emerald-500 hover:shadow-lg hover:bg-emerald-50/20 transition-all text-left"
          >
            <h3 className="text-xl font-bold text-emerald-600">Income</h3>
            <p className="text-sm text-muted-foreground mt-2">Budget income sources</p>
          </button>

          <button
            type="button"
            onClick={() => handleCategorySelect('expense')}
            className="p-8 bg-card border-2 border-red-400 rounded-xl hover:border-red-500 hover:shadow-lg hover:bg-red-50/20 transition-all text-left"
          >
            <h3 className="text-xl font-bold text-red-600">Expense</h3>
            <p className="text-sm text-muted-foreground mt-2">Budget expenses</p>
          </button>
        </div>

        {errorMsg && <p className="text-sm text-red-600 font-semibold mt-6">{errorMsg}</p>}
        {successMsg && <p className="text-sm text-emerald-600 font-semibold mt-6">{successMsg}</p>}

        <button
          type="button"
          onClick={() => onBack?.()}
          className="mt-8 px-6 py-2 bg-muted hover:bg-muted/80 text-foreground rounded-lg font-semibold text-sm transition-colors"
        >
          Back
        </button>
      </div>
    );
  }

  if (step === 'type') {
    const types = selectedCategory === 'income' ? INCOME_TYPES : EXPENSE_TYPES;

    return (
      <div className="max-w-2xl mx-auto">
        <h2 className="text-2xl font-bold text-foreground mb-6">Create Budget Item</h2>
        {renderPeriodSection()}
        <p className="text-muted-foreground mb-8">Step 2: Select Type</p>

        <div className="bg-card p-6 rounded-lg border border-border mb-6">
          <p className="text-sm font-semibold text-muted-foreground">
            Selected Category: {selectedCategory === 'income' ? 'Income' : 'Expense'}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {types.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => handleTypeSelect(type)}
              className="p-4 bg-card border border-border rounded-lg hover:border-primary hover:shadow-md transition-all text-left"
            >
              <p className="font-semibold text-foreground">{type}</p>
            </button>
          ))}
        </div>

        {errorMsg && <p className="text-sm text-red-600 font-semibold mt-6">{errorMsg}</p>}

        <button
          type="button"
          onClick={() => setStep('category')}
          className="mt-8 px-6 py-2 bg-muted hover:bg-muted/80 text-foreground rounded-lg font-semibold text-sm transition-colors"
        >
          Back
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      <h2 className="text-2xl font-bold text-foreground mb-6">Create Budget Item</h2>
      {renderPeriodSection()}
      <p className="text-muted-foreground mb-8">Step 3: Assign Budget Value</p>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="bg-card p-6 rounded-lg border border-border">
          <p className="text-sm font-semibold text-muted-foreground mb-2">
            {selectedCategory === 'income' ? 'Income' : 'Expense'} - {selectedType}
          </p>
          <p className="text-sm text-muted-foreground mb-2">Budget Period: {periodLabel}</p>
          {loadingPreviousYear ? (
            <p className="text-sm text-muted-foreground">Loading previous year actual...</p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Previous Year Actual: {previousYearActual.toFixed(2)}
            </p>
          )}
        </div>

        <div className="space-y-4">
          <p className="font-semibold text-foreground">How would you like to assign the budget?</p>

          <div className="space-y-3">
            <label className="flex items-center p-4 border border-border rounded-lg cursor-pointer hover:bg-muted/50">
              <input
                type="radio"
                name="valueMethod"
                value="manual"
                checked={formData.valueMethod === 'manual'}
                onChange={() => handleValueMethodChange('manual')}
                className="mr-3"
              />
              <span className="font-medium text-foreground">Manual Input</span>
            </label>

            <label className="flex items-center p-4 border border-border rounded-lg cursor-pointer hover:bg-muted/50">
              <input
                type="radio"
                name="valueMethod"
                value="percentage"
                checked={formData.valueMethod === 'percentage'}
                onChange={() => handleValueMethodChange('percentage')}
                className="mr-3"
              />
              <span className="font-medium text-foreground">Percentage Increase from Last Year</span>
            </label>

            <label className="flex items-center p-4 border border-border rounded-lg cursor-pointer hover:bg-muted/50">
              <input
                type="radio"
                name="valueMethod"
                value="fixed-amount"
                checked={formData.valueMethod === 'fixed-amount'}
                onChange={() => handleValueMethodChange('fixed-amount')}
                className="mr-3"
              />
              <span className="font-medium text-foreground">Add Fixed Amount to Last Year</span>
            </label>
          </div>
        </div>

        {formData.valueMethod === 'manual' && (
          <FormField label="Budget Amount" required>
            <input
              type="number"
              step="0.01"
              min="0"
              value={formData.manualValue}
              onChange={(e) => setFormData((prev) => ({ ...prev, manualValue: e.target.value }))}
              placeholder="Enter amount"
              className="w-full px-3 py-2 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
              required
            />
          </FormField>
        )}

        {formData.valueMethod === 'percentage' && (
          <FormField label="Percentage Increase (%)" required>
            <input
              type="number"
              step="0.01"
              value={formData.percentageValue}
              onChange={(e) => setFormData((prev) => ({ ...prev, percentageValue: e.target.value }))}
              placeholder="e.g. 15"
              className="w-full px-3 py-2 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
              required
            />
            {formData.percentageValue && (
              <p className="text-sm text-muted-foreground mt-2">
                New Value: {calculateProposedAmount().toFixed(2)}
              </p>
            )}
          </FormField>
        )}

        {formData.valueMethod === 'fixed-amount' && (
          <FormField label="Fixed Amount to Add" required>
            <input
              type="number"
              step="0.01"
              value={formData.fixedAmountValue}
              onChange={(e) => setFormData((prev) => ({ ...prev, fixedAmountValue: e.target.value }))}
              placeholder="e.g. 500"
              className="w-full px-3 py-2 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
              required
            />
            {formData.fixedAmountValue && (
              <p className="text-sm text-muted-foreground mt-2">
                New Value: {calculateProposedAmount().toFixed(2)}
              </p>
            )}
          </FormField>
        )}

        <div className="space-y-4 pt-6 border-t border-border">
          <p className="font-semibold text-foreground">Additional Information</p>

          <FormField label="Driver Type" required>
            <input
              type="text"
              value={driverType}
              readOnly
              className="w-full px-3 py-2 border border-border rounded-lg bg-muted/40 text-foreground focus:outline-none"
            />
          </FormField>

          <FormField label="Approved By" required>
            <input
              type="text"
              value={formData.approvedBy}
              onChange={(e) => setFormData((prev) => ({ ...prev, approvedBy: e.target.value }))}
              placeholder="Name of approver"
              className="w-full px-3 py-2 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
              required
            />
          </FormField>
        </div>

        {errorMsg && <p className="text-sm text-red-600 font-semibold">{errorMsg}</p>}
        {successMsg && <p className="text-sm text-emerald-600 font-semibold">{successMsg}</p>}

        <div className="flex gap-3 pt-6">
          <button
            type="submit"
            disabled={loading}
            className="flex-1 px-6 py-3 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-semibold transition-colors disabled:opacity-50"
          >
            {loading ? 'Saving...' : 'Add to Budget'}
          </button>
          <button
            type="button"
            onClick={() => {
              setStep('type');
              setSelectedType('');
              setErrorMsg('');
            }}
            className="px-6 py-3 bg-muted hover:bg-muted/80 text-foreground rounded-lg font-semibold transition-colors"
          >
            Back
          </button>
        </div>
      </form>
    </div>
  );
}