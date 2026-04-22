'use client';

import { useMemo, useState } from 'react';
import { addDoc, collection } from 'firebase/firestore';
import { ArrowLeft, CalendarDays, CheckCircle2, ChevronDown, PiggyBank, TrendingUp } from 'lucide-react';
import { db } from '../../firebase/firebase';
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
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const YEAR_OPTIONS = Array.from({ length: 41 }, (_, i) => String(2000 + i));

const PREVIOUS_YEAR_VALUE = 41822.05;

export default function BudgetForm({ onBack }) {
  const currentYear = String(new Date().getFullYear());

  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedType, setSelectedType] = useState('');
  const [customItemLabel, setCustomItemLabel] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [periodData, setPeriodData] = useState({
    budgetFor: 'year',
    month: MONTHS[new Date().getMonth()],
    year: currentYear,
  });

  const [formData, setFormData] = useState({
    valueMethod: 'manual',
    budgetInput: '',
    approvedBy: 'Finance Committee',
  });

  const selectedTypes = selectedCategory === 'income' ? INCOME_TYPES : EXPENSE_TYPES;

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
    setFormData((prev) => ({
      ...prev,
      valueMethod: method,
      budgetInput: '',
    }));
    setErrorMsg('');
  };

  const driverType = useMemo(() => {
    const inputValue = formData.budgetInput.trim();

    if (formData.valueMethod === 'manual') {
      return 'Manual input';
    }

    if (formData.valueMethod === 'percentage') {
      return inputValue
        ? `${inputValue}% increase from the previous year`
        : 'Percentage increase from the previous year';
    }

    return inputValue
      ? `Add GHS ${sanitizeNumber(inputValue).toFixed(2)} to the previous year`
      : 'Add fixed amount to the previous year';
  }, [formData.valueMethod, formData.budgetInput]);

  const budgetAmount = useMemo(() => {
    const inputValue = sanitizeNumber(formData.budgetInput);

    if (formData.valueMethod === 'manual') {
      return inputValue;
    }

    if (formData.valueMethod === 'percentage') {
      return PREVIOUS_YEAR_VALUE * (1 + inputValue / 100);
    }

    if (formData.valueMethod === 'fixed-amount') {
      return PREVIOUS_YEAR_VALUE + inputValue;
    }

    return 0;
  }, [formData.valueMethod, formData.budgetInput]);

  const resetForm = () => {
    setSelectedCategory('');
    setSelectedType('');
    setCustomItemLabel('');
    setIsLoading(false);
    setSuccessMsg('');
    setErrorMsg('');
    setPeriodData({
      budgetFor: 'year',
      month: MONTHS[new Date().getMonth()],
      year: currentYear,
    });
    setFormData({
      valueMethod: 'manual',
      budgetInput: '',
      approvedBy: 'Finance Committee',
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setSuccessMsg('');
    setErrorMsg('');

    const rawInput = formData.budgetInput.trim();
    const numericInput = sanitizeNumber(formData.budgetInput);

    if (!selectedCategory || !selectedType) {
      setErrorMsg('Please select a budget category and item type.');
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

    if (selectedType === 'Other' && !customItemLabel.trim()) {
      setErrorMsg('Please describe the "Other" item type.');
      setIsLoading(false);
      return;
    }

    if (!rawInput) {
      if (formData.valueMethod === 'manual') {
        setErrorMsg('Please enter a budget amount.');
      } else if (formData.valueMethod === 'percentage') {
        setErrorMsg('Please enter a percentage value.');
      } else {
        setErrorMsg('Please enter a fixed amount.');
      }
      setIsLoading(false);
      return;
    }

    if (numericInput <= 0) {
      if (formData.valueMethod === 'manual') {
        setErrorMsg('Please enter a valid budget amount greater than zero.');
      } else if (formData.valueMethod === 'percentage') {
        setErrorMsg('Please enter a valid percentage greater than zero.');
      } else {
        setErrorMsg('Please enter a valid fixed amount greater than zero.');
      }
      setIsLoading(false);
      return;
    }

    try {
      await addDoc(collection(db, 'budget-items'), {
        budgetFor: periodData.budgetFor,
        year: periodData.year,
        month: periodData.budgetFor === 'month' ? periodData.month : '',
        periodLabel,
        categoryType: selectedCategory,
        itemType: selectedType,
        customItemLabel: selectedType === 'Other' ? customItemLabel.trim() : '',
        previousYearActual: PREVIOUS_YEAR_VALUE,
        valueMethod: formData.valueMethod,
        inputValue: numericInput,
        budgetAmount,
        driverType,
        approvedBy: formData.approvedBy.trim(),
        timestamp: new Date().toISOString(),
      });

      setSuccessMsg('Budget item added successfully!');

      setTimeout(() => {
        resetForm();
        onBack?.();
      }, 1500);
    } catch (error) {
      console.error('Error saving budget item:', error);
      setErrorMsg('Failed to add budget item. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-foreground">Create Budget Item</h2>
          <p className="text-sm sm:text-base text-muted-foreground mt-1">
            Fill in the details below to add a new budget item.
          </p>
        </div>
        <div className="hidden sm:flex w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-600 items-center justify-center shrink-0">
          <PiggyBank size={24} strokeWidth={1.8} />
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card shadow-sm p-5 sm:p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0">
            <CalendarDays size={18} strokeWidth={1.8} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground">Budget Period</h3>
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
                  value={periodData.month}
                  onChange={(e) => setPeriodData((p) => ({ ...p, month: e.target.value }))}
                  className="w-full h-10 pl-3 pr-9 border border-border rounded-xl bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary appearance-none"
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
                value={periodData.year}
                onChange={(e) => setPeriodData((p) => ({ ...p, year: e.target.value }))}
                className="w-full h-10 pl-3 pr-9 border border-border rounded-xl bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary appearance-none"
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

      <div className="rounded-2xl border border-border bg-card shadow-sm p-5 sm:p-6">
        <h3 className="text-sm font-bold text-foreground mb-1">Budget Category</h3>
        <p className="text-xs text-muted-foreground mb-4">Is this budget item for income or an expense?</p>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('income');
              setSelectedType('');
              setCustomItemLabel('');
              setErrorMsg('');
            }}
            className={`rounded-xl p-4 border text-left transition-all ${
              selectedCategory === 'income'
                ? 'border-emerald-400 bg-emerald-50/60 shadow-sm'
                : 'border-border bg-background hover:border-emerald-300 hover:bg-emerald-50/20'
            }`}
          >
            <p className={`text-sm font-bold ${selectedCategory === 'income' ? 'text-emerald-700' : 'text-foreground'}`}>Income</p>
            <p className={`text-xs mt-0.5 ${selectedCategory === 'income' ? 'text-emerald-700/70' : 'text-muted-foreground'}`}>Offerings, tithes, fundraising</p>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedCategory('expense');
              setSelectedType('');
              setCustomItemLabel('');
              setErrorMsg('');
            }}
            className={`rounded-xl p-4 border text-left transition-all ${
              selectedCategory === 'expense'
                ? 'border-rose-400 bg-rose-50/60 shadow-sm'
                : 'border-border bg-background hover:border-rose-300 hover:bg-rose-50/20'
            }`}
          >
            <p className={`text-sm font-bold ${selectedCategory === 'expense' ? 'text-rose-700' : 'text-foreground'}`}>Expense</p>
            <p className={`text-xs mt-0.5 ${selectedCategory === 'expense' ? 'text-rose-700/70' : 'text-muted-foreground'}`}>Utilities, programs, maintenance</p>
          </button>
        </div>
      </div>

      {selectedCategory && (
        <div className="rounded-2xl border border-border bg-card shadow-sm p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-foreground">Item Type</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Select the specific budget line item.</p>
            </div>
            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
              selectedCategory === 'income' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
            }`}>
              {selectedCategory === 'income' ? 'Income' : 'Expense'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {selectedTypes.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setSelectedType(type);
                  setCustomItemLabel('');
                  setErrorMsg('');
                }}
                className={`rounded-xl px-3 py-2.5 border text-sm font-medium text-left transition-all ${
                  selectedType === type
                    ? 'border-primary bg-primary/5 text-primary shadow-sm'
                    : 'border-border bg-background text-foreground hover:border-primary/40 hover:bg-muted/30'
                }`}
              >
                {type}
              </button>
            ))}
          </div>

          {selectedType === 'Other' && (
            <div className="mt-4">
              <FormField label="Specify Other Item Type" required>
                <input
                  type="text"
                  value={customItemLabel}
                  onChange={(e) => {
                    setCustomItemLabel(e.target.value);
                    setErrorMsg('');
                  }}
                  placeholder="Enter item name"
                  className="w-full h-11 px-3 border border-border rounded-xl bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  required
                />
              </FormField>
            </div>
          )}
        </div>
      )}

      {selectedCategory && selectedType && (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="rounded-2xl border border-border bg-card shadow-sm p-5 sm:p-6">
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-sm font-bold text-foreground">Selected Item Summary</h3>
              <span className="text-xs text-muted-foreground bg-muted px-2.5 py-1 rounded-full font-medium">{periodLabel}</span>
            </div>
            <p className="text-base font-semibold text-foreground mt-1">
              {selectedCategory === 'income' ? 'Income' : 'Expense'} — {selectedType === 'Other' && customItemLabel.trim() ? customItemLabel : selectedType}
            </p>
            <div className="mt-3 pt-3 border-t border-border flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Previous Year Actual</span>
              <span className="text-sm font-bold text-foreground">
                GHS {PREVIOUS_YEAR_VALUE.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card shadow-sm p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-foreground">Budget Assignment Method</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Choose how the budget amount is calculated.</p>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {[
                { value: 'manual', label: 'Manual Input', desc: 'Enter the full budget amount directly.' },
                { value: 'percentage', label: 'Percentage Increase from Last Year', desc: 'Increase previous year actual by a percentage.' },
                { value: 'fixed-amount', label: 'Add Fixed Amount to Last Year', desc: 'Add a fixed amount to the previous year actual.' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleValueMethodChange(opt.value)}
                  className={`w-full text-left rounded-xl border px-4 py-3 transition-all flex items-start gap-3 ${
                    formData.valueMethod === opt.value
                      ? 'border-primary bg-primary/5 shadow-sm'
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
                  ? 'Budget Amount'
                  : formData.valueMethod === 'percentage'
                    ? 'Percentage Increase (%)'
                    : 'Fixed Amount to Add'
              }
              required
            >
              <input
                type="number"
                step="0.01"
                min="0"
                name="budgetInput"
                value={formData.budgetInput}
                onChange={handleInputChange}
                autoComplete="off"
                placeholder={
                  formData.valueMethod === 'manual'
                    ? 'Enter amount'
                    : formData.valueMethod === 'percentage'
                      ? 'e.g. 15'
                      : 'Enter amount'
                }
                className="w-full h-11 px-3 border border-border rounded-xl bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                required
              />
            </FormField>
          </div>

          <div className="rounded-2xl border border-border bg-card shadow-sm p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <TrendingUp size={16} className="text-primary" />
              <h3 className="text-sm font-bold text-foreground">Calculation Preview</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl bg-muted/40 border border-border px-4 py-3">
                <p className="text-xs text-muted-foreground mb-1">Driver Type</p>
                <p className="text-sm font-semibold text-foreground">{driverType}</p>
              </div>
              <div className="rounded-xl bg-primary/5 border border-primary/20 px-4 py-3">
                <p className="text-xs text-muted-foreground mb-1">Budget Amount</p>
                <p className="text-sm font-bold text-primary">GHS {budgetAmount.toFixed(2)}</p>
              </div>
            </div>

            <FormField label="Approved By" required>
              <input
                type="text"
                name="approvedBy"
                value={formData.approvedBy}
                onChange={handleInputChange}
                autoComplete="off"
                placeholder="Name of approver"
                className="w-full h-11 px-3 border border-border rounded-xl bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                required
              />
            </FormField>
          </div>

          {errorMsg && (
            <p className="text-sm font-medium text-red-600 px-1">{errorMsg}</p>
          )}

          {successMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-700 text-sm font-medium">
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
              disabled={isLoading}
              className="flex-1 px-5 py-3 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? 'Saving...' : 'Add to Budget'}
            </button>
          </div>
        </form>
      )}

      {!selectedCategory && (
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