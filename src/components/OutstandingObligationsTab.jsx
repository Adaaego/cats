import { useOrganization } from "../firebase/organizationContext";
import { disposeSubscriptions } from "../Lib/disposeSubscriptions";
import { useEffect, useMemo, useState } from "react";
import { Plus, ClipboardList } from "lucide-react";

import ObligationForm from "./forms/ObligationForm";

import {
  subscribeToObligations,
  subscribeToObligationPayments,
  outstanding,
  obligationStatus,
  isOverdue,
  money,
} from "../Lib/obligationService";

// Obligation status labels

const STATUS_LABELS = {
  unpaid: "Unpaid",
  partial: "Partially paid",
  paid: "Paid",
};

const STATUS_OPTIONS = {
  ...STATUS_LABELS,
  overdue: "Overdue",
};

// Shared filter field styling

const filterFieldClass =
  "block w-full border border-border rounded-lg p-2 bg-card text-foreground";

const TABLE_HEADERS = [
  "Obligation / payee",
  "Incurred",
  "Due",
  "Amount",
  "Settled",
  "Outstanding",
  "Status",
  "",
];

export default function OutstandingObligationsTab() {
  // The dashboard remounts when the authenticated workspace changes.
  const workspace = useOrganization();
  // Obligation and payment data

  const [rows, setRows] = useState([]);
  const [payments, setPayments] = useState([]);

  // Loading and error states

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [paymentError, setPaymentError] = useState("");

  // Form and table interaction states

  const [adding, setAdding] = useState(false);
  const [expanded, setExpanded] = useState("");

  // Register filters

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("");
  const [due, setDue] = useState("");

  /*
   * Subscribe to obligations and their associated payments.
   *
   * Both subscriptions are cleaned up when the component
   * unmounts to prevent duplicate Firestore listeners.
   */
  useEffect(() => {
    const unsubscribeObligations = subscribeToObligations(workspace, 
      (data) => {
        setRows(data);
        setLoading(false);
        setError("");
      },
      (error) => {
        setError(error.message);
        setLoading(false);
      }
    );

    const unsubscribePayments = subscribeToObligationPayments(workspace, 
      (data) => {
        setPayments(data);
        setPaymentError("");
      },
      (error) => {
        setPaymentError(error.message);
      }
    );

    return () => {
      // Attempt every cleanup even if one Firestore listener fails to detach.
      disposeSubscriptions(unsubscribeObligations, unsubscribePayments);
    };
  }, []);

  /*
   * Filter obligations by search term, payment status,
   * expense category and due date.
   *
   * Results are sorted by due date in ascending order.
   */
  const filteredObligations = useMemo(() => {
    const searchTerm = search.toLowerCase();

    return rows
      .filter((row) => {
        const searchableText = [
          row.payee,
          row.description,
          row.itemCategory,
          row.expenseType,
        ]
          .join(" ")
          .toLowerCase();

        const matchesSearch = searchableText.includes(searchTerm);

        const matchesStatus =
          status === "all" ||
          (status === "overdue"
            ? isOverdue(row)
            : obligationStatus(row) === status);

        const matchesCategory =
          !category || row.categoryId === category;

        const matchesDueDate =
          !due || row.dueDate <= due;

        return (
          matchesSearch &&
          matchesStatus &&
          matchesCategory &&
          matchesDueDate
        );
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [rows, search, status, category, due]);

  /*
   * Derive unique expense categories from recorded obligations.
   *
   * This also retains historical categories that may no longer
   * be active in the Chart of Accounts.
   */
  const categories = useMemo(() => {
    return [
      ...new Map(
        rows.map((row) => [
          row.categoryId,
          row.itemCategory,
        ])
      ).entries(),
    ];
  }, [rows]);

  /*
   * Calculate financial summary values across all obligations,
   * independently of the register filters.
   */
  const totals = useMemo(() => {
    return [
      {
        label: "Total obligations",
        value: rows.reduce(
          (sum, row) => sum + Number(row.amount),
          0
        ),
        color: "text-foreground",
      },
      {
        label: "Total settled",
        value: rows.reduce(
          (sum, row) => sum + Number(row.paidAmount || 0),
          0
        ),
        color: "text-success",
      },
      {
        label: "Outstanding balance",
        value: rows.reduce(
          (sum, row) => sum + outstanding(row),
          0
        ),
        color: "text-warning",
      },
      {
        label: "Overdue amount",
        value: rows.reduce(
          (sum, row) =>
            sum + (isOverdue(row) ? outstanding(row) : 0),
          0
        ),
        color: "text-destructive",
      },
    ];
  }, [rows]);

  /*
   * Group payments by obligation ID to avoid filtering the
   * entire payments collection for every table row.
   */
  const paymentsByObligation = useMemo(() => {
    const groupedPayments = new Map();

    payments.forEach((payment) => {
      const existingPayments =
        groupedPayments.get(payment.obligationId) || [];

      existingPayments.push(payment);

      groupedPayments.set(
        payment.obligationId,
        existingPayments
      );
    });

    return groupedPayments;
  }, [payments]);

  // Expand or collapse an obligation's payment history

  const togglePaymentHistory = (obligationId) => {
    setExpanded((current) =>
      current === obligationId ? "" : obligationId
    );
  };

  /*
   * Render the obligations register according to the current
   * loading, error and filter states.
   */
  const renderRegister = () => {
    if (loading) {
      return (
        <p className="text-sm text-muted-foreground py-8 text-center">
          Loading obligations...
        </p>
      );
    }

    if (error) {
      return (
        <p className="text-sm text-destructive py-8 text-center">
          Unable to load obligations.
        </p>
      );
    }

    if (!filteredObligations.length) {
      return (
        <p className="text-muted-foreground py-8 text-center">
          No matching obligations.
        </p>
      );
    }

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-muted-foreground border-b border-border">
            <tr>
              {TABLE_HEADERS.map((header, index) => (
                <th
                  key={index}
                  scope="col"
                  className="p-3 whitespace-nowrap"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {filteredObligations.map((row) => (
              <ObligationRow
                key={row.id}
                row={row}
                expanded={expanded === row.id}
                toggle={() => togglePaymentHistory(row.id)}
                payments={
                  paymentsByObligation.get(row.id) || []
                }
                paymentError={paymentError}
              />
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  // Display the obligation creation form

  if (adding && workspace.can("obligations.manage")) {
    return (
      <ObligationForm
        onBack={() => setAdding(false)}
      />
    );
  }

  return (
    <div className="page-container space-y-6 animate-page-enter">

      {/* Page header */}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow text-primary">
            Parish finances
          </p>

          <h1 className="page-heading">
            Outstanding Obligations
          </h1>

          <p className="page-description">
            Track amounts owed and their settlement history.
          </p>
        </div>

        <button
          type="button"
          disabled={!workspace.can("obligations.manage")}
          onClick={() => setAdding(true)}
          className="flex items-center gap-2 rounded-xl bg-primary text-primary-foreground px-4 py-3 text-sm font-semibold"
        >
          <Plus size={18} />
          New Obligation
        </button>
      </div>

      {/* Error notification */}

      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}

      {/* Financial summary cards */}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {totals.map(({ label, value, color }) => (
          <div key={label} className="surface-card p-5">
            <p className="text-sm text-muted-foreground">
              {label}
            </p>

            <p className={`financial-value text-xl mt-2 ${color}`}>
              {loading || error
                ? "—"
                : `GHS ${money(value)}`}
            </p>
          </div>
        ))}
      </div>

      {/* Obligations register */}

      <section className="surface-card p-5 space-y-4">
        <h2 className="section-heading flex gap-2 items-center">
          <ClipboardList size={20} />
          Obligations register
        </h2>

        {/* Register filters */}

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">

          {/* Search filter */}

          <label className="text-xs text-muted-foreground">
            Search obligations

            <input
              type="search"
              aria-label="Search obligations"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className={filterFieldClass}
            />
          </label>

          {/* Due date filter */}

          <label className="text-xs text-muted-foreground">
            Due on or before

            <input
              type="date"
              aria-label="Due on or before"
              value={due}
              onChange={(event) => setDue(event.target.value)}
              className={filterFieldClass}
            />
          </label>

          {/* Status filter */}

          <label className="text-xs text-muted-foreground">
            Status

            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className={filterFieldClass}
            >
              <option value="all">
                All statuses
              </option>

              {Object.entries(STATUS_OPTIONS).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                )
              )}
            </select>
          </label>

          {/* Expense category filter */}

          <label className="text-xs text-muted-foreground">
            Category

            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className={filterFieldClass}
            >
              <option value="">
                All categories
              </option>

              {categories.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Obligations table */}

        {renderRegister()}
      </section>
    </div>
  );
}

/*
 * Individual obligation row.
 *
 * Displays the original commitment, settlement progress,
 * outstanding balance and expandable payment history.
 */
function ObligationRow({
  row,
  expanded,
  toggle,
  payments,
  paymentError,
}) {
  const status = obligationStatus(row);
  const overdue = isOverdue(row);
  const outstandingBalance = outstanding(row);

  return (
    <>
      <tr className="border-b border-border">

        {/* Obligation details */}

        <td className="p-3">
          <p className="font-semibold">
            {row.description}
          </p>

          <p className="text-xs text-muted-foreground">
            {row.payee} · {row.itemCategory} / {row.expenseType}
          </p>

          <p className="text-xs text-muted-foreground">
            {row.frequency}
          </p>
        </td>

        {/* Obligation dates */}

        <td className="p-3 whitespace-nowrap">
          {row.incurredDate}
        </td>

        <td className="p-3 whitespace-nowrap">
          {row.dueDate}
        </td>

        {/* Financial values */}

        <td className="p-3 tabular">
          {money(row.amount)}
        </td>

        <td className="p-3 tabular">
          {money(row.paidAmount)}
        </td>

        <td className="p-3 tabular font-semibold">
          {money(outstandingBalance)}
        </td>

        {/* Payment status */}

        <td className="p-3">
          {STATUS_LABELS[status]}

          {overdue && (
            <p className="text-destructive text-xs">
              Overdue
            </p>
          )}
        </td>

        {/* Payment history toggle */}

        <td className="p-3">
          <button
            type="button"
            className="text-primary font-semibold"
            aria-expanded={expanded}
            onClick={toggle}
          >
            History
          </button>
        </td>
      </tr>

      {/* Expanded payment history */}

      {expanded && (
        <tr>
          <td colSpan={8} className="p-4 bg-muted">
            <PaymentHistory
              payments={payments}
              error={paymentError}
            />
          </td>
        </tr>
      )}
    </>
  );
}

/*
 * Payment history for an individual obligation.
 *
 * Payments are displayed chronologically without mutating
 * the original Firestore subscription data.
 */
function PaymentHistory({ payments, error }) {
  const sortedPayments = useMemo(() => {
    return [...payments].sort((a, b) =>
      String(a.date).localeCompare(String(b.date))
    );
  }, [payments]);

  return (
    <>
      <p className="font-semibold mb-2">
        Payment history
      </p>

      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : sortedPayments.length > 0 ? (
        <div className="space-y-2">
          {sortedPayments.map((payment) => (
            <p key={payment.id}>
              {payment.date} · GHS {money(payment.amount)} ·{" "}
              {payment.walletName || "—"} · Paid by: {payment.paidBy || "Not recorded"}
            </p>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground">
          No payments recorded.
        </p>
      )}
    </>
  );
}