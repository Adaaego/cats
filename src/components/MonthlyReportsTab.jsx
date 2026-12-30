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
  const [periodType,setPeriodType] = useState("monthly");
  const weekly = periodType === "weekly";
  const annual = periodType === "annual";
  const quarterly = periodType === "quarterly";
  const monthly = periodType === "monthly";
  // A complete monthly export includes its comparative summary. Load the
  // historical totals for that summary just as for the comparative screen.
  const completeMonthly = monthly && reportView === "detailed";
  const comparisonNeeded = reportView === "comparative" || completeMonthly;
  const toDate = useToDateBalances(workspace, comparisonNeeded);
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
        r.collections.forEach(c => { if (c.amount) add(r, "income", c.collectionName, c.accountName, c.amount, c.collectionFieldId, { accountItemId: c.accountItemId, accountCode: c.budgetCode, accountName: c.accountName }); });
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
  const useOpeningTotals = comparisonNeeded && toDate.settings?.enabled &&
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
  const comparisonReady = !comparisonNeeded ||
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
    printWithTitle(exportTitle(workspace, completeMonthly ? "Monthly Accounts" : titles[reportView], period));
  };
  if (loadingServices || loadingIncomes || loadingExpenses) return <p className="py-12 text-center text-muted-foreground">Loading report...</p>;
  if (loadError || positionError) return <p role="alert" className="surface-card p-5 text-destructive">Unable to load all financial records. Reload before preparing accounts.</p>;
  if (!assessmentReady) return <p className="py-12 text-center text-muted-foreground">Loading assessment records...</p>;
  if (assessmentState?.error) return <div role="alert" className="surface-card p-5 space-y-2"><p className="font-semibold text-destructive">Assessment records are not ready for reporting.</p><p className="text-sm">{assessmentState.error}</p><p className="text-sm text-muted-foreground">Wait for the records to synchronize, or refresh assessments in Configuration and reload the page.</p></div>;
  const tableClass = "w-full text-sm border-collapse report-table";
  const cell = "px-3 py-2 border-b border-border";
  const numberCell = `${cell} text-right tabular-nums whitespace-nowrap`;

  return <div className="space-y-5 animate-page-enter">
    <style>{ACCOUNTS_PRINT_CSS}</style>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow text-primary mb-2">Parish finances</p><h2 className="page-heading">Financial Reports</h2><p className="page-description mt-2">Prepare weekly, monthly, quarterly or annual accounts and comparative statements.</p></div><button type="button" disabled={invalidCount>0 || !positionReady || !receivablesReady || start>end || !comparisonReady} onClick={handlePrint} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"><Printer size={16}/>{completeMonthly ? "Print monthly accounts" : "Print report"}</button></div>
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
    {(reportView !== "comparative" || comparisonReady) && <article className="accounts-print surface-card p-4 sm:p-7 space-y-5">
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
    {comparisonReady && <PrintAccounts
      {...{ completeMonthly, reportView, titles, parishName, period, start, end, weeks, current,
        income, expense, movement, monthly, annual, monthlyHeadings, previousPeriod, yearStart,
        range, previousRange, comparisonGroups, comparative, cumulative, toDate,
        hasAssessmentActivity, assessmentTotals, cashBridgeRows, cashRows, cashKnown,
        closing, difference, cashExpense, ordinaryBills, obligationsKnown, owed, receivables, expected }}
      logoUrl={workspace.logoUrl}
    />}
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

/*
 * The printed accounts use their own document layout, rather than shrinking
 * the interactive report. A4 margins repeat on every continuation page.
 * Colour is intentionally restrained and follows the parish workspace brand.
 */
const ACCOUNTS_PRINT_CSS = `
  .accounts-paper { display:none; }
  @page { size:A4 portrait; margin:10mm 12mm; }
  @page accounts-ledger { size:A4 portrait; margin:9mm 11mm; }
  @page accounts-summary { size:A4 landscape; margin:9mm 11mm; }
  @media print {
    html, body { height:auto !important; overflow:visible !important; background:white !important; margin:0 !important; }
    body *:not(.accounts-paper):not(.accounts-paper *):not(:has(.accounts-paper)) { display:none !important; }
    body *:has(.accounts-paper) { display:block !important; position:static !important; width:auto !important; max-width:none !important; height:auto !important; max-height:none !important; overflow:visible !important; margin:0 !important; padding:0 !important; transform:none !important; animation:none !important; }
    .accounts-paper, .accounts-paper * { box-sizing:border-box; print-color-adjust:exact; -webkit-print-color-adjust:exact; box-shadow:none !important; animation:none !important; transform:none !important; }
    .accounts-paper {
      display:block !important; background:#fff; color:#273438;
      font-family:"Helvetica Neue", Arial, sans-serif;
      font-size:9pt; font-weight:400; line-height:1.2; font-variant-numeric:tabular-nums;
      --paper-teal:#217A80; --paper-deep:#16484E; --paper-soft:#F0F6F5; --paper-line:#E1E6E5;
    }
    .accounts-paper h1, .accounts-paper h2, .accounts-paper h3,
    .accounts-paper p { margin:0; }
    .accounts-paper .paper-header { display:flex; align-items:center; gap:9pt; border-bottom:.8pt solid var(--paper-teal); padding:0 0 5pt; margin:0 0 7pt; break-inside:avoid; break-after:avoid; }
    .accounts-paper .paper-header img { width:29pt; height:29pt; object-fit:contain; flex:none; }
    .accounts-paper .paper-parish { font-size:9.5pt; font-weight:400; color:var(--paper-teal); margin-bottom:1.5pt; overflow-wrap:anywhere; }
    .accounts-paper h1 { font-size:14pt; font-weight:500; color:var(--paper-deep); line-height:1.12; margin-bottom:2pt; }
    .accounts-paper .paper-period { font-size:8pt; color:#65706F; }
    .accounts-paper h2, .accounts-paper h3 { font-size:10pt; font-weight:500; color:var(--paper-deep); margin-bottom:3pt; break-after:avoid; }
    .accounts-paper .paper-section-heading { font-size:10.5pt; font-weight:500; color:var(--paper-deep); margin:7pt 0 4pt; break-after:avoid; }
    .accounts-paper .paper-section-heading.paper-first-heading { margin-top:0; }
    .accounts-paper section { margin:0 0 5pt; }
    .accounts-paper table { border-collapse:collapse; width:100%; table-layout:fixed; font-size:9pt; line-height:1.15; }
    .accounts-paper th, .accounts-paper td { padding:1pt 4pt; vertical-align:top; border-bottom:0.4pt solid var(--paper-line); overflow-wrap:anywhere; text-align:left; }
    .accounts-paper th { background:var(--paper-soft); color:var(--paper-deep); font-weight:500; font-size:8.3pt; border-bottom:.6pt solid #B9CFCD; }
    .accounts-paper thead { display:table-header-group; }
    .accounts-paper tfoot { display:table-row-group; }
    .accounts-paper tr { break-inside:avoid; }
    .accounts-paper .paper-number { text-align:right; white-space:normal; overflow-wrap:anywhere; font-variant-numeric:tabular-nums; }
    .accounts-paper .paper-income { color:#28614B; }
    .accounts-paper .paper-expense { color:#984747; }
    .accounts-paper .paper-group td { font-weight:500; color:var(--paper-teal); padding-top:2.6pt; padding-bottom:1.6pt; font-size:8.5pt; border-bottom:.5pt solid var(--paper-line); }
    .accounts-paper .paper-group { break-after:avoid; }
    .accounts-paper .paper-total td { background:#F7F9F8; font-weight:500; border-top:.65pt solid #CDD9D6; }
    .accounts-paper .paper-grand td { background:var(--paper-soft); font-weight:500; color:var(--paper-deep); border-top:.85pt solid #A9C4C1; }
    .accounts-paper .paper-grand td.paper-expense { color:#984747; }
    .accounts-paper .paper-subtext { display:block; font-size:7.8pt; color:#697574; font-weight:400; margin-top:.5pt; line-height:1.15; }
    .accounts-paper .paper-note { font-size:7.8pt; line-height:1.2; color:#65706F; margin:3pt 0 4pt; }
    .accounts-paper .paper-warning { color:#984747; font-weight:400; }
    .accounts-paper .paper-marker { color:#65706F; font-size:8pt; vertical-align:super; margin-left:2pt; }
    .accounts-paper .paper-two-col { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); column-gap:14pt; align-items:start; }
    .accounts-paper .paper-two-col > div { min-width:0; }
    .accounts-paper .paper-pair { break-inside:avoid; }
    .accounts-paper .paper-columns-stack { display:block; }
    /* The ledger is tall; comparative columns need width. Named pages let
       Chromium produce both orientations in one PDF, as in parish accounts. */
    .accounts-paper .paper-ledger-sheet { page:accounts-ledger; }
    .accounts-paper .paper-summary-sheet { page:accounts-summary; }
    .accounts-paper .paper-ledger-sheet + .paper-summary-sheet { break-before:page; }
    .accounts-paper .paper-ledger-sheet .paper-detail-table { font-size:9.2pt; }
    .accounts-paper .paper-ledger-sheet.paper-dense .paper-detail-table { font-size:8.4pt; line-height:1.12; }
    .accounts-paper .paper-ledger-sheet.paper-dense .paper-detail-table td { padding-top:.5pt; padding-bottom:.5pt; }
    .accounts-paper .paper-ledger-sheet.paper-dense .paper-entry td { border-bottom:none; }
    .accounts-paper .paper-ledger-sheet.paper-dense .paper-entry:nth-child(even) { background:#F8FAF9; }
    .accounts-paper .paper-ledger-sheet.paper-dense .paper-header { margin-bottom:4pt; padding-bottom:4pt; }
    .accounts-paper .paper-summary-sheet .paper-dense-summary table { font-size:8.4pt; line-height:1.1; }
    .accounts-paper .paper-dense-summary td { padding-top:.5pt; padding-bottom:.5pt; border-bottom:none; }
    .accounts-paper .paper-dense-summary tbody tr:nth-child(even):not(.paper-grand) { background:#F8FAF9; }
    .accounts-paper .paper-dense-summary section { margin-bottom:3pt; }
    .accounts-paper .paper-dense-summary h2, .accounts-paper .paper-dense-summary h3 { margin-bottom:2pt; }
    .accounts-paper .paper-dense-summary .paper-subtext { margin-top:0; font-size:7.6pt; }
    .accounts-paper .paper-dense-summary .paper-monthly-columns > div > section + section { margin-top:4pt; }

    .accounts-paper .paper-ledger-sheet.paper-dense .paper-group td { padding-top:2pt; padding-bottom:1.2pt; }
    .accounts-paper .paper-summary-sheet table { font-size:8.8pt; }
    .accounts-paper .paper-summary-sheet .paper-comparison-grid { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:14pt; align-items:start; break-inside:avoid; }
    .accounts-paper .paper-comparison-grid > section,
    .accounts-paper .paper-comparison-grid > div { min-width:0; }
    .accounts-paper .paper-monthly-columns > div > section + section { margin-top:6pt; }
    .accounts-paper .paper-closing-grid { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:14pt; align-items:start; break-inside:avoid; }
    .accounts-paper .paper-closing-grid > div { min-width:0; }
    .accounts-paper .paper-note + .paper-note { margin-top:0; }
    .accounts-paper .paper-date { white-space:nowrap; overflow-wrap:normal; }

    .accounts-paper .paper-signoff { display:grid; grid-template-columns:1fr 1fr; gap:36pt; padding-top:8pt; margin-top:3pt; break-inside:avoid; break-before:avoid; color:#65706F; font-size:8pt; }
    .accounts-paper .paper-signoff div { border-top:0.6pt solid #8C9995; padding-top:3pt; }
    .accounts-paper .paper-dense-summary .paper-signoff-wrap { display:grid; grid-template-columns:1fr 2fr; column-gap:20pt; align-items:end; break-inside:avoid; }
    .accounts-paper .paper-dense-summary .paper-signoff { margin-top:0; padding-top:5pt; }
    .accounts-paper .paper-dense-summary .paper-signoff-wrap .paper-note { margin:0; }
    .accounts-paper .paper-summary-sheet:has(.paper-dense-summary) .paper-header { margin-bottom:4pt; padding-bottom:4pt; }
    .accounts-paper .paper-dense-summary .paper-monthly-columns section { margin-bottom:2pt; }

  }
`;

function PaperHeader({ parishName, logoUrl, title, period }) {
  return <header className="paper-header">
    {logoUrl && <img src={logoUrl} alt="" onError={e => { e.currentTarget.hidden = true; }}/>}
    <div><p className="paper-parish">{parishName}</p><h1>{title}</h1>
      <p className="paper-period">{period} · Amounts in GHS</p></div>
  </header>;
}

function PaperNumber({ value, tone = "" }) {
  return <td className={`paper-number ${tone}`}>{value === null ? "Unavailable" : money(value)}</td>;
}

// The underlying report already validates and calculates each period. Reuse
// its rows and totals, including the original assessment rate and dates.
function PaperDetail({ weeks, current, income, expense, movement }) {
  // Busy months use the dated subtotal as the week label instead of
  // spending a second row on a heading for every week.
  const dense = current.length > 46;
  return <section>
    <table className="paper-detail-table" aria-label="Detailed accounts">
      <colgroup><col style={{width:"20%"}}/><col style={{width:"41%"}}/><col style={{width:"13%"}}/><col style={{width:"13%"}}/><col style={{width:"13%"}}/></colgroup>
      <thead><tr><th>Date</th><th>Item / activity</th><th className="paper-number">Income</th><th className="paper-number">Expense</th><th className="paper-number">Balance</th></tr></thead>
      <tbody>{weeks.map((week,i) => {
        const group = inRange(current,week.start,week.end);
        if (!group.length) return null;
        const label = week.label || `Week ${i+1}`;
        return <PaperWeek key={i} {...{week, group, label, dense}}/>;
      })}
      {!current.length && <tr><td colSpan={5}>No transactions recorded for this period.</td></tr>}</tbody>
      <tfoot><tr className="paper-grand"><td colSpan={2}>Grand total</td>
        <PaperNumber value={income} tone="paper-income"/><PaperNumber value={expense} tone="paper-expense"/>
        <PaperNumber value={movement} tone={movement<0?"paper-expense":"paper-income"}/></tr></tfoot>
    </table>
    <p className="paper-note">Income and other expenditure on a cash basis; completed assessments are recognised on their period end date. Current estimates are excluded.</p>
  </section>;
}

function PaperWeek({week,group,label,dense}) {
  const movement = net(group);
  return <>
    {!dense && <tr className="paper-group"><td colSpan={5}>{label} · {dateLabel(week.start)} – {dateLabel(week.end)}</td></tr>}
    {group.map(r => <tr className="paper-entry" key={r.id}>
      <td className="paper-date">{dateLabel(r.date)}</td>
      <td>{r.description}{r.assessment && <span className="paper-subtext">{dateLabel(parseDate(r.periodStart))} – {dateLabel(parseDate(r.periodEnd))}</span>}</td>
      {r.type==="income" ? <PaperNumber value={r.amount} tone="paper-income"/> : <td className="paper-number"/>}
      {r.type==="expense" ? <PaperNumber value={r.amount} tone="paper-expense"/> : <td className="paper-number"/>}
      <td className="paper-number"/>
    </tr>)}
    <tr className="paper-total"><td colSpan={2}>{label} subtotal{dense && ` · ${dateLabel(week.start)} – ${dateLabel(week.end)}`}</td>
      <PaperNumber value={total(group,"income")} tone="paper-income"/><PaperNumber value={total(group,"expense")} tone="paper-expense"/>
      <PaperNumber value={movement} tone={movement<0?"paper-expense":"paper-income"}/></tr>
  </>;
}

// Build the comparison once from the same report data used on screen.
function paperComparisonParts({monthly,annual,monthlyHeadings,previousPeriod,period,
  comparisonGroups,comparative,cumulative}) {
  return ["income","expense"].map(type => {
    const section = cumulative?.[type];
    const rows = section ? section.rows : comparative(type);
    const totals = section ? section.totals : comparisonGroups.map(g => total(g,type));
    const headings = monthly ? monthlyHeadings : [previousPeriod,period];
    return {type,rows,totals,headings:[...headings,
      ...(!annual && !(monthly && section) ? ["Year to date"] : []),
      ...(section ? ["To date"] : [])]};
  });
}

// Wider periods and unusually long registers must be allowed to paginate.
function paperComparisonFits(parts) {
  return parts.every(({rows, totals, headings}) =>
    headings.length <= 3 && rows.length <= 26 &&
    [...totals, ...rows.flatMap(row => row.values)].every(value =>
      value === null || money(value).length <= 13
    )
  );
}

function PaperComparisonPart({part,compact}) {
  const {type,rows,totals,headings} = part;
  const title = type==="income"?"Income":"Expenditure";
  const tone = type==="income"?"paper-income":"paper-expense";
  const itemWidth = compact ? 44 : headings.length > 3 ? 42 : 49;
  return <section>
    <h3>{title}</h3>
    <table aria-label={title+" comparison"}><colgroup>
      <col style={{width:itemWidth+"%"}}/>
      {headings.map((_,i)=><col key={i} style={{width:((100-itemWidth)/headings.length)+"%"}}/>)}
    </colgroup><thead><tr><th>Item</th>{headings.map((h,i)=><th className="paper-number" key={i}>{h}</th>)}</tr></thead>
    <tbody>{rows.map(r=><tr key={r.key||r.name}><td>{r.name}
      {r.distinguish && <span className="paper-subtext">{r.distinguish}</span>}
      {r.unmatched && <span className="paper-marker" aria-label="Unmatched account">†</span>}
      {r.assessmentLabels?.some(label=>label!==r.name) && <span className="paper-subtext">{r.assessmentLabels.filter(label=>label!==r.name).join(" · ")}</span>}
    </td>{r.values.map((v,i)=><PaperNumber key={i} value={v} tone={tone}/>)}</tr>)}</tbody>
    <tfoot><tr className="paper-grand"><td>Total</td>{totals.map((v,i)=><PaperNumber key={i} value={v} tone={tone}/>)}</tr></tfoot></table>
  </section>;
}

function PaperComparativeNotes({monthly,annual,yearStart,range,previousRange,cumulative,toDate}) {
  return <>
    {cumulative && <p className="paper-note">To date: historical totals from {formatDisplayDate(toDate.settings.startDate)} to {formatDisplayDate(toDate.settings.throughDate)}, plus recorded transactions after the cutoff through {formatDisplayDate(range.end)}.{previousRange.start<=toDate.settings.throughDate?" Period columns show recorded transactions only.":""} Update historical totals for corrections on or before the cutoff.</p>}
    {!cumulative && toDate.settings?.enabled && range.end<toDate.settings.throughDate && <p className="paper-note">Historical totals are available from {formatDisplayDate(toDate.settings.throughDate)}. This report uses recorded activity only.</p>}
    {!monthly && !annual && <p className="paper-note">Year to date: {formatReportingRange({start:yearStart,end:range.end})}.</p>}
    {cumulative?.unmatchedCount>0 && <p className="paper-note paper-warning">† Unmatched historical accounts are shown separately and retained in the totals.</p>}
  </>;
}

function PaperComparative(props) {
  const parts = paperComparisonParts(props);
  const compact = paperComparisonFits(parts);
  return <>
    <div className={compact ? "paper-comparison-grid" : "paper-columns-stack"}>
      {parts.map(part=><PaperComparisonPart key={part.type} {...{part,compact}}/>)}
    </div>
    <PaperComparativeNotes {...props}/>
  </>;
}

function PaperAssessments({assessmentTotals,end}) {
  return <section>
    <h2>Assessments</h2>
    <table aria-label="Assessments">
      <colgroup><col style={{width:"40%"}}/>{[0,1,2,3].map(i=><col key={i} style={{width:"15%"}}/>)}</colgroup>
      <thead><tr><th>Assessment</th><th className="paper-number">Opening owed</th><th className="paper-number">Charged</th><th className="paper-number">Paid</th><th className="paper-number">Outstanding</th></tr></thead>
      <tbody>{assessmentTotals.rows.map(row=><tr key={row.id}><td>{row.label}{row.overpaid>0&&<span className="paper-subtext">Overpaid: {formatCurrency(row.overpaid)}</span>}</td>
        <PaperNumber value={row.opening}/><PaperNumber value={row.charged} tone="paper-expense"/><PaperNumber value={row.paid}/><PaperNumber value={row.outstanding}/></tr>)}</tbody>
      <tfoot><tr className="paper-grand"><td>Total assessments</td>{["opening","charged","paid","outstanding"].map(key=><PaperNumber key={key} value={assessmentTotals[key]}/>)}</tr></tfoot>
    </table>
    <p className="paper-note">Paid includes settlements of earlier periods. Outstanding is the amount owed as at {dateLabel(end)}. Overpayments do not offset other obligations.</p>
  </section>;
}

function PaperBalanceTable({title,rows}) {
  return <section><h2>{title}</h2>
    <table aria-label={title}><colgroup><col style={{width:"67%"}}/><col style={{width:"33%"}}/></colgroup>
      <tbody>{rows.map(({id,label,value,emphasis,tone},i)=><tr key={id||i} className={emphasis?"paper-grand":""}>
        <td>{label}</td><PaperNumber value={value} tone={tone}/></tr>)}</tbody>
    </table>
  </section>;
}

// Prepare display rows without changing the underlying financial figures.
function paperClosingLists({hasAssessmentActivity,assessmentTotals,cashBridgeRows,cashRows,closing,
  ordinaryBills,obligationsKnown,owed,receivables,expected}) {
  const bridge = cashBridgeRows.filter(([label,value]) =>
    !["Opening deposits into new wallets","Unreconciled difference"].includes(label) || value!==0
  ).map(([label,value])=>({label,value,emphasis:label==="Closing cash balance",tone:value!==null&&value<0?"paper-expense":""}));
  const cash = [...cashRows.map(w=>({id:w.id,label:w.name,value:w.balance})),
    {label:"Total cash and bank balances",value:closing,emphasis:true}];
  const payables = [
    ...(obligationsKnown?ordinaryBills.map(o=>({id:o.id,label:o.name,value:o.balance,tone:"paper-expense"})):[]),
    ...(obligationsKnown&&hasAssessmentActivity?[{label:"Assessment liabilities (see assessment summary)",value:assessmentTotals.outstanding,tone:"paper-expense"}]:[]),
    {label:"Total outstanding obligations",value:owed,emphasis:true,tone:"paper-expense"},
    {label:"Net available funds",value:closing===null||owed===null?null:closing-owed,emphasis:true},
  ];
  const incoming = [...(receivables||[]).map(r=>({id:r.id,label:`${r.name} · ${r.donor}`,value:r.balance})),
    {label:"Total funds to receive",value:expected,emphasis:true}];
  return {bridge,cash,payables,incoming};
}

function paperClosingFits(lists, assessmentTotals) {
  return assessmentTotals.rows.length <= 6 && Object.values(lists).every(list =>
    list.length <= 10 && list.every(row => row.label.length <= 72 &&
      (row.value === null || money(row.value).length <= 13))
  );
}

function PaperFinalAccounts({bridge,hasAssessmentActivity,cashExpense,cashKnown,difference}) {
  return <>
    <PaperBalanceTable title="Final accounts" rows={bridge}/>
    {hasAssessmentActivity && <p className="paper-note">Actual cash expenditure: {formatCurrency(cashExpense)}.</p>}
    {!cashKnown && <p className="paper-note paper-warning">Historical cash balances unavailable: wallet opening data or ledger reconciliation is incomplete.</p>}
    {difference!==null && Math.abs(difference)>0.01 && <p className="paper-note paper-warning">Recorded cash movements do not reconcile with wallet balances. Review before signing.</p>}
  </>;
}
function PaperPayables({payables,obligationsKnown,assessmentTotals}) {
  return <>
    <PaperBalanceTable title="Outstanding obligations" rows={payables}/>
    {!obligationsKnown && <p className="paper-note paper-warning">Historical obligations unavailable until payment history is complete.</p>}
    {assessmentTotals.overpaid>0 && <p className="paper-note paper-warning">Assessment overpayments: {formatCurrency(assessmentTotals.overpaid)}. No refund or credit recorded.</p>}
  </>;
}
function PaperIncoming({incoming,receivables}) {
  return <>
    <PaperBalanceTable title="Outstanding contributions" rows={incoming}/>
    <p className="paper-note">{receivables===null?"Outstanding contribution history is unavailable.":"Expected receipts are excluded from cash, income and available funds until received."}</p>
  </>;
}
function PaperSignoff() {
  return <div className="paper-signoff-wrap">
    <p className="paper-note">Cash and liabilities summary, not a full balance sheet.</p>
    <div className="paper-signoff"><div>Prepared by / Date</div><div>Reviewed by / Date</div></div>
  </div>;
}

function PaperClosing(props) {
  const lists = paperClosingLists(props);
  const compact = !props.portrait && paperClosingFits(lists,props.assessmentTotals);
  return <>
    <div className={compact ? "paper-closing-grid" : "paper-columns-stack"}>
      <div>
        <PaperFinalAccounts {...props} {...lists}/>
        <PaperPayables {...props} {...lists}/>
      </div>
      <div>
        {props.hasAssessmentActivity && <PaperAssessments {...props}/>}
        <PaperBalanceTable title="Final cash analysis" rows={lists.cash}/>
        <PaperIncoming {...props} {...lists}/>
      </div>
    </div>
    <PaperSignoff/>
  </>;
}

// The two columns flow independently, rather than forcing each section
// to align to the height of the larger neighbouring table.
function PaperMonthlySummary(props) {
  const parts = paperComparisonParts(props);
  const lists = paperClosingLists(props);
  if (!paperComparisonFits(parts) || !paperClosingFits(lists,props.assessmentTotals)) {
    return <>
      <PaperComparative {...props}/>
      <h2 className="paper-section-heading">Closing position</h2>
      <PaperClosing {...props}/>
    </>;
  }
  const dense = Math.max(...parts.map(part=>part.rows.length)) >= 16;
  return <div className={dense ? "paper-dense-summary" : ""}>
    <div className="paper-comparison-grid paper-monthly-columns">
      <div>
        <PaperComparisonPart part={parts[0]} compact/>
        <PaperFinalAccounts {...props} {...lists}/>
        {props.hasAssessmentActivity && <PaperAssessments {...props}/>}
      </div>
      <div>
        <PaperComparisonPart part={parts[1]} compact/>
        <PaperBalanceTable title="Final cash analysis" rows={lists.cash}/>
        <PaperPayables {...props} {...lists}/>
        <PaperIncoming {...props} {...lists}/>
      </div>
    </div>
    <PaperComparativeNotes {...props}/>
    <PaperSignoff/>
  </div>;
}

// A monthly statement uses a portrait ledger followed by a landscape
// summary, matching the practical two-sheet structure used by parishes.
// Named pages continue naturally if a register exceeds the available space.
function PrintAccounts(props) {
  const {completeMonthly,reportView,titles,parishName,logoUrl,period,current,monthly} = props;
  const header = title => <PaperHeader {...{parishName,logoUrl,period,title}}/>;
  const detailClass = "paper-ledger-sheet" + (current.length > 46 ? " paper-dense" : "");
  return <article className="accounts-paper" aria-label="Printable financial accounts">
    {reportView === "detailed" && <div className={detailClass}>
      {header(titles.detailed)}
      <PaperDetail {...props}/>
      {!completeMonthly && <>
        <h2 className="paper-section-heading">Closing position</h2>
        <PaperClosing {...props} portrait/>
      </>}
    </div>}
    {(completeMonthly || reportView !== "detailed") && <div className="paper-summary-sheet">
      {header(completeMonthly ? "Monthly comparative summary" :
        reportView === "comparative" ? titles.comparative : titles.closing)}
      {(completeMonthly || (monthly && reportView === "comparative")) ? <PaperMonthlySummary {...props}/> : <>
        {reportView === "comparative" && <PaperComparative {...props}/>}
        {reportView!=="closing" && <h2 className="paper-section-heading">Closing position</h2>}
        <PaperClosing {...props}/>
      </>}
    </div>}
  </article>;
}
