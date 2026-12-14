import { useOrganization } from "../../firebase/organizationContext";
import { useEffect, useState } from "react";

import {
  initializeAccounts,
  subscribeToAccounts,
} from "../../Lib/accountService";

import {
  createObligation,
  today,
} from "../../Lib/obligationService";

// Shared form field styling

const fieldClass =
  "w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground";

export default function ObligationForm({ onBack }) {
  const workspace = useOrganization();
  // The dashboard remounts forms when the authorized workspace changes.
  // Use that workspace for every reference, including related transaction records.

  // Chart of Accounts data

  const [accounts, setAccounts] = useState({
    categories: [],
    items: [],
  });

  // Loading and submission states

  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Obligation form data

  const [form, setForm] = useState({
    categoryId: "",
    accountItemId: "",
    payee: "",
    description: "",
    amount: "",
    incurredDate: today(),
    dueDate: today(),
    frequency: "one-off",
  });

  /*
   * Initialize the shared Chart of Accounts and subscribe
   * to real-time category and item updates.
   *
   * The active flag prevents state updates after the
   * component has unmounted.
   */
  useEffect(() => {
    let active = true;
    let unsubscribe;

    const loadAccounts = async () => {
      try {
        await initializeAccounts(workspace);

        if (!active) return;

        unsubscribe = subscribeToAccounts(workspace,
          (data) => {
            if (!active) return;

            setAccounts(data);
            setReady(true);
          },
          (error) => {
            if (!active) return;

            setReady(false);
            setError(error.message);
          }
        );
      } catch (error) {
        if (!active) return;

        setReady(false);
        setError(error.message);
      }
    };

    loadAccounts();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  /*
   * Only active expense categories are available
   * when creating a new obligation.
   */
  const categories = accounts.categories.filter(
    (category) =>
      category.type === "expense" &&
      category.isActive
  );

  /*
   * Display active expense items belonging to the
   * currently selected category.
   */
  const items = accounts.items.filter(
    (item) =>
      item.type === "expense" &&
      item.isActive &&
      item.categoryId === form.categoryId
  );

  /*
   * Update the selected form field.
   *
   * Changing the expense category resets the selected
   * expense item to prevent invalid category-item combinations.
   */
  const handleInputChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
      ...(name === "categoryId"
        ? { accountItemId: "" }
        : {}),
    }));
  };

  /*
   * Create the outstanding obligation.
   *
   * Recording an obligation does not deduct funds from
   * a wallet or create an expense transaction.
   */
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!workspace.can("obligations.manage")) {
      setError("You do not have permission to submit this form.");
      return;
    }

    if (saving || !ready) return;

    setSaving(true);
    setError("");

    try {
      await createObligation(workspace, form);

      onBack();
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="surface-card p-5 sm:p-8 space-y-5 max-w-3xl mx-auto"
    >
      {/* Form header */}

      <div>
        <h2 className="section-heading">
          New obligation
        </h2>

        <p className="page-description">
          Record an amount owed. No wallet deduction is made.
        </p>
      </div>

      {/* Error notification */}

      {error && (
        <p
          role="alert"
          className="text-destructive text-sm"
        >
          {error}
        </p>
      )}

      {/* Obligation details */}

      <fieldset
        disabled={saving}
        className="grid grid-cols-1 md:grid-cols-2 gap-4"
      >
        {/* Expense category */}

        <label className="text-sm font-semibold">
          Expense category

          <select
            required
            name="categoryId"
            value={form.categoryId}
            onChange={handleInputChange}
            className={fieldClass}
            disabled={!ready}
          >
            <option value="">
              {ready
                ? "Select category"
                : "Loading accounts..."}
            </option>

            {categories.map((category) => (
              <option
                key={category.id}
                value={category.id}
              >
                {category.name}
              </option>
            ))}
          </select>
        </label>

        {/* Expense item */}

        <label className="text-sm font-semibold">
          Expense item

          <select
            required
            name="accountItemId"
            value={form.accountItemId}
            onChange={handleInputChange}
            className={fieldClass}
            disabled={!ready || !form.categoryId}
          >
            <option value="">
              Select item
            </option>

            {items.map((item) => (
              <option
                key={item.id}
                value={item.id}
              >
                {item.name}
              </option>
            ))}
          </select>
        </label>

        {/* Payee */}

        <label className="text-sm font-semibold">
          Payee

          <input
            required
            type="text"
            name="payee"
            value={form.payee}
            onChange={handleInputChange}
            className={fieldClass}
          />
        </label>

        {/* Obligation description */}

        <label className="text-sm font-semibold">
          Description

          <input
            required
            type="text"
            name="description"
            value={form.description}
            onChange={handleInputChange}
            className={fieldClass}
          />
        </label>

        {/* Total obligation amount */}

        <label className="text-sm font-semibold">
          Amount (GHS)

          <input
            required
            type="number"
            name="amount"
            value={form.amount}
            onChange={handleInputChange}
            className={fieldClass}
            min="0.01"
            step="0.01"
          />
        </label>

        {/* Date the obligation was incurred */}

        <label className="text-sm font-semibold">
          Date incurred

          <input
            required
            type="date"
            name="incurredDate"
            value={form.incurredDate}
            onChange={handleInputChange}
            className={fieldClass}
            max={today()}
          />
        </label>

        {/* Payment due date */}

        <label className="text-sm font-semibold">
          Due date

          <input
            required
            type="date"
            name="dueDate"
            value={form.dueDate}
            onChange={handleInputChange}
            className={fieldClass}
            min={form.incurredDate}
          />
        </label>

        {/* Obligation frequency */}

        <label className="text-sm font-semibold">
          Frequency

          <select
            name="frequency"
            value={form.frequency}
            onChange={handleInputChange}
            className={fieldClass}
          >
            <option value="one-off">
              One-off
            </option>

            <option value="recurring">
              Recurring (manual entry)
            </option>
          </select>
        </label>
      </fieldset>

      {/* Recurring obligation guidance */}

      <p className="text-xs text-muted-foreground">
        For recurring obligations, record each incurred
        occurrence separately.
      </p>

      {/* Form actions */}

      <div className="flex gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={onBack}
          className="flex-1 border border-border rounded-xl py-3"
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={saving || !ready}
          className="flex-1 bg-primary text-primary-foreground rounded-xl py-3 disabled:opacity-50"
        >
          {saving
            ? "Saving..."
            : "Create obligation"}
        </button>
      </div>
    </form>
  );
}