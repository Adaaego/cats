import { transferMovement } from "../Lib/walletTransfers";
import { receivablesAtDate, obligationsAtDate } from "../Lib/outstandingFundsService";
import { exportTitle, printWithTitle } from "../Lib/exportNaming";
import { createWorkspaceScope } from "../Lib/firestoreScope";
import { useOrganization } from "../firebase/organizationContext";
import { disposeSubscriptions } from "../Lib/disposeSubscriptions";
import { useEffect, useMemo, useState } from "react";
import { Printer } from "lucide-react";
import { onSnapshot } from "firebase/firestore";
import { subscribeToServiceRecords } from "../Lib/serviceRecords";
import { serviceWalletName } from "../Lib/serviceWallets";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const YEARS = Array.from({ length: 41 }, (_, i) => 2000 + i);
const money = (n) => Number(n).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateLabel = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const clean = (v) => typeof v === "string" && !["", "undefined", "null"].includes(v.trim().toLowerCase()) ? v.trim() : "";
const parseDate = (v) => {
  if (!v) return null;
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y,m,d] = v.split("-").map(Number);
    const date = new Date(y,m-1,d);
    return date.getFullYear() === y && date.getMonth() === m-1 && date.getDate() === d ? date : null;
  }
  const d = typeof v.toDate === "function" ? v.toDate() : new Date(v);
  return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
const total = (rows, type) => rows.filter(r => r.type === type).reduce((sum,r) => sum + r.amount,0);
const net = (rows) => total(rows,"income") - total(rows,"expense");
const inRange = (rows,start,end) => rows.filter(r => r.date >= start && r.date <= end);
// Sunday–Saturday weeks, clipped to the selected calendar month.
const getWeeks = (year, month) => {
  const end = new Date(year,month+1,0).getDate();
  const weeks = [];
  for (let day=1; day<=end;) {
    const start = new Date(year,month,day);
    const last = Math.min(end,day+6-start.getDay());
    weeks.push({start,end:new Date(year,month,last)});
    day=last+1;
  }
  return weeks;
};
const MonthlyReportsTab = () => {
  // The dashboard remounts when the authenticated workspace changes.
  const workspace = useOrganization();
  const scope = createWorkspaceScope(workspace);
  const now = new Date();
  const [reportView,setReportView] = useState("detailed");
  const [annual,setAnnual] = useState(false);
  const parishName = workspace.organization?.name || "Parish";
  const [selectedMonth,setSelectedMonth] = useState(now.getMonth());
  const [selectedYear,setSelectedYear] = useState(now.getFullYear());
  const [serviceRecords,setServiceRecords] = useState([]);
  const [incomes,setIncomes] = useState([]);
  const [expenses,setExpenses] = useState([]);
  const [loadingServices,setLoadingServices] = useState(true);
  const [loadingIncomes,setLoadingIncomes] = useState(true);
  const [loadingExpenses,setLoadingExpenses] = useState(true);
  const [positionData,setPositionData] = useState({});
  const [positionError,setPositionError] = useState(false);
  const [receivableError,setReceivableError] = useState(false);
  useEffect(() => {
    const stops = ["wallets", "unified_ledger", "wallet_transfers", "outstanding_obligations", "obligation_payments", "outstanding_receivables", "receivable_receipts"].map(name => onSnapshot(scope.collection(name), snap => {
      setPositionData(old => ({...old, [name]: snap.docs.map(d => ({...d.data(), id:d.id}))}));
    }, error => { console.error("Unable to load financial position", error); if (["outstanding_receivables", "receivable_receipts"].includes(name)) setReceivableError(true); else setPositionError(true); }));
    return () => disposeSubscriptions(...stops);
  }, []);
  const [loadError,setLoadError] = useState(false);
  useEffect(() => {
    const unsubscribeServices = subscribeToServiceRecords(workspace, 
      (data) => {
        setServiceRecords(data);
        setLoadingServices(false);
      },
      (error) => {
        console.error("Error loading service records:", error);
        setLoadError(true);
        setLoadingServices(false);
      }
    );

    const unsubscribeIncomes = onSnapshot(
      scope.collection("incomes"),
      (snapshot) => {
        setIncomes(snapshot.docs.map((doc) => ({ id: doc.id, type: "income", ...doc.data() })));
        setLoadingIncomes(false);
      },
      (error) => {
        console.error("Error loading incomes:", error);
        setLoadError(true);
        setLoadingIncomes(false);
      }
    );

    const unsubscribeExpenses = onSnapshot(
      scope.collection("expenses"),
      (snapshot) => {
        setExpenses(snapshot.docs.map((doc) => ({ id: doc.id, type: "expense", ...doc.data() })));
        setLoadingExpenses(false);
      },
      (error) => {
        console.error("Error loading expenses:", error);
        setLoadError(true);
        setLoadingExpenses(false);
      }
    );

    return () => {
      // Attempt every cleanup even if one Firestore listener fails to detach.
      disposeSubscriptions(unsubscribeServices, unsubscribeIncomes, unsubscribeExpenses);
    };
  }, []);

  // Use the same source collections and service breakdown as the Financial Ledger.
  const { rows, invalidCount } = useMemo(() => {
    const rows = [];
    let invalidCount = 0;
    const add = (record, type, description, item, amount, key) => {
      const date = parseDate(record.date);
      const value = Number(amount ?? 0);
      if (!date || !Number.isFinite(value)) { invalidCount++; return; }
      rows.push({ id: `${type}-${record.id}-${key}`, date, type, description, item, amount: value, wallet: clean(serviceWalletName(record)) });
    };
    serviceRecords.forEach(r => {
      // Group by the account snapshot while retaining individual descriptions.
      if (r.collections) {
        r.collections.forEach(c => { if (c.amount) add(r, "income", c.collectionName, c.accountName, c.amount, c.collectionFieldId); });
        return;
      }
      const sunday = r.serviceType === "sunday";
      [["offering",sunday ? "Sunday Service Offering" : "Other Services & Events"], ["childrenOffering","Children's Offering"], ["contributions","Contributions"], ["tithe","Tithes"]].forEach(([key,label]) => {
        if (Number(r[key] || 0) !== 0) add(r,"income",label,label,r[key],key);
      });
    });
    incomes.forEach(r => add(r,"income",clean(r.description) || clean(r.incomeType) || "Income",clean(r.incomeType) || clean(r.description) || "Unclassified",r.amount,"manual"));
    expenses.forEach(r => add(r,"expense",clean(r.description) || clean(r.expenseType) || "Expense",clean(r.expenseType) || clean(r.description) || "Unclassified",r.amount,"manual"));
    return {rows: rows.sort((a,b)=>a.date-b.date),invalidCount};
  },[serviceRecords,incomes,expenses]);
  const start = new Date(selectedYear,annual ? 0 : selectedMonth,1);
  const periodEnd = new Date(selectedYear,annual ? 12 : selectedMonth+1,0);
  const end = new Date(Math.min(periodEnd.getTime(), parseDate(now).getTime()));
  const previousStart = annual ? new Date(selectedYear-1,0,1) : new Date(selectedYear,selectedMonth-1,1);
  const previousEnd = annual ? new Date(selectedYear-1,11,31) : new Date(selectedYear,selectedMonth,0);
  const current = inRange(rows,start,end);
  const previous = inRange(rows,previousStart,previousEnd);
  const ytd = inRange(rows,new Date(selectedYear,0,1),end);

  const income = total(current,"income");
  const expense = total(current,"expense");
  const movement = income-expense;
  // Reconstruct balances from opening deposits and dated ledger movements, not today's balance.
  const positionReady = !positionError && ["wallets", "unified_ledger", "wallet_transfers", "outstanding_obligations", "obligation_payments"].every(k => Array.isArray(positionData[k]));
  const wallets = positionData.wallets || [];
  const ledger = positionData.unified_ledger || [];
  const transfers = positionData.wallet_transfers || [];
  const obligations = positionData.outstanding_obligations || [];
  const payments = positionData.obligation_payments || [];
  const validNumber = v => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
  const validLedger = ledger.every(l => parseDate(l.date) && validNumber(l.amount) && Number(l.amount)>=0 && ["income","expense"].includes(l.entryType) && wallets.some(w=>w.id===l.walletId));
  // Both sides of a transfer are reconstructed at its original date. Fees
  // are already in the expense ledger, so they must not be deducted twice.
  const validTransfers = transfers.every(t => parseDate(t.date) && validNumber(t.amount) &&
    Number(t.amount) >= 0 && t.fromWalletId !== t.toWalletId &&
    wallets.some(w => w.id === t.fromWalletId) && wallets.some(w => w.id === t.toWalletId));
  const walletBalance = (w, cutoff) => {
    const created = parseDate(w.createdAt);
    if (!created || !validNumber(w.openingBalance) || !validLedger || !validTransfers) return null;
    const entries = ledger.filter(l=>l.walletId===w.id);
    const sum = list => list.reduce((n,l)=>n+(l.entryType==="income"?1:-1)*Number(l.amount),0);
    const reconstructed = Number(w.openingBalance)+sum(entries)+transferMovement(transfers,w.id);
    const stored = w.currentBalance ?? w.value ?? w.balance;
    if (!validNumber(stored) || Math.abs(reconstructed-Number(stored))>0.01) return null;
    return (created<=cutoff?Number(w.openingBalance):0)+sum(entries.filter(l=>parseDate(l.date)<=cutoff)) + transferMovement(transfers,w.id,t=>parseDate(t.date)<=cutoff);
  };
  const openingDate = new Date(start.getFullYear(),start.getMonth(),start.getDate()-1);
  const cashRows = wallets.filter(w=>!parseDate(w.createdAt)||parseDate(w.createdAt)<=end||ledger.some(l=>l.walletId===w.id&&parseDate(l.date)<=end)).map(w=>({id:w.id,name:w.name,balance:walletBalance(w,end)}));
  const openingValues = wallets.map(w=>walletBalance(w,openingDate));
  const cashKnown = positionReady && validLedger && validTransfers && cashRows.every(w=>w.balance!==null) && openingValues.every(v=>v!==null) && start<=end;
  const opening = cashKnown ? openingValues.reduce((a,b)=>a+b,0) : null;
  const closing = cashKnown ? cashRows.reduce((a,b)=>a+b.balance,0) : null;
  const openingDeposits = cashKnown ? wallets.filter(w=>parseDate(w.createdAt)>=start&&parseDate(w.createdAt)<=end).reduce((n,w)=>n+Number(w.openingBalance),0) : null;
  const difference = cashKnown ? closing-opening-movement-openingDeposits : null;
  const cutoff = `${end.getFullYear()}-${String(end.getMonth()+1).padStart(2,"0")}-${String(end.getDate()).padStart(2,"0")}`;
  const bills = positionReady && start <= end ? obligationsAtDate(obligations, payments, cutoff) : null;
  const obligationsKnown = bills !== null;
  const owed = obligationsKnown ? bills.reduce((n,o)=>n+o.balance,0) : null;
  const receivablesReady = !receivableError && Array.isArray(positionData.outstanding_receivables) && Array.isArray(positionData.receivable_receipts);
  const receivables = receivablesReady && start <= end ? receivablesAtDate(positionData.outstanding_receivables, positionData.receivable_receipts, cutoff) : null;
  const expected = receivables === null ? null : receivables.reduce((sum,row)=>sum+row.balance,0);
  const showMoney = v => v===null ? "Unavailable" : money(v);
  // Annual reports group by calendar month; monthly reports retain their weekly breakdown.
  const weeks = annual ? MONTHS.map((label,i)=>({label,start:new Date(selectedYear,i,1),end:new Date(selectedYear,i+1,0)})) : getWeeks(selectedYear,selectedMonth);
  const period = annual ? String(selectedYear) : `${MONTHS[selectedMonth]} ${selectedYear}`;
  const titles = {detailed:annual ? "Detailed Annual Accounts" : "Detailed Monthly Accounts", comparative:annual ? "Annual Comparative Summary" : "Monthly Comparative Summary", closing:"Closing Accounts"};
  const comparative = (type) => {
    const names = [...new Set([...previous,...ytd].filter(r=>r.type===type).map(r=>r.item))].sort((a,b)=>a.localeCompare(b));
    return names.map(name=>({name,values:(annual ? [previous,current] : [previous,current,ytd]).map(group=>total(group.filter(r=>r.item===name),type))}));
  };
  const handlePrint = () => {
    printWithTitle(exportTitle(workspace, titles[reportView], period));
  };
  if (loadingServices || loadingIncomes || loadingExpenses) return <p className="py-12 text-center text-muted-foreground">Loading report...</p>;
  if (loadError) return <p role="alert" className="surface-card p-5 text-destructive">Unable to load all financial records. Reload before preparing accounts.</p>;
  const tableClass = "w-full text-sm border-collapse report-table";
  const cell = "px-3 py-2 border-b border-border";
  const numberCell = `${cell} text-right tabular-nums whitespace-nowrap`;

  return <div className="space-y-5 animate-page-enter">
    <style>{`
      @page { size: A4 portrait; margin: 0; }
      @media print {
        html, body { height:auto !important; overflow:visible !important; background:white !important; }
        body *:not(.accounts-print):not(.accounts-print *):not(:has(.accounts-print)) { display:none !important; }
        body *:has(.accounts-print) { display:block !important; position:static !important; width:auto !important; max-width:none !important; height:auto !important; max-height:none !important; overflow:visible !important; margin:0 !important; padding:0 !important; transform:none !important; animation:none !important; }
        .accounts-print, .accounts-print * { print-color-adjust:exact; -webkit-print-color-adjust:exact; box-shadow:none !important; animation:none !important; transform:none !important; }
        .accounts-print .text-destructive { color:#b91c1c !important; }
        .accounts-print .text-success { color:#166534 !important; }
        .accounts-print { border:0 !important; padding:12mm !important; border-radius:0 !important; }
        .accounts-print .overflow-x-auto { overflow:visible !important; }
        .accounts-print table { width:100% !important; min-width:0 !important; font-size:10pt !important; }
        .accounts-print th, .accounts-print td { padding:5px !important; }
        .accounts-print thead { display:table-header-group; }
        .accounts-print tr, .report-signoff { break-inside:avoid; }
        .accounts-print tfoot { display:table-row-group; }
        .accounts-print h3 { break-after:avoid; }
      }
    `}</style>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow text-primary mb-2">Parish finances</p><h2 className="page-heading">Financial Reports</h2><p className="page-description mt-2">Prepare monthly or annual accounts and comparative statements.</p></div><button type="button" disabled={invalidCount>0 || !positionReady || !receivablesReady || start>end} onClick={handlePrint} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"><Printer size={16}/>Print report</button></div>
    <p className="text-xs text-muted-foreground print:hidden">In the print dialog, turn off headers and footers if your browser displays the page URL.</p>
    <div className="surface-card p-4 flex flex-wrap gap-4 items-end">
      <label className="flex flex-col gap-1 text-sm font-medium">Report<select className="rounded-lg border border-input bg-card p-2" value={reportView} onChange={e=>setReportView(e.target.value)}>{Object.entries(titles).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label className="flex flex-col gap-1 text-sm font-medium">Period<select className="rounded-lg border border-input bg-card p-2" value={annual ? "annual" : "monthly"} onChange={e=>setAnnual(e.target.value === "annual")}><option value="monthly">Monthly</option><option value="annual">Full year</option></select></label>
      {!annual && <label className="flex flex-col gap-1 text-sm font-medium">Month<select className="rounded-lg border border-input bg-card p-2" value={selectedMonth} onChange={e=>setSelectedMonth(Number(e.target.value))}>{MONTHS.map((m,i)=><option key={m} value={i}>{m}</option>)}</select></label>}
      <label className="flex flex-col gap-1 text-sm font-medium">Year<select className="rounded-lg border border-input bg-card p-2" value={selectedYear} onChange={e=>setSelectedYear(Number(e.target.value))}>{YEARS.map(y=><option key={y}>{y}</option>)}</select></label>
    </div>
    {invalidCount>0 && <p role="alert" className="rounded-lg bg-warning-soft p-3 text-warning text-sm">{invalidCount} entries have invalid dates or amounts. Correct them before printing.</p>}
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{[["Total income",income,"text-success"],["Total expenditure",expense,"text-destructive"],[movement<0?"Deficit":"Surplus / net movement",movement,movement<0?"text-destructive":"text-primary"]].map(([label,value,tone])=><div key={label} className="surface-card p-4"><p className="text-sm text-muted-foreground">{label}</p><p className={`financial-value text-2xl mt-2 ${tone}`}>GH₵{money(value)}</p></div>)}</div>
    <article className="accounts-print surface-card p-4 sm:p-7 space-y-5">
      <p className="text-right text-xs text-muted-foreground">{parishName} · {period}</p>
      <div className="text-center border-b border-border pb-4">{workspace.logoUrl && <img src={workspace.logoUrl} alt="Parish logo" className="mx-auto mb-2 h-16 w-16 object-contain" onError={e=>{e.currentTarget.hidden=true;}} />}<p className="font-bold text-primary text-lg">{parishName}</p><h3 className="font-semibold text-lg mt-2">{titles[reportView]}</h3><p className="text-sm text-muted-foreground">For the period {dateLabel(start)} – {dateLabel(end)} · Amounts in GHS</p></div>
      {reportView === "detailed" && <>
        <div className="overflow-x-auto">
          <table className={`${tableClass} min-w-[620px]`}>
            <thead><tr className="text-muted-foreground">
              <th className={`${cell} text-left`}>Date</th>
              <th className={`${cell} text-left`}>Item / activity</th>
              <th className={numberCell}>Income</th>
              <th className={numberCell}>Expense</th>
              <th className={numberCell}>Balance</th>
            </tr></thead>
            <tbody>
              {weeks.map((week, i) => {
                const group = inRange(current, week.start, week.end);
                return group.length > 0 ? <WeekRows key={i} {...{week, i, group, cell, numberCell}} /> : null;
              })}
              {current.length === 0 && <tr><td colSpan={5} className={`${cell} py-8 text-center text-muted-foreground`}>No transactions recorded for this period.</td></tr>}
            </tbody>
            <tfoot><tr className="bg-secondary font-bold">
              <td colSpan={2} className={cell}>Grand total</td>
              <td className={`${numberCell} text-success`}>{money(income)}</td>
              <td className={`${numberCell} text-destructive`}>{money(expense)}</td>
              <td className={`${numberCell} ${movement < 0 ? "text-destructive" : "text-success"}`}>{money(movement)}</td>
            </tr></tfoot>
          </table>
        </div>
        <div className="rounded-xl bg-sidebar text-sidebar-foreground p-4 flex flex-wrap items-center justify-between gap-3">
          <div><p className="font-semibold">{movement < 0 ? annual ? "Annual deficit" : "Monthly deficit" : movement > 0 ? annual ? "Annual surplus" : "Monthly surplus" : annual ? "Annual net movement" : "Monthly net movement"}</p><p className="text-xs opacity-80">Based on recorded transactions</p></div>
          <p className="financial-value text-2xl">GH₵{money(Math.abs(movement))}</p>
        </div>
      </>}
      {reportView==="comparative" && ["income","expense"].map(type=><section key={type} className="space-y-2"><h3 className="section-heading">{type==="income"?"Income":"Expenditure"}</h3><div className="overflow-x-auto"><table className={tableClass}><thead className="bg-secondary"><tr><th className={`${cell} text-left`}>Item</th>{[annual ? String(selectedYear-1) : `${MONTHS[previousStart.getMonth()]} ${previousStart.getFullYear()}`,period,...(annual ? [] : ["Year to date"])].map(h=><th key={h} className={numberCell}>{h}</th>)}</tr></thead><tbody>{comparative(type).map(r=><tr key={r.name}><td className={cell}>{r.name}</td>{r.values.map((v,i)=><td key={i} className={`${numberCell} ${type === "expense" ? "text-destructive" : "text-success"}`}>{money(v)}</td>)}</tr>)}<tr className="bg-secondary font-semibold"><td className={cell}>Total</td>{(annual ? [previous,current] : [previous,current,ytd]).map((g,i)=><td key={i} className={`${numberCell} ${type === "expense" ? "text-destructive" : "text-success"}`}>{money(total(g,type))}</td>)}</tr></tbody></table></div></section>)}
      <section className="space-y-3"><h3 className="section-heading">Final accounts as at {dateLabel(end)}</h3>
        <table className={tableClass}><tbody>{[["Balance brought forward",opening],["Income",income],["Expenditure",-expense],["Surplus / deficit",movement],["Opening deposits into new wallets",openingDeposits],["Unreconciled difference",difference],["Closing balance",closing]].map(([label,value],i)=><tr key={label} className={i===6?"bg-secondary font-bold":""}><td className={cell}>{label}</td><td className={`${numberCell} ${i===2?"text-destructive":""}`}>{showMoney(value)}</td></tr>)}</tbody></table>
        {!cashKnown && <p className="text-sm text-muted-foreground">Historical cash balances unavailable: wallet opening data or ledger reconciliation is incomplete.</p>}
        {difference!==null && Math.abs(difference)>0.01 && <p role="alert" className="text-sm text-destructive">Recorded income and expenditure do not reconcile with wallet movements. Review the difference before signing.</p>}
      </section>
      <section className="space-y-2"><h3 className="section-heading">Final cash analysis</h3><table className={tableClass}><tbody>{cashRows.map(w=><tr key={w.id}><td className={cell}>{w.name}</td><td className={numberCell}>{showMoney(positionReady?w.balance:null)}</td></tr>)}<tr className="font-bold bg-secondary"><td className={cell}>Total cash and bank balances</td><td className={numberCell}>{showMoney(closing)}</td></tr></tbody></table></section>
      <section className="space-y-2">
        <h3 className="section-heading">Outstanding contributions</h3>
        <table className={tableClass}><tbody>
          {receivables?.map(row => <tr key={row.id}><td className={cell}>{row.name} · {row.donor}</td><td className={numberCell}>{money(row.balance)}</td></tr>)}
          <tr className="bg-secondary font-semibold"><td className={cell}>Total funds to receive</td><td className={numberCell}>{showMoney(expected)}</td></tr>
        </tbody></table>
        <p className="text-xs text-muted-foreground">Expected receipts are excluded from cash, income and available funds until received.</p>
        {receivables === null && <p className="text-sm text-muted-foreground">Outstanding contribution history unavailable until receipt data is complete.</p>}
      </section>
      <section className="space-y-2"><h3 className="section-heading">Outstanding obligations</h3><table className={tableClass}><tbody>{obligationsKnown && bills.map(o=><tr key={o.id}><td className={cell}>{o.name}</td><td className={`${numberCell} text-destructive`}>{money(o.balance)}</td></tr>)}<tr className="font-bold"><td className={cell}>Total outstanding obligations</td><td className={`${numberCell} text-destructive`}>{showMoney(owed)}</td></tr><tr className="font-bold bg-secondary"><td className={cell}>Net available funds</td><td className={numberCell}>{showMoney(closing===null||owed===null?null:closing-owed)}</td></tr></tbody></table>{!obligationsKnown && <p className="text-sm text-muted-foreground">Historical obligations unavailable until payment history is complete.</p>}</section>
      <div className="report-signoff grid grid-cols-2 gap-8 pt-10 text-xs text-muted-foreground"><div className="border-t border-border pt-2">Prepared by / Date</div><div className="border-t border-border pt-2">Reviewed by / Date</div></div>
    </article>
  </div>;
};

function WeekRows({ week, i, group, cell, numberCell }) {
  const movement = net(group);
  return <>
    <tr className="font-semibold text-primary"><td className={`${cell} pt-5`} colSpan={5}>{week.label || `Week ${i + 1}`} · {dateLabel(week.start)} – {dateLabel(week.end)}</td></tr>
    {group.map(r => <tr key={r.id}>
      <td className={`${cell} whitespace-nowrap`}>{dateLabel(r.date)}</td>
      <td className={cell}>{r.description}</td>
      <td className={`${numberCell} text-success`}>{r.type === "income" ? money(r.amount) : "—"}</td>
      <td className={`${numberCell} text-destructive`}>{r.type === "expense" ? money(r.amount) : "—"}</td>
      <td className={numberCell}>—</td>
    </tr>)}
    <tr className="font-semibold border-t border-border">
      <td className={cell} colSpan={2}>{week.label || `Week ${i + 1}`} subtotal</td>
      <td className={`${numberCell} text-success`}>{money(total(group, "income"))}</td>
      <td className={`${numberCell} text-destructive`}>{money(total(group, "expense"))}</td>
      <td className={`${numberCell} ${movement < 0 ? "text-destructive" : "text-success"}`}>{money(movement)}</td>
    </tr>
  </>;
}
export default MonthlyReportsTab;
