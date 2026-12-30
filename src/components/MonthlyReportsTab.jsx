import { formatDisplayDate, formatMoneyNumber as money, formatCurrency } from "../Lib/displayFormats";
import { buildToDateComparative } from "../Lib/toDateBalances";
import { useToDateBalances, useToDateAccountItems } from "../Lib/toDateBalancesService";
import ReportingPeriodsGate from "./ReportingPeriodsGate";
import { dateKey, todayDate, localDate, addDays, reportingWeek, reportingMonth, reportingMonths, reportingMonthForDate, throughToday, splitReportingWeeks, formatReportingRange } from "../Lib/reportingPeriods";
import { assessmentAccounting, assessmentLabel, assessmentPeriodSummary, isAssessmentSettlement, cashBridge } from "../Lib/assessmentReporting";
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
// Reporting calculations use local calendar days; format their keys, not shifted timestamps.
const dateLabel = d => formatDisplayDate(dateKey(d));
const clean = (v) => typeof v === "string" && !["", "undefined", "null"].includes(v.trim().toLowerCase()) ? v.trim() : "";
const parseDate = value => {
  const key = dateKey(value);
  return key ? localDate(key) : null;
};
const total = (rows, type) => rows.filter(r => r.type === type).reduce((sum,r) => sum + Math.round(r.amount*100),0)/100;
const net = (rows) => total(rows,"income") - total(rows,"expense");
const inRange = (rows,start,end) => rows.filter(r => r.date >= start && r.date <= end);
const MonthlyReportsTab = ({ reportingPeriods }) => {
  // The dashboard remounts when the authenticated workspace changes.
  const workspace = useOrganization();
  const scope = createWorkspaceScope(workspace);
  const now = new Date();
  const today = todayDate(now);
  const currentMonth = reportingMonthForDate(today, reportingPeriods);
  const [weekDate,setWeekDate] = useState(today);
  const [reportView,setReportView] = useState("detailed");
  const toDate = useToDateBalances(workspace, reportView === "comparative");
  const [periodType,setPeriodType] = useState("monthly");
  const weekly = periodType === "weekly";
  const annual = periodType === "annual";
  const quarterly = periodType === "quarterly";
  const monthly = periodType === "monthly";
  const [selectedQuarter,setSelectedQuarter] = useState(Math.floor(currentMonth.monthIndex/3));
  const parishName = workspace.organization?.name || "Parish";
  const [selectedMonth,setSelectedMonth] = useState(currentMonth.monthIndex);
  const [selectedYear,setSelectedYear] = useState(currentMonth.year);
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
    const stops = ["wallets", "unified_ledger", "wallet_transfers", "outstanding_obligations", "obligation_payments", "assessment_charges", "outstanding_receivables", "receivable_receipts"].map(name => onSnapshot(scope.collection(name), {includeMetadataChanges:true}, snap => {
      if (snap.metadata?.fromCache || snap.metadata?.hasPendingWrites) return;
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
      scope.collection("incomes"), {includeMetadataChanges:true},
      (snapshot) => {
        if (snapshot.metadata?.fromCache || snapshot.metadata?.hasPendingWrites) return;
        setIncomes(snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id, type: "income" })));
        setLoadingIncomes(false);
      },
      (error) => {
        console.error("Error loading incomes:", error);
        setLoadError(true);
        setLoadingIncomes(false);
      }
    );

    const unsubscribeExpenses = onSnapshot(
      scope.collection("expenses"), {includeMetadataChanges:true},
      (snapshot) => {
        if (snapshot.metadata?.fromCache || snapshot.metadata?.hasPendingWrites) return;
        setExpenses(snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id, type: "expense" })));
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

  // The cash ledger and service records remain unchanged. Recognise the
  // stored period charges separately and validate their linked settlements
  // before showing an accrual-adjusted report.
  const assessmentReady = !positionError && !loadingExpenses &&
    ["assessment_charges", "outstanding_obligations", "obligation_payments", "unified_ledger"].every(k => Array.isArray(positionData[k]));
  const assessmentState = useMemo(() => {
    if (!assessmentReady) return null;
    try {
      return {data: assessmentAccounting({
        charges: positionData.assessment_charges, obligations: positionData.outstanding_obligations,
        payments: positionData.obligation_payments, expenses, ledger: positionData.unified_ledger,
      })};
    } catch (error) { return {error: error.message}; }
  }, [assessmentReady, positionData, expenses]);

  // Use the same source collections and service breakdown as the Financial Ledger.
  const { rows, invalidCount } = useMemo(() => {
    const rows = [];
    let invalidCount = 0;
    const add = (record, type, description, item, amount, key, account = {}) => {
      const date = parseDate(record.date);
      const value = Number(amount ?? 0);
      if (!date || !Number.isFinite(value) || value < 0 || !Number.isSafeInteger(Math.round(value*100)) || Math.abs(value*100-Math.round(value*100))>0.00001) { invalidCount++; return; }
      rows.push({ id: `${type}-${record.id}-${key}`, date, type, description, item, amount: value, ...account, wallet: clean(serviceWalletName(record)) });
    };
    serviceRecords.forEach(r => {
      // Group by the account snapshot while retaining individual descriptions.
      if (r.collections) {
        r.collections.forEach(c => { if (c.amount) add(r, "income", r.serviceFormName ? (r.eventName || r.serviceFormName) + " · " + c.collectionName : c.collectionName, c.accountName, c.amount, c.collectionFieldId, { accountItemId: c.accountItemId, accountCode: c.budgetCode, accountName: c.accountName }); });
        return;
      }
      const sunday = r.serviceType === "sunday";
      [["offering",sunday ? "Sunday Service Offering" : "Other Services & Events"], ["childrenOffering","Children's Offering"], ["contributions","Contributions"], ["tithe","Tithes"]].forEach(([key,label]) => {
        if (Number(r[key] || 0) !== 0) add(r,"income",label,label,r[key],key);
      });
    });
    incomes.forEach(r => add(r,"income",clean(r.description) || clean(r.incomeType) || "Income",clean(r.incomeType) || clean(r.description) || "Unclassified",r.amount,"manual", { accountItemId: r.accountItemId, accountCode: r.incomeCode || r.budgetCode, accountName: r.incomeType }));
    expenses.filter(r => !isAssessmentSettlement(r)).forEach(r => add(r,"expense",clean(r.description) || clean(r.expenseType) || "Expense",clean(r.expenseType) || clean(r.description) || "Unclassified",r.amount,"manual", { accountItemId: r.accountItemId, accountCode: r.expenseCode || r.budgetCode, accountName: r.expenseType }));
    // Settlement rows are retained in cash, but the posted charge alone enters
    // expenditure. The snapshot name and rate survive later configuration edits.
    (assessmentState?.data?.charges || []).forEach(charge => {
      rows.push({id: "assessment-" + charge.id, date: parseDate(charge.incurredDate),
        type: "expense", description: assessmentLabel(charge), item: assessmentLabel(charge),
        amount: charge.amount, accountItemId: charge.expenseAccount?.accountItemId,
        accountCode: charge.expenseAccount?.code, accountName: charge.expenseAccount?.name, assessment: true, periodStart: charge.periodStart, periodEnd: charge.periodEnd});
    });
    return {rows: rows.sort((a,b)=>a.date-b.date),invalidCount};
  },[serviceRecords,incomes,expenses,assessmentState]);
  const startMonth = annual ? 0 : quarterly ? selectedQuarter * 3 : selectedMonth;
  const monthCount = annual ? 12 : quarterly ? 3 : 1;
  const fullRange = weekly ? reportingWeek(weekDate,reportingPeriods)
    : reportingMonths(selectedYear,startMonth,monthCount,reportingPeriods);
  const range = throughToday(fullRange,today);
  const start = localDate(range.start), end = localDate(range.end);
  const previousFull = weekly ? reportingWeek(addDays(fullRange.start,-7),reportingPeriods)
    : reportingMonths(selectedYear,startMonth-monthCount,monthCount,reportingPeriods);
  // Preserve the existing previous-month/quarter/year comparison. For a
  // week in progress, compare the same elapsed weekdays as the collections report.
  const elapsed = Math.round((end - start)/86400000);
  const previousRange = weekly && range.end < fullRange.end && elapsed >= 0 ?
    {start:previousFull.start,end:[addDays(previousFull.start,elapsed),previousFull.end].sort()[0]} : previousFull;
  const previousStart = localDate(previousRange.start), previousEnd = localDate(previousRange.end);
  const reportYear = weekly ? reportingMonthForDate(range.end,reportingPeriods).year : selectedYear;
  const yearStart = reportingMonths(reportYear,0,12,reportingPeriods).start;
  const current = inRange(rows,start,end);
  const previous = inRange(rows,previousStart,previousEnd);
  const ytd = inRange(rows,localDate(yearStart),end);
  // The baseline covers all activity through its cutoff. The selected report
  // end determines the cumulative amount, independently of the reporting cycle.
  const useOpeningTotals = reportView === "comparative" && toDate.settings?.enabled &&
    range.end >= toDate.settings.throughDate && start <= end;
  // A monthly summary has exactly three numeric columns. With historical
  // totals enabled, the cumulative column replaces (not adds to) year-to-date.
  const comparisonGroups = annual || (monthly && useOpeningTotals)
    ? [previous, current] : [previous, current, ytd];
  // Reporting months use the configured closing month, even if they start
  // in the preceding calendar month. Keep December unambiguous in January.
  const monthlyHeadings = [
    selectedMonth === 0 ? `December ${selectedYear - 1}` : MONTHS[selectedMonth - 1],
    MONTHS[selectedMonth],
  ];
  const chart = useToDateAccountItems(workspace, Boolean(useOpeningTotals));
  let cumulative = null, cumulativeError = "";
  if (useOpeningTotals && chart.data) {
    try {
      cumulative = buildToDateComparative({ rows, accounts: chart.data,
        settings: toDate.settings, groups: comparisonGroups, end: range.end });
      if (!cumulative) cumulativeError = "Unable to calculate to-date balances.";
    } catch (error) { cumulativeError = error.message; }
  }
  const comparisonReady = reportView !== "comparative" ||
    Boolean(toDate.settings && !toDate.error && (!useOpeningTotals ||
      (chart.data && !chart.error && cumulative && !cumulativeError)));
  const assessmentTotals = assessmentState?.data && start <= end
    ? assessmentPeriodSummary(assessmentState.data,dateKey(start),dateKey(end))
    : {rows:[],charged:0,paid:0,outstanding:0,overpaid:0};
  const income = total(current,"income");
  const ordinaryExpense = total(current.filter(r => !r.assessment),"expense");
  const {expense,surplus:movement,cashExpense,cashMovement} = cashBridge(income,ordinaryExpense,assessmentTotals.charged,assessmentTotals.paid);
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
  const difference = cashKnown ? Math.round((closing-opening-cashMovement-openingDeposits)*100)/100 : null;
  const cutoff = dateKey(end);
  const bills = positionReady && start <= end ? obligationsAtDate(obligations, payments, cutoff) : null;
  const obligationsKnown = bills !== null;
  const owed = obligationsKnown ? bills.reduce((n,o)=>n+o.balance,0) : null;
  const receivablesReady = !receivableError && Array.isArray(positionData.outstanding_receivables) && Array.isArray(positionData.receivable_receipts);
  const receivables = receivablesReady && start <= end ? receivablesAtDate(positionData.outstanding_receivables, positionData.receivable_receipts, cutoff) : null;
  const expected = receivables === null ? null : receivables.reduce((sum,row)=>sum+row.balance,0);
  const showMoney = v => v===null ? "Unavailable" : money(v);
  // Quarter and annual reports aggregate the configured reporting months.
  // Assessment charges still belong to their original incurred dates.
  const weeks = (annual || quarterly ?
    MONTHS.slice(startMonth,startMonth+monthCount).map((label,i)=>({
      label, ...throughToday(reportingMonth(selectedYear,startMonth+i,reportingPeriods),today)
    })).filter(part=>part.start<=part.end)
    : splitReportingWeeks(range,reportingPeriods)).map(part=>({...part,start:localDate(part.start),end:localDate(part.end)}));
  const period = formatReportingRange(range);
  const previousPeriod = formatReportingRange(previousRange);
  const periodName = weekly ? "Weekly" : annual ? "Annual" : quarterly ? "Quarterly" : "Monthly";
  const titles = {detailed:`Detailed ${periodName} Accounts`, comparative:`${periodName} Comparative Summary`, closing:"Closing Accounts"};
  const comparative = (type) => {
    const names = [...new Set(comparisonGroups.flat().filter(r=>r.type===type).map(r=>r.item))].sort((a,b)=>a.localeCompare(b));
    return names.map(name=>({name,values:comparisonGroups.map(group=>total(group.filter(r=>r.item===name),type))}));
  };
  const hasAssessmentActivity = assessmentTotals.rows.length > 0;
  const assessmentIds = new Set((assessmentState?.data?.charges || []).map(row => row.obligationId));
  const ordinaryBills = (bills || []).filter(row => !assessmentIds.has(row.id));
  const cashBridgeRows = [
    ["Balance brought forward",opening],
    ["Income",income],[hasAssessmentActivity ? "Expenditure (including assessment charges)" : "Expenditure",-expense],
    ["Surplus / deficit",movement],
    ...(hasAssessmentActivity ? [["Add back assessment charges",assessmentTotals.charged],["Less assessment payments",-assessmentTotals.paid],["Net cash movement",cashMovement]] : []),
    ["Opening deposits into new wallets",openingDeposits],["Unreconciled difference",difference],["Closing cash balance",closing],
  ];
  const handlePrint = () => {
    if (!comparisonReady) return;
    printWithTitle(exportTitle(workspace, titles[reportView], period));
  };
  if (loadingServices || loadingIncomes || loadingExpenses) return <p className="py-12 text-center text-muted-foreground">Loading report...</p>;
  if (loadError || positionError) return <p role="alert" className="surface-card p-5 text-destructive">Unable to load all financial records. Reload before preparing accounts.</p>;
  if (!assessmentReady) return <p className="py-12 text-center text-muted-foreground">Loading assessment records...</p>;
  if (assessmentState?.error) return <div role="alert" className="surface-card p-5 space-y-2"><p className="font-semibold text-destructive">Assessment records are not ready for reporting.</p><p className="text-sm">{assessmentState.error}</p><p className="text-sm text-muted-foreground">Wait for the records to synchronize, or refresh assessments in Configuration and reload the page.</p></div>;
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
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow text-primary mb-2">Parish finances</p><h2 className="page-heading">Financial Reports</h2><p className="page-description mt-2">Prepare weekly, monthly, quarterly or annual accounts and comparative statements.</p></div><button type="button" disabled={invalidCount>0 || !positionReady || !receivablesReady || start>end || !comparisonReady} onClick={handlePrint} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"><Printer size={16}/>Print report</button></div>
    <p className="text-xs text-muted-foreground print:hidden">In the print dialog, turn off headers and footers if your browser displays the page URL.</p>
    <div className="surface-card p-4 flex flex-wrap gap-4 items-end">
      <label className="flex flex-col gap-1 text-sm font-medium">Report<select aria-label="Report" className="rounded-lg border border-input bg-card p-2" value={reportView} onChange={e=>setReportView(e.target.value)}>{Object.entries(titles).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label className="flex flex-col gap-1 text-sm font-medium">Period<select aria-label="Period" className="rounded-lg border border-input bg-card p-2" value={periodType} onChange={e=>setPeriodType(e.target.value)}><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="annual">Full year</option></select></label>
      {!weekly && !annual && !quarterly && <label className="flex flex-col gap-1 text-sm font-medium">Month<select aria-label="Month" className="rounded-lg border border-input bg-card p-2" value={selectedMonth} onChange={e=>setSelectedMonth(Number(e.target.value))}>{MONTHS.map((m,i)=><option key={m} value={i}>{m}</option>)}</select></label>}
      {quarterly && <label className="flex flex-col gap-1 text-sm font-medium">Quarter<select aria-label="Quarter" className="rounded-lg border border-input bg-card p-2" value={selectedQuarter} onChange={e=>setSelectedQuarter(Number(e.target.value))}>{["Q1 (Jan–Mar)","Q2 (Apr–Jun)","Q3 (Jul–Sep)","Q4 (Oct–Dec)"].map((q,i)=><option key={q} value={i}>{q}</option>)}</select></label>}
      {weekly && <label className="flex flex-col gap-1 text-sm font-medium">Date in week<input type="date" aria-label="Date in week" value={weekDate} max={today} onChange={e=>{if(e.target.value)setWeekDate(e.target.value);}} className="rounded-lg border border-input bg-card p-2"/></label>}
      {!weekly && <label className="flex flex-col gap-1 text-sm font-medium">Year<select aria-label="Year" className="rounded-lg border border-input bg-card p-2" value={selectedYear} onChange={e=>setSelectedYear(Number(e.target.value))}>{YEARS.map(y=><option key={y}>{y}</option>)}</select></label>}
    </div>
    <p className="text-sm text-muted-foreground">Reporting period: {period}</p>
    {invalidCount>0 && <p role="alert" className="rounded-lg bg-warning-soft p-3 text-warning text-sm">{invalidCount} entries have invalid dates or amounts. Correct them before printing.</p>}
    {!comparisonReady && <div role={toDate.error || chart.error || cumulativeError ? "alert" : "status"} className="surface-card p-4 text-sm">
      {toDate.error || chart.error || cumulativeError || "Confirming to-date balance settings…"}
      {(toDate.error || chart.error) && <button type="button" className="ml-3 rounded-lg border border-border px-3 py-2" onClick={toDate.error ? toDate.retry : chart.retry}>Retry</button>}
    </div>}
    {start > end ? <p className="surface-card p-5 text-sm text-muted-foreground">This reporting period has not started.</p> : <>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{[["Total income",income,"text-success"],["Total expenditure",expense,"text-destructive"],[movement<0?"Deficit":"Surplus",movement,movement<0?"text-destructive":"text-primary"]].map(([label,value,tone])=><div key={label} className="surface-card p-4"><p className="text-sm text-muted-foreground">{label}</p><p className={`financial-value text-2xl mt-2 ${tone}`}>{formatCurrency(value)}</p></div>)}</div>
    {comparisonReady && <article className="accounts-print surface-card p-4 sm:p-7 space-y-5">
      <p className="text-right text-xs text-muted-foreground">{parishName} · {period}</p>
      <div className="text-center border-b border-border pb-4">{workspace.logoUrl && <img src={workspace.logoUrl} alt="Parish logo" className="mx-auto mb-2 h-16 w-16 object-contain" onError={e=>{e.currentTarget.hidden=true;}} />}<p className="font-bold text-primary text-lg">{parishName}</p><h3 className="font-semibold text-lg mt-2">{titles[reportView]}</h3><p className="text-sm text-muted-foreground">For the period {dateLabel(start)} – {dateLabel(end)} · Amounts in GHS</p>
        <p className="mt-2 text-xs text-muted-foreground">Income and other expenditure on a cash basis; completed assessments recognised on their period end date. Current-period estimates are excluded.</p></div>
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
          <div><p className="font-semibold">{movement < 0 ? periodName + " deficit" : periodName + " surplus"}</p><p className="text-xs opacity-80">Includes posted assessment charges</p></div>
          <p className="financial-value text-2xl">{formatCurrency(Math.abs(movement))}</p>
        </div>
      </>}
      {reportView === "comparative" && <>
        {cumulative && !monthly && <div className="rounded-xl bg-secondary p-3 text-sm">
          <p className="font-semibold text-primary">To date · {dateLabel(localDate(toDate.settings.startDate))} – {dateLabel(end)}</p>
          <p className="mt-1 text-xs text-muted-foreground">Includes historical totals through {formatDisplayDate(toDate.settings.throughDate)} plus recorded activity after that date. Other columns show only recorded activity. Corrections on or before the cutoff require updating historical totals.</p>
        </div>}
        {!cumulative && toDate.settings?.enabled && range.end < toDate.settings.throughDate && <p className="text-sm text-muted-foreground">To-date totals are available from {formatDisplayDate(toDate.settings.throughDate)}. This report includes recorded activity only.</p>}
        {["income", "expense"].map(type => {
          const section = cumulative?.[type];
          const compareRows = section ? section.rows : comparative(type);
          const totals = section ? section.totals : comparisonGroups.map(g => total(g, type));
          const headings = monthly
            ? [...monthlyHeadings, ...(section ? [] : ["Year to date"])]
            : [previousPeriod, period, ...(annual ? [] : [`Year to date · ${formatReportingRange({start:yearStart,end:range.end})}`])];
          const tone = type === "expense" ? "text-destructive" : "text-success";
          const compactTitles = ["Previous period", "Current period", "Year to date"];
          return <section key={type} className="space-y-2">
            <h3 className="section-heading">{type === "income" ? "Income" : "Expenditure"}</h3>
            <div className="overflow-x-auto"><table className={`${tableClass} ${section ? "min-w-[640px]" : ""}`}>
              <thead className="bg-secondary"><tr><th className={`${cell} text-left`}>Item</th>
                {headings.map((h, i) => <th key={i} className={`${cell} text-right`}>{section && !monthly ? <>{compactTitles[i]}<span className="block font-normal text-xs text-muted-foreground">{i === 2 ? formatReportingRange({start:yearStart,end:range.end}) : h}</span></> : h}</th>)}
                {section && <th className={`${cell} text-right bg-primary/10 text-primary`}>To date</th>}
              </tr></thead>
              <tbody>{compareRows.map(r => <tr key={r.key || r.name}>
                <td className={cell}>{r.name}{r.distinguish && <span className="block text-xs text-muted-foreground">{r.distinguish}</span>}{r.unmatched && <span className="block text-xs text-muted-foreground">Unmatched account</span>}{r.assessmentLabels?.filter(label => label !== r.name).map(label => <span key={label} className="block text-xs text-muted-foreground">{label}</span>)}</td>
                {r.values.map((v, i) => <td key={i} className={`${numberCell} ${tone} ${section && i === r.values.length - 1 ? "bg-primary/5 font-semibold" : ""}`}>{money(v)}</td>)}
              </tr>)}</tbody>
              <tfoot><tr className="bg-secondary font-semibold"><td className={cell}>Total</td>{totals.map((v, i) => <td key={i} className={`${numberCell} ${tone} ${section && i === totals.length - 1 ? "bg-primary/10" : ""}`}>{money(v)}</td>)}</tr></tfoot>
            </table></div>
          </section>;
        })}
        {/* Imported aggregates do not provide a monthly breakdown. If the
            cutoff overlaps the compared months, clarify what those cells show. */}
        {monthly && cumulative && previousRange.start <= toDate.settings.throughDate &&
          <p className="text-xs text-muted-foreground">Month columns show recorded transactions only. Historical totals are included in To date.</p>}
        {cumulative?.unmatchedCount > 0 && <p className="text-xs text-muted-foreground">Some historical entries could not be matched to a chart account. Their amounts are retained separately, including in the totals.</p>}
      </>}
      {hasAssessmentActivity && <section className="space-y-3">
        <h3 className="section-heading">Assessments</h3>
        <div className="overflow-x-auto"><table className={tableClass}>
          <thead className="bg-secondary text-muted-foreground"><tr>
            <th className={`${cell} text-left`}>Assessment</th><th className={numberCell}>Opening owed</th><th className={numberCell}>Charged</th><th className={numberCell}>Paid</th><th className={numberCell}>Outstanding</th>
          </tr></thead>
          <tbody>{assessmentTotals.rows.map(row=><tr key={row.id}><td className={cell}>{row.label}{row.overpaid>0&&<p className="text-xs text-warning mt-1">Overpaid: GH₵ {money(row.overpaid)}</p>}</td>
            <td className={numberCell}>{money(row.opening)}</td><td className={`${numberCell} text-destructive`}>{money(row.charged)}</td><td className={numberCell}>{money(row.paid)}</td><td className={`${numberCell} font-medium`}>{money(row.outstanding)}</td></tr>)}
          </tbody>
          <tfoot><tr className="bg-secondary font-semibold"><td className={cell}>Total assessments</td>{["opening","charged","paid","outstanding"].map(key=><td key={key} className={numberCell}>{money(assessmentTotals[key])}</td>)}</tr></tfoot>
        </table></div>
        <p className="text-xs text-muted-foreground">Paid amounts include settlements of earlier periods. Outstanding reflects all amounts still owed as at {dateLabel(end)}. Overpayments do not offset other obligations.</p>
      </section>}
      <section className="space-y-3"><h3 className="section-heading">Final accounts as at {dateLabel(end)}</h3>
        <table className={tableClass}><tbody>{cashBridgeRows.map(([label,value])=><tr key={label} className={label==="Closing cash balance"?"bg-secondary font-bold":label==="Net cash movement"?"font-semibold":""}><td className={cell}>{label}</td><td className={`${numberCell} ${value!==null&&value<0?"text-destructive":""}`}>{showMoney(value)}</td></tr>)}</tbody></table>
        {hasAssessmentActivity && <p className="text-xs text-muted-foreground">Actual cash expenditure was GH₵ {money(cashExpense)}. Assessment charges are added back and only actual assessment payments deducted to reconcile cash.</p>}
        {!cashKnown && <p className="text-sm text-muted-foreground">Historical cash balances unavailable: wallet opening data or ledger reconciliation is incomplete.</p>}
        {difference!==null && Math.abs(difference)>0.01 && <p role="alert" className="text-sm text-destructive">Recorded cash movements do not reconcile with wallet balances. Review the difference before signing.</p>}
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
      <section className="space-y-2"><h3 className="section-heading">Financial position as at {dateLabel(end)}</h3>
        <table className={tableClass}><tbody>
          <tr className="font-semibold"><td className={cell}>Cash and bank balances</td><td className={numberCell}>{showMoney(closing)}</td></tr>
          <tr className="bg-secondary"><td colSpan={2} className={`${cell} font-medium`}>Outstanding liabilities</td></tr>
          {obligationsKnown && ordinaryBills.map(o=><tr key={o.id}><td className={cell}>{o.name}</td><td className={`${numberCell} text-destructive`}>{money(o.balance)}</td></tr>)}
          {obligationsKnown && assessmentTotals.rows.filter(row=>row.outstanding>0).map(row=><tr key={row.id}><td className={cell}>{row.label}</td><td className={`${numberCell} text-destructive`}>{money(row.outstanding)}</td></tr>)}
          <tr className="font-bold"><td className={cell}>Total outstanding obligations</td><td className={`${numberCell} text-destructive`}>{showMoney(owed)}</td></tr>
          <tr className="font-bold bg-secondary"><td className={cell}>Net available funds</td><td className={numberCell}>{showMoney(closing===null||owed===null?null:closing-owed)}</td></tr>
        </tbody></table>
        {hasAssessmentActivity && obligationsKnown && <p className="text-xs text-muted-foreground">Assessment liabilities included in total obligations: GH₵ {money(assessmentTotals.outstanding)}.</p>}
        {assessmentTotals.overpaid>0 && <p className="text-sm text-warning">Assessment overpayments: GH₵ {money(assessmentTotals.overpaid)}. Shown for follow-up only; no refund or credit has been recorded.</p>}
        {!obligationsKnown && <p className="text-sm text-muted-foreground">Historical obligations unavailable until payment history is complete.</p>}
        <p className="text-xs text-muted-foreground">This cash and liabilities summary is not a full balance sheet; other assets and liabilities are not recognised by this report.</p>
      </section>
      <div className="report-signoff grid grid-cols-2 gap-8 pt-10 text-xs text-muted-foreground"><div className="border-t border-border pt-2">Prepared by / Date</div><div className="border-t border-border pt-2">Reviewed by / Date</div></div>
    </article>}
    </>}
  </div>;
};

function WeekRows({ week, i, group, cell, numberCell }) {
  const movement = net(group);
  return <>
    <tr className="font-semibold text-primary"><td className={`${cell} pt-5`} colSpan={5}>{week.label || `Week ${i + 1}`} · {dateLabel(week.start)} – {dateLabel(week.end)}</td></tr>
    {group.map(r => <tr key={r.id}>
      <td className={`${cell} whitespace-nowrap`}>{dateLabel(r.date)}</td>
      <td className={cell}>{r.description}{r.assessment && <p className="mt-0.5 text-xs text-muted-foreground">Assessment · {dateLabel(parseDate(r.periodStart))} – {dateLabel(parseDate(r.periodEnd))}</p>}</td>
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
export default function FinancialReports() {
  return <ReportingPeriodsGate>{reportingPeriods => <MonthlyReportsTab reportingPeriods={reportingPeriods}/>}</ReportingPeriodsGate>;
}
