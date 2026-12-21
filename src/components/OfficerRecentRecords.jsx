import { useEffect, useMemo, useState } from "react";
import { onSnapshot, query, where } from "firebase/firestore";
import { createWorkspaceScope } from "../Lib/firestoreScope";
import { serviceWalletName } from "../Lib/serviceWallets";

const collections = ["incomes", "expenses", "service-records", "outstanding_receivables"];
const labels = { pledge: "Pledge recorded", income: "Income", expense: "Expense", sunday: "Sunday Service", midweek: "Midweek Service", special: "Special Service / Event" };
const money = new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS" });

// Service records store individual collections of money rather than a single
// amount in every case. Use the same offering fields saved by the callable.
function normalizeRecord(collection, snapshot) {
  const data = snapshot.data();
  const kind = collection === "outstanding_receivables" ? "pledge" : collection === "incomes" ? "income" : collection === "expenses" ? "expense" : data.serviceType || ({ "sunday-service": "sunday", "mid-week-service": "midweek", "special-service": "special" }[data.type]);
  const amount = kind === "sunday" ? data.totalAmount ?? [data.offering, data.childrenOffering, data.contributions, data.tithe].reduce((sum, value) => sum + Number(value || 0), 0) : collection === "service-records" ? (data.totalAmount ?? data.offering) : data.amount;
  return { ...data, key: `${collection}/${snapshot.id}`, kind, amount, submittedAt: data.timestamp?.toMillis?.() ?? data.createdAt?.toMillis?.() ?? 0 };
}

function formatDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return "Date unavailable";
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export default function OfficerRecentRecords({ workspace, uid }) {
  const [sources, setSources] = useState({});
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [visible, setVisible] = useState(20);
  const [retry, setRetry] = useState(0);
  const scope = useMemo(() => createWorkspaceScope(workspace), [workspace]);

  useEffect(() => {
    setSources({});
    if (!uid) return;
    let active = true;
    // Query each existing financial collection by the authenticated UID.
    // Do not load parish-wide records and filter them in the browser.
    const unsubscribes = collections.map((name) => onSnapshot(
      query(scope.collection(name), where("submittedByUid", "==", uid)),
      (snapshot) => {
        if (active) setSources((previous) => ({ ...previous, [name]: { records: snapshot.docs.map((doc) => normalizeRecord(name, doc)) } }));
      },
      (error) => {
        console.error(`Unable to load officer history from ${name}:`, error);
        if (active) setSources((previous) => ({ ...previous, [name]: { error: true, records: [] } }));
      },
    ));
    return () => {
      active = false;
      unsubscribes.forEach((unsubscribe) => unsubscribe());
    };
  }, [scope, uid, retry]);

  const loading = collections.some((name) => !sources[name]);
  const failed = collections.some((name) => sources[name]?.error);
  const records = collections.flatMap((name) => sources[name]?.records || []).sort((a, b) => b.submittedAt - a.submittedAt || String(b.date || "").localeCompare(String(a.date || "")) || a.key.localeCompare(b.key));
  const term = search.trim().toLowerCase();
  const filtered = records.filter((record) => (filter === "all" || record.kind === filter) && [labels[record.kind], record.incomeType, record.expenseType, record.eventName, record.donor, record.description, record.recordedBy, record.approvedBy, serviceWalletName(record), record.date, record.itemCategory].some((value) => String(value || "").toLowerCase().includes(term)));

  return (
    <section className="surface-card min-w-0 space-y-4 p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-semibold">Recent Records</h2>
        <p className="text-sm text-muted-foreground">Your submitted records, most recent first. Contact your administrator for corrections.</p>
      </div>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <label className="min-w-0 space-y-1 text-sm">
          <span>Record type</span>
          <select className="block w-full min-w-0 rounded-lg border border-border bg-background p-2.5" value={filter} onChange={(event) => { setFilter(event.target.value); setVisible(20); }}>
            <option value="all">All records</option>
            {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="min-w-0 space-y-1 text-sm">
          <span>Search records</span>
          <input type="search" className="block w-full min-w-0 rounded-lg border border-border bg-background p-2.5" placeholder="Name, item, wallet or date" value={search} onChange={(event) => { setSearch(event.target.value); setVisible(20); }} />
        </label>
      </div>
      {loading && <p role="status" className="text-sm text-muted-foreground">Loading your records…</p>}
      {failed && <div role="alert" className="space-y-2 text-sm text-destructive"><p>Some records could not be loaded. Check your connection or ask your administrator to verify history permissions.</p><button type="button" className="rounded-lg border border-border px-3 py-2" onClick={() => setRetry((value) => value + 1)}>Retry</button></div>}
      {!loading && !failed && !filtered.length && <p className="py-6 text-center text-sm text-muted-foreground">{records.length ? "No matching records." : "You have not submitted any records yet."}</p>}
      {!!filtered.length && <p className="text-xs text-muted-foreground">Showing {Math.min(visible, filtered.length)} of {filtered.length}{failed ? " loaded" : ""} records</p>}
      <div className="space-y-3">
        {filtered.slice(0, visible).map((record) => (
          <article key={record.key} className="min-w-0 space-y-2 rounded-xl border border-border p-3 sm:p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="break-words font-semibold">{labels[record.kind] || "Service record"}</p>
                <p className="break-words text-sm text-muted-foreground">{record.description || record.incomeType || record.expenseType || record.eventName || (record.serviceNumber ? `Service ${record.serviceNumber}` : "")}</p>
              </div>
              <p className={`font-semibold tabular-nums ${record.kind === "expense" ? "text-destructive" : "text-primary"}`}>{record.kind === "pledge" ? "Pledged: " : ""}{record.amount != null && Number.isFinite(Number(record.amount)) ? money.format(Number(record.amount)) : "—"}</p>
            </div>
            <div className="grid gap-1 text-sm text-muted-foreground sm:grid-cols-2">
              <p>Record date: {formatDate(record.date)}</p>
              <p className="break-words">{record.kind === "expense" ? "Approved by" : "Recorded by"}: {record.kind === "expense" ? record.approvedBy || "—" : record.recordedBy || "—"}</p>
              {record.kind === "pledge" ? <><p className="break-words">Donor: {record.donor || "—"}</p><p>Outstanding: {money.format(Number(record.outstandingAmount || 0))} · not cash income</p></> : <p className="break-words">{record.walletAllocationVersion === 1 ? "Wallets" : "Wallet"}: {serviceWalletName(record) || "—"}</p>}
              <p>Submitted: {record.submittedAt ? new Date(record.submittedAt).toLocaleString("en-GB") : "—"}</p>
            </div>
          </article>
        ))}
      </div>
      {visible < filtered.length && <button type="button" className="w-full rounded-lg border border-border p-3 text-sm font-semibold" onClick={() => setVisible((value) => value + 20)}>Show more records</button>}
    </section>
  );
}
