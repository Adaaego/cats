import { Fragment, useEffect, useMemo, useState } from "react";
import { Plus, ClipboardList, CheckCircle2, ChevronDown, Search } from "lucide-react";
import { useOrganization } from "../firebase/organizationContext";
import { disposeSubscriptions } from "../Lib/disposeSubscriptions";
import {
  subscribeToReceivables,
  subscribeToReceipts,
  remainingFunds,
} from "../Lib/outstandingFundsService";
import {
  subscribeToObligations,
  subscribeToObligationPayments,
  outstanding,
  money,
  today,
} from "../Lib/obligationService";
import ObligationForm from "./forms/ObligationForm";
import IncomeForm from "./forms/IncomeForm";
import FundSettlementForm from "./forms/FundSettlementForm";

// Both registers use the same presentation while retaining their own
// Firestore collections, settlement forms and permissions.
const DIRECTIONS = {
  receive: {
    title: "Funds to receive",
    subtitle: "Pledges and promised contributions. Only receipts affect income and wallets.",
    register: "Pledge register",
    record: "Pledge",
    person: "Donor",
    amount: "Pledged",
    settled: "Received",
    balance: remainingFunds,
    amountField: "receivedAmount",
    dateField: "date",
    dateLabel: "Recorded",
    dueLabel: "Expected by",
    personField: "donor",
    accountField: "incomeType",
    historyId: "receivableId",
    historyTitle: "Receipt history",
    lastLabel: "Last receipt",
    action: "Record receipt",
    add: "Record pledge",
    addPermission: "finance.create",
    subscribe: subscribeToReceivables,
    subscribeHistory: subscribeToReceipts,
    statuses: { unpaid: "Not received", partial: "Partially received", paid: "Fulfilled" },
  },
  pay: {
    title: "Funds to pay",
    subtitle: "Track amounts owed and payments made.",
    register: "Obligations register",
    record: "Obligation",
    person: "Payee",
    amount: "Committed",
    settled: "Paid",
    balance: outstanding,
    amountField: "paidAmount",
    dateField: "incurredDate",
    dateLabel: "Incurred",
    dueLabel: "Due date",
    personField: "payee",
    accountField: "expenseType",
    historyId: "obligationId",
    historyTitle: "Payment history",
    lastLabel: "Last payment",
    action: "Record payment",
    add: "New obligation",
    addPermission: "obligations.manage",
    subscribe: subscribeToObligations,
    subscribeHistory: subscribeToObligationPayments,
    statuses: { unpaid: "Unpaid", partial: "Partially paid", paid: "Paid in full" },
  },
};

const fieldClass =
  "mt-1 block w-full min-w-0 rounded-lg border border-border bg-card px-3 py-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30";
const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2";
const amountClass = "tabular-nums whitespace-nowrap";

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value + "T12:00:00Z");
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function timestampLabel(value) {
  const date = value?.toDate?.();
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString("en-GB") : "";
}

function paymentAmount(row, config) {
  return Number(row[config.amountField] || 0);
}

/** Group by the remaining balance, not a stored status string. Live updates
 * move fully completed records to Settled without archiving or deleting data. */
function settlement(row, config, currentDate) {
  const balance = config.balance(row);
  const paid = paymentAmount(row, config);
  const status = balance === 0 ? "paid" : paid > 0 ? "partial" : "unpaid";
  const overdue = balance > 0 && Boolean(row.dueDate) && row.dueDate < currentDate;
  // Never round a nearly settled balance up to a misleading 100%.
  const progress = status === "paid" ? 100 :
    Math.max(0, Math.min(99, Math.floor(paid / Number(row.amount) * 100) || 0));
  return { balance, paid, status, overdue, progress };
}

function statusClass(status) {
  if (status === "paid") return "bg-success-soft text-success";
  if (status === "partial") return "bg-warning-soft text-warning";
  return "bg-secondary text-muted-foreground";
}

function Status({ item, config }) {
  return <div className="flex flex-wrap items-center gap-1.5">
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ${statusClass(item.status)}`}>
      {item.status === "paid" && <CheckCircle2 size={12} aria-hidden="true" />}
      {config.statuses[item.status]}
    </span>
    {item.overdue && <span className="inline-flex rounded-full bg-destructive-soft px-2.5 py-1 text-xs font-medium text-destructive">Overdue</span>}
  </div>;
}

function Progress({ item, config }) {
  return <div className="min-w-[112px] space-y-1.5">
    <div className="flex items-baseline justify-between gap-2">
      <span className={`${amountClass} font-medium ${item.paid > 0 ? "text-success" : "text-muted-foreground"}`}>{money(item.paid)}</span>
      <span className="text-xs text-muted-foreground tabular-nums">{item.progress}%</span>
    </div>
    <div
      role="progressbar"
      aria-label={`${config.settled} percentage`}
      aria-valuenow={item.progress}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-1.5 overflow-hidden rounded-full bg-secondary"
    >
      <div className={`h-full rounded-full transition-[width] motion-reduce:transition-none ${item.status === "paid" ? "bg-success" : "bg-primary"}`} style={{ width: `${item.progress}%` }} />
    </div>
  </div>;
}

function RecordIdentity({ row, config }) {
  return <div className="min-w-0 space-y-1 break-words">
    <p className="font-semibold text-foreground">{row.description || "—"}</p>
    <p className="text-xs text-muted-foreground">{row[config.personField] || "—"}</p>
    {row[config.accountField] && <p className="text-xs text-muted-foreground">{row[config.accountField]}</p>}
  </div>;
}

function RecordDates({ row, item, config, lastDate }) {
  return <div className="space-y-1">
    <p className={`whitespace-nowrap font-medium ${item.overdue ? "text-destructive" : "text-foreground"}`}>
      {row.dueDate ? formatDate(row.dueDate) : "No due date"}
    </p>
    <p className="text-xs text-muted-foreground whitespace-nowrap">{config.dateLabel}: {formatDate(row[config.dateField])}</p>
    {item.status === "paid" && lastDate && <p className="text-xs text-success whitespace-nowrap">{config.lastLabel}: {formatDate(lastDate)}</p>}
  </div>;
}

function Actions({ row, item, config, expanded, toggle, onSettle, canRecord }) {
  return <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-end">
    {canRecord && item.balance > 0 && <button
      type="button"
      onClick={() => onSettle(row.id)}
      className="rounded-md border border-primary/30 px-3 py-1.5 text-xs font-semibold text-primary whitespace-nowrap transition hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >{config.action}</button>}
    <button
      type="button"
      onClick={toggle}
      aria-expanded={expanded}
      aria-label={`${expanded ? "Hide" : "View"} history for ${row.description || config.record}`}
      className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      {expanded ? "Hide history" : "View history"} <ChevronDown size={13} className={`transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`} />
    </button>
  </div>;
}

function HistoryPanel({ row, entries, config, receive, ready, error }) {
  return <div className="rounded-lg border border-border bg-card p-4 space-y-4 text-sm">
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
      <div>
        <p className="font-semibold">{config.historyTitle}</p>
        <p className="mt-1 text-xs text-muted-foreground">{config.record} recorded: {formatDate(row[config.dateField])}{row.recordedBy ? ` · ${row.recordedBy}` : ""}</p>
        <p className="mt-1 text-xs text-muted-foreground">{[row.itemCategory, row[config.accountField], row.frequency].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="text-right">
        <p className="text-xs text-muted-foreground">Original amount</p>
        <p className="mt-1 font-semibold tabular-nums">GHS {money(row.amount)}</p>
      </div>
    </div>
    {error ? <p role="alert" className="text-destructive text-xs">Unable to load history: {error}</p>
      : !ready ? <p role="status" className="text-muted-foreground text-xs">Loading history…</p>
      : entries.length === 0 ? <p className="text-muted-foreground text-xs">No {receive ? "receipts" : "payments"} recorded.</p>
      : <ol className="space-y-3">
        {entries.map(entry => {
          const wallets = Array.isArray(entry.walletAllocations) ? entry.walletAllocations : [];
          const recordedAt = timestampLabel(entry.createdAt);
          return <li key={entry.id} className="flex flex-wrap justify-between items-start gap-3 border-b border-border/60 pb-3 last:border-0 last:pb-0">
            <div className="flex min-w-0 flex-1 gap-3">
              <div className="mt-0.5 shrink-0 rounded-full bg-success-soft p-2 text-success"><CheckCircle2 size={15} /></div>
              <div className="min-w-0 space-y-1 break-words">
                <p className="font-medium">{receive ? (entry.initialReceipt ? "Initial receipt" : "Settlement receipt") : "Payment recorded"}</p>
                <p className="text-xs text-muted-foreground">{formatDate(entry.date)} · {entry.walletName || "Wallet not recorded"}</p>
                {wallets.length > 1 && <ul className="space-y-0.5 text-xs text-muted-foreground">
                  {wallets.map((wallet, i) => <li key={wallet.walletId || i}>{wallet.walletName || "Wallet"} · GHS {money(wallet.amount)}</li>)}
                </ul>}
                {!receive && <p className="text-xs text-muted-foreground">Paid by: {entry.paidBy || "Not recorded"} · Approved by: {entry.approvedBy || "—"}</p>}
                <p className="text-xs text-muted-foreground">Recorded by: {(receive ? entry.receivedBy : entry.recordedBy) || "Not recorded"}</p>
                {recordedAt && <p className="text-xs text-muted-foreground">Recorded on: {recordedAt}</p>}
              </div>
            </div>
            <p className={`font-semibold tabular-nums ${receive ? "text-success" : "text-foreground"}`}>GHS {money(entry.amount)}</p>
          </li>;
        })}
      </ol>}
  </div>;
}

function FundsRegister({ workspace, direction, onAdd, onSettle }) {
  const config = DIRECTIONS[direction];
  const receive = direction === "receive";
  const [rows, setRows] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [historyReady, setHistoryReady] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [scope, setScope] = useState("outstanding");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("");
  const [due, setDue] = useState("");
  const [expanded, setExpanded] = useState("");
  const canRecord = workspace.can("finance.create");

  // Subscribe at parish scope; switching registers detaches both listeners.
  useEffect(() => {
    let active = true;
    setRows([]);
    setHistory([]);
    setLoading(true);
    setHistoryReady(false);
    setError("");
    setHistoryError("");
    const stop = config.subscribe(workspace, data => {
      if (active) { setRows(data); setLoading(false); setError(""); }
    }, err => {
      if (active) { setError(err.message); setLoading(false); }
    });
    const stopHistory = config.subscribeHistory(workspace, data => {
      if (active) { setHistory(data); setHistoryReady(true); setHistoryError(""); }
    }, err => {
      if (active) { setHistoryError(err.message); setHistoryReady(false); }
    });
    return () => {
      active = false;
      disposeSubscriptions(stop, stopHistory);
    };
  }, [workspace.organizationId, config]);

  const currentDate = today();
  const items = useMemo(() => rows.map(row => ({
    row, ...settlement(row, config, currentDate),
  })), [rows, config, currentDate]);

  // Aggregate the entire register, not just the currently filtered table.
  // Work in pesewas to avoid floating-point differences in summary balances.
  const totals = useMemo(() => {
    const sum = fn => items.reduce((n, item) => n + Math.round(fn(item) * 100), 0) / 100;
    return {
      committed: sum(item => Number(item.row.amount)),
      paid: sum(item => item.paid),
      balance: sum(item => item.balance),
      overdue: sum(item => item.overdue ? item.balance : 0),
      openCount: items.filter(item => item.balance > 0).length,
      settledCount: items.filter(item => item.status === "paid").length,
      overdueCount: items.filter(item => item.overdue).length,
    };
  }, [items]);

  const historyByRecord = useMemo(() => {
    const grouped = new Map();
    for (const entry of history) {
      const key = entry[config.historyId];
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(entry);
    }
    for (const entries of grouped.values()) {
      entries.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")) ||
        (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
    }
    return grouped;
  }, [history, config]);

  const categories = useMemo(() => [...new Map(rows
    .filter(row => row.categoryId)
    .map(row => [row.categoryId, row.itemCategory || row[config.accountField] || row.categoryId])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1])), [rows, config]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    // A record can be partially settled AND overdue. The overdue filter is
    // independent of progress, so neither fact hides the other.
    const filtered = items.filter(item => {
      const { row } = item;
      const matchesScope = scope === "settled" ? item.status === "paid" : item.balance > 0;
      const matchesStatus = scope === "settled" || status === "all" ||
        (status === "overdue" ? item.overdue : item.status === status);
      const matchesSearch = [row.description, row[config.personField], row.itemCategory, row[config.accountField]]
        .join(" ").toLowerCase().includes(q);
      return matchesScope && matchesStatus && matchesSearch &&
        (!category || row.categoryId === category) &&
        (!due || (row.dueDate && row.dueDate <= due));
    });
    const lastDate = row => historyReady ? historyByRecord.get(row.id)?.at(-1)?.date : undefined;
    return filtered.sort((a, b) => scope === "settled"
      ? String(lastDate(b.row) || b.row[config.dateField] || "").localeCompare(String(lastDate(a.row) || a.row[config.dateField] || ""))
      : Number(b.overdue) - Number(a.overdue) ||
        String(a.row.dueDate || "9999").localeCompare(String(b.row.dueDate || "9999")) ||
        String(b.row[config.dateField] || "").localeCompare(String(a.row[config.dateField] || "")));
  }, [items, config, scope, status, search, category, due, historyReady, historyByRecord]);

  function changeScope(next) {
    setScope(next);
    setStatus("all");
    setExpanded("");
  }

  function clearFilters() {
    setSearch("");
    setStatus("all");
    setCategory("");
    setDue("");
  }

  function rowProps(item) {
    const { row } = item;
    const entries = historyByRecord.get(row.id) || [];
    return {
      row, item, config, receive, entries,
      expanded: expanded === row.id,
      toggle: () => setExpanded(old => old === row.id ? "" : row.id),
      onSettle, canRecord,
      lastDate: historyReady ? entries.at(-1)?.date : undefined,
      ready: historyReady, error: historyError,
    };
  }

  const cards = [
    [receive ? "Outstanding to receive" : "Outstanding to pay", totals.balance, "text-primary", `${totals.openCount} outstanding`],
    ["Overdue amount", totals.overdue, totals.overdue ? "text-destructive" : "text-foreground", `${totals.overdueCount} overdue`],
    [receive ? "Total received" : "Total paid", totals.paid, "text-success", `${totals.settledCount} fully settled`],
    [receive ? "Total pledged" : "Total obligations", totals.committed, "text-foreground", "All recorded commitments"],
  ];

  return <div className="space-y-5 animate-page-enter">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="section-heading">{config.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{config.subtitle}</p>
      </div>
      {workspace.can(config.addPermission) && <button type="button" onClick={onAdd} className={primaryButton}><Plus size={16} /> {config.add}</button>}
    </div>

    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(([label, value, color, subtitle], i) => <div key={label} className={`surface-card min-w-0 p-4 sm:p-5 ${i === 0 ? "ring-1 ring-primary/20" : ""}`}>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className={`financial-value mt-2 break-words text-xl ${color}`}>{loading || error ? "—" : `GHS ${money(value)}`}</p>
        {!loading && !error && <p className="mt-1.5 text-xs text-muted-foreground">{subtitle}</p>}
      </div>)}
    </div>

    <section className="surface-card min-w-0 overflow-hidden">
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="section-heading flex items-center gap-2"><ClipboardList size={18} className="text-primary" /> {config.register}</h3>
          {!loading && !error && <p className="text-xs text-muted-foreground">{visible.length} {visible.length === 1 ? "record" : "records"} · Amounts in GHS</p>}
        </div>
        <nav aria-label="Settlement status" className="flex gap-2 border-b border-border">
          {[["outstanding", "Outstanding", totals.openCount], ["settled", "Settled", totals.settledCount]].map(([key, label, count]) =>
            <button type="button" key={key} aria-pressed={scope === key} onClick={() => changeScope(key)}
              className={`flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${scope === key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-primary"}`}>
              {label}<span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${scope === key ? "bg-primary/10 text-primary" : "bg-secondary text-muted-foreground"}`}>{loading || error ? "—" : count}</span>
            </button>)}
        </nav>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="min-w-0 text-xs font-medium text-muted-foreground">Search
            <div className="relative"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
              <input type="search" value={search} placeholder={`${config.person} or description`} className={`${fieldClass} pl-9`} onChange={e => setSearch(e.target.value)} />
            </div>
          </label>
          {scope === "outstanding" && <label className="min-w-0 text-xs font-medium text-muted-foreground">Status
            <select value={status} className={fieldClass} onChange={e => setStatus(e.target.value)}>
              <option value="all">All outstanding</option>
              <option value="unpaid">{config.statuses.unpaid}</option>
              <option value="partial">{config.statuses.partial}</option>
              <option value="overdue">Overdue</option>
            </select>
          </label>}
          <label className="min-w-0 text-xs font-medium text-muted-foreground">Category
            <select value={category} className={fieldClass} onChange={e => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {categories.map(([id, name]) => <option value={id} key={id}>{name}</option>)}
            </select>
          </label>
          <label className="min-w-0 text-xs font-medium text-muted-foreground">Due on or before
            <input type="date" value={due} className={fieldClass} onChange={e => setDue(e.target.value)} />
          </label>
        </div>
        {(search || status !== "all" || category || due) && <button type="button" onClick={clearFilters} className="text-xs font-medium text-primary hover:underline">Clear filters</button>}
      </div>

      {error ? <p role="alert" className="border-t border-border p-6 text-sm text-destructive">Unable to load the register: {error}</p>
        : loading ? <p role="status" className="border-t border-border py-12 text-center text-sm text-muted-foreground">Loading register…</p>
        : !visible.length ? <div className="border-t border-border px-4 py-12 text-center">
          <CheckCircle2 size={26} className="mx-auto mb-3 text-muted-foreground" />
          <p className="font-medium">{search || status !== "all" || category || due ? "No matching records" : scope === "settled" ? "No settled records yet" : "No outstanding funds"}</p>
          <p className="mt-1 text-sm text-muted-foreground">{scope === "settled" ? "Fully settled records and their history will appear here." : "Unpaid and partially settled records appear here."}</p>
        </div> : <>
          {/* The same rows become stacked cards on small screens so users
              can read amounts and settlement status without horizontal scrolling. */}
          <div className="hidden overflow-x-auto border-t border-border lg:block">
            <table className="w-full min-w-[940px] text-left text-sm">
              <thead className="bg-secondary/60 text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">{config.record} / {config.person.toLowerCase()}</th>
                  <th scope="col" className="px-3 py-3 font-medium whitespace-nowrap">{config.dueLabel}</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">{config.amount}</th>
                  <th scope="col" className="px-3 py-3 font-medium">{config.settled}</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Outstanding</th>
                  <th scope="col" className="px-3 py-3 font-medium">Status</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visible.map(item => {
                  const props = rowProps(item);
                  return <Fragment key={item.row.id}>
                    <tr className="align-middle transition-colors hover:bg-secondary/20">
                      <td className="min-w-[165px] px-4 py-4"><RecordIdentity {...props} /></td>
                      <td className="px-3 py-4"><RecordDates {...props} /></td>
                      <td className={`px-3 py-4 text-right ${amountClass}`}>{money(item.row.amount)}</td>
                      <td className="px-3 py-4"><Progress {...props} /></td>
                      <td className={`px-3 py-4 text-right font-semibold ${amountClass} ${item.balance > 0 ? "text-foreground" : "text-muted-foreground"}`}>{money(item.balance)}</td>
                      <td className="px-3 py-4"><Status {...props} /></td>
                      <td className="px-4 py-4"><Actions {...props} /></td>
                    </tr>
                    {props.expanded && <tr><td colSpan={7} className="bg-secondary/20 p-4"><HistoryPanel {...props} /></td></tr>}
                  </Fragment>;
                })}
              </tbody>
            </table>
          </div>
          <div className="space-y-3 border-t border-border p-3 sm:p-4 lg:hidden">
            {visible.map(item => {
              const props = rowProps(item);
              return <article key={item.row.id} className="rounded-xl border border-border bg-card p-4 space-y-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <RecordIdentity {...props} />
                  <Status {...props} />
                </div>
                <div className="grid grid-cols-2 gap-3 rounded-lg bg-secondary/40 p-3">
                  <div><p className="text-xs text-muted-foreground">{config.amount} (GHS)</p><p className="mt-1 font-semibold tabular-nums">{money(item.row.amount)}</p></div>
                  <div><p className="text-xs text-muted-foreground">Outstanding (GHS)</p><p className="mt-1 font-semibold tabular-nums">{money(item.balance)}</p></div>
                  <div className="col-span-2"><p className="mb-1.5 text-xs text-muted-foreground">{config.settled} (GHS)</p><Progress {...props} /></div>
                </div>
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div><p className="mb-1 text-xs text-muted-foreground">{config.dueLabel}</p><RecordDates {...props} /></div>
                  <Actions {...props} />
                </div>
                {props.expanded && <HistoryPanel {...props} />}
              </article>;
            })}
          </div>
        </>}
    </section>
  </div>;
}

// Data entry officers continue using the settlement selectors in their
// existing income and expense forms; this component does not change access.
export default function OutstandingObligationsTab() {
  const workspace = useOrganization();
  const [tab, setTab] = useState("receive");
  const [form, setForm] = useState(null);
  if (form?.kind === "pledge" && workspace.can("finance.create")) return <IncomeForm initialPledge onBack={() => setForm(null)} />;
  if (form?.kind === "obligation" && workspace.can("obligations.manage")) return <ObligationForm onBack={() => setForm(null)} />;
  if ((form?.kind === "pay" || form?.kind === "receive") && workspace.can("finance.create")) {
    return <FundSettlementForm direction={form.kind} initialId={form.id} onBack={() => setForm(null)} />;
  }
  return <div className="page-container min-w-0 space-y-6 animate-page-enter">
    <div>
      <p className="eyebrow text-primary">Parish finances</p>
      <h1 className="page-heading">Outstanding Funds</h1>
      <p className="page-description">Manage expected contributions and commitments separately from actual cash balances.</p>
    </div>
    <nav aria-label="Outstanding funds sections" className="inline-grid max-w-full grid-cols-2 gap-1 rounded-xl bg-secondary/60 p-1">
      {[["receive", "Funds to receive"], ["pay", "Funds to pay"]].map(([key, label]) =>
        <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}
          className={`rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors sm:px-4 ${tab === key ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-primary"}`}>{label}</button>)}
    </nav>
    <FundsRegister key={`${workspace.organizationId}:${tab}`} workspace={workspace} direction={tab}
      onAdd={() => setForm({ kind: tab === "receive" ? "pledge" : "obligation" })}
      onSettle={id => setForm({ kind: tab, id })} />
  </div>;
}
