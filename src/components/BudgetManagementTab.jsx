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
import { Trash2 } from 'lucide-react';
import { db } from '../firebase/firebase';


const MONTH_NAMES = [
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

const BudgetManagementTab = () => {
  const now = new Date();

  const [viewType, setViewType] = useState('yearly');
  const [budgetList, setBudgetList] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedMonthYear, setSelectedMonthYear] = useState(now.getFullYear());

  useEffect(() => {
    loadBudget();
  }, [viewType, selectedYear, selectedMonth, selectedMonthYear]);

  const normalizeBudgetItem = (docSnap) => {
    const item = docSnap.data();

    return {
      id: docSnap.id,
      categoryType: item.categoryType || 'expense',
      type: item.itemType || item.type || 'Untitled',
      previousYearActual: Number(item.previousYearActual) || 0,
      proposedAmount:
        Number(item.budgetAmount) ||
        Number(item.proposedAmount) ||
        0,
      driverType: item.driverType || 'Manual input',
      valueMethod: item.valueMethod || 'manual',
      percentageValue: Number(item.percentageValue) || 0,
      fixedAmountValue: Number(item.fixedAmountValue) || 0,
      approvedBy: item.approvedBy || '',
      budgetFor: item.budgetFor || 'year',
      year: item.year || '',
      month: item.month || '',
      timestamp: item.timestamp || '',
    };
  };

  const loadBudget = async () => {
    setLoading(true);

    try {
      const targetYear =
        viewType === 'yearly' ? String(selectedYear) : String(selectedMonthYear);

      const budgetQuery = query(
        collection(db, 'budget-items'),
        where('year', '==', targetYear)
      );

      const snapshot = await getDocs(budgetQuery);
      const allItems = snapshot.docs.map(normalizeBudgetItem);

      const filteredItems =
        viewType === 'yearly'
          ? allItems.filter((item) => item.budgetFor === 'year')
          : allItems.filter(
              (item) =>
                item.budgetFor === 'month' &&
                item.month === MONTH_NAMES[selectedMonth]
            );

      filteredItems.sort((a, b) => {
        const aTime = a.timestamp ? new Date(a.timestamp).getTime() : 0;
        const bTime = b.timestamp ? new Date(b.timestamp).getTime() : 0;
        return bTime - aTime;
      });

      setBudgetList(filteredItems);
    } catch (error) {
      console.error('Error loading budget items:', error);
      setBudgetList([]);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteItem = async (id) => {
    const confirmed = window.confirm(
      'Are you sure you want to delete this budget item?'
    );

    if (!confirmed) return;

    try {
      await deleteDoc(doc(db, 'budget-items', id));
      await loadBudget();
    } catch (error) {
      console.error('Error deleting budget item:', error);
    }
  };

  const getDriverTypeLabel = (item) => {
    if (item.valueMethod === 'percentage' && item.percentageValue > 0) {
      return `${item.percentageValue}% increase from the previous year`;
    }

    if (item.valueMethod === 'fixed-amount' && item.fixedAmountValue > 0) {
      return `+${formatCurrency(item.fixedAmountValue)} fixed amount from the previous year`;
    }

    return item.driverType || 'Manual input';
  };

  const incomeItems = useMemo(() => {
    return budgetList.filter((item) => item.categoryType === 'income');
  }, [budgetList]);

  const expenseItems = useMemo(() => {
    return budgetList.filter((item) => item.categoryType === 'expense');
  }, [budgetList]);

  const totalIncome = useMemo(() => {
    return incomeItems.reduce((sum, item) => sum + (item.proposedAmount || 0), 0);
  }, [incomeItems]);

  const totalExpense = useMemo(() => {
    return expenseItems.reduce((sum, item) => sum + (item.proposedAmount || 0), 0);
  }, [expenseItems]);

  const projectedSurplus = totalIncome - totalExpense;

  if (loading) {
    return <div className="text-center py-12">Loading budget...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold text-foreground">Budget Management</h2>
          <p className="text-muted-foreground mt-1">
            {viewType === 'yearly'
              ? `${selectedYear} Annual Budget`
              : `${new Date(selectedMonthYear, selectedMonth).toLocaleDateString('en-US', {
                  month: 'long',
                  year: 'numeric',
                })} Budget`}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-4 bg-card p-4 rounded-lg border border-border">
        <div className="flex gap-2">
          <button
            onClick={() => setViewType('yearly')}
            className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
              viewType === 'yearly'
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-foreground hover:bg-muted/80'
            }`}
          >
            Yearly View
          </button>
          <button
            onClick={() => setViewType('monthly')}
            className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
              viewType === 'monthly'
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-foreground hover:bg-muted/80'
            }`}
          >
            Monthly View
          </button>
        </div>

        {viewType === 'yearly' && (
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSelectedYear((prev) => prev - 1)}
              className="px-3 py-2 bg-muted hover:bg-muted/80 text-foreground rounded font-semibold text-sm"
            >
              ← Previous Year
            </button>
            <span className="text-sm font-semibold text-foreground">
              {selectedYear}
            </span>
            <button
              onClick={() => setSelectedYear((prev) => prev + 1)}
              className="px-3 py-2 bg-muted hover:bg-muted/80 text-foreground rounded font-semibold text-sm"
            >
              Next Year →
            </button>
          </div>
        )}

        {viewType === 'monthly' && (
          <div className="flex items-center gap-4">
            <button
              onClick={() => {
                if (selectedMonth === 0) {
                  setSelectedMonth(11);
                  setSelectedMonthYear((prev) => prev - 1);
                } else {
                  setSelectedMonth((prev) => prev - 1);
                }
              }}
              className="px-3 py-2 bg-muted hover:bg-muted/80 text-foreground rounded font-semibold text-sm"
            >
              ← Previous
            </button>

            <span className="text-sm font-semibold text-foreground">
              {new Date(selectedMonthYear, selectedMonth).toLocaleDateString('en-US', {
                month: 'long',
                year: 'numeric',
              })}
            </span>

            <button
              onClick={() => {
                if (selectedMonth === 11) {
                  setSelectedMonth(0);
                  setSelectedMonthYear((prev) => prev + 1);
                } else {
                  setSelectedMonth((prev) => prev + 1);
                }
              }}
              className="px-3 py-2 bg-muted hover:bg-muted/80 text-foreground rounded font-semibold text-sm"
            >
              Next →
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-card rounded-lg p-6 border border-border">
          <p className="text-xs font-semibold text-muted-foreground uppercase">
            Total Income
          </p>
          <p className="text-3xl font-bold text-emerald-600 mt-2">
            {formatCurrency(totalIncome)}
          </p>
        </div>

        <div className="bg-card rounded-lg p-6 border border-border">
          <p className="text-xs font-semibold text-muted-foreground uppercase">
            Total Expenses
          </p>
          <p className="text-3xl font-bold text-red-600 mt-2">
            {formatCurrency(totalExpense)}
          </p>
        </div>

        <div className="bg-card rounded-lg p-6 border border-border">
          <p className="text-xs font-semibold text-muted-foreground uppercase">
            Projected Surplus
          </p>
          <p
            className={`text-3xl font-bold mt-2 ${
              projectedSurplus >= 0 ? 'text-emerald-600' : 'text-red-600'
            }`}
          >
            {projectedSurplus >= 0 ? '+' : '-'}
            {formatCurrency(Math.abs(projectedSurplus))}
          </p>
        </div>
      </div>

      {incomeItems.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-bold text-emerald-600">Income Budget</h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th className="border border-border px-4 py-3 text-left text-sm font-semibold text-foreground">
                    Category
                  </th>
                  <th className="border border-border px-4 py-3 text-right text-sm font-semibold text-foreground">
                    {viewType === 'yearly' ? selectedYear - 1 : selectedMonthYear - 1} Actual
                  </th>
                  <th className="border border-border px-4 py-3 text-left text-sm font-semibold text-foreground">
                    Driver Type
                  </th>
                  <th className="border border-border px-4 py-3 text-right text-sm font-semibold text-foreground">
                    {viewType === 'yearly' ? selectedYear : selectedMonthYear} Proposed
                  </th>
                  <th className="border border-border px-4 py-3 text-center text-sm font-semibold text-foreground">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {incomeItems.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/50 transition-colors">
                    <td className="border border-border px-4 py-3 text-sm font-medium text-foreground">
                      {item.type}
                    </td>
                    <td className="border border-border px-4 py-3 text-right text-sm text-muted-foreground">
                      {formatCurrency(item.previousYearActual)}
                    </td>
                    <td className="border border-border px-4 py-3 text-sm text-muted-foreground">
                      {getDriverTypeLabel(item)}
                    </td>
                    <td className="border border-border px-4 py-3 text-right text-sm font-bold text-emerald-600">
                      {formatCurrency(item.proposedAmount)}
                    </td>
                    <td className="border border-border px-4 py-3 text-center">
                      <button
                        onClick={() => handleDeleteItem(item.id)}
                        className="p-2 text-red-600 hover:bg-red-50 rounded transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {expenseItems.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-bold text-red-600">Expense Budget</h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th className="border border-border px-4 py-3 text-left text-sm font-semibold text-foreground">
                    Category
                  </th>
                  <th className="border border-border px-4 py-3 text-right text-sm font-semibold text-foreground">
                    {viewType === 'yearly' ? selectedYear - 1 : selectedMonthYear - 1} Actual
                  </th>
                  <th className="border border-border px-4 py-3 text-left text-sm font-semibold text-foreground">
                    Driver Type
                  </th>
                  <th className="border border-border px-4 py-3 text-right text-sm font-semibold text-foreground">
                    {viewType === 'yearly' ? selectedYear : selectedMonthYear} Proposed
                  </th>
                  <th className="border border-border px-4 py-3 text-center text-sm font-semibold text-foreground">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {expenseItems.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/50 transition-colors">
                    <td className="border border-border px-4 py-3 text-sm font-medium text-foreground">
                      {item.type}
                    </td>
                    <td className="border border-border px-4 py-3 text-right text-sm text-muted-foreground">
                      {formatCurrency(item.previousYearActual)}
                    </td>
                    <td className="border border-border px-4 py-3 text-sm text-muted-foreground">
                      {getDriverTypeLabel(item)}
                    </td>
                    <td className="border border-border px-4 py-3 text-right text-sm font-bold text-red-600">
                      {formatCurrency(item.proposedAmount)}
                    </td>
                    <td className="border border-border px-4 py-3 text-center">
                      <button
                        onClick={() => handleDeleteItem(item.id)}
                        className="p-2 text-red-600 hover:bg-red-50 rounded transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {budgetList.length === 0 && (
        <div className="text-center py-12 bg-card rounded-lg border-2 border-dashed border-border">
          <p className="text-muted-foreground">
            No budget items yet. Go to New Entries to create budget items.
          </p>
        </div>
      )}
    </div>
  );
};

export default BudgetManagementTab;