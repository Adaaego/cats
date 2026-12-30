import { formatCurrency as currency, formatDisplayDate as readableDate } from "../Lib/displayFormats";
// Read-only analytics organised around the questions parish leaders need answered.
import { useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, CalendarDays, ChartNoAxesCombined, Download, FileText,
  RefreshCw, Users, Wallet, Banknote, Scale } from "lucide-react";
import { useOrganization } from "../firebase/organizationContext";
import ReportingPeriodsGate from "./ReportingPeriodsGate";
import { canReadAnalytics, useParishAnalytics } from "../Lib/useParishAnalytics";
import { analyticsPeriod, attendanceDataset, congregationAnalytics, financialAnalytics,
  givingAnalytics, givingCollectionOptions, serviceName, serviceGroup, serviceFilterOptions, MONTHS } from "../Lib/parishAnalytics";
import { todayDate, reportingMonthForDate } from "../Lib/reportingPeriods";
import { exportFilename } from "../Lib/exportNaming";
import { TrendChart, SourceDonut, BudgetChart, sourceColors, serviceLabel } from "./AnalyticsCharts";
import { chartColors as palette } from "../Lib/embleChartTheme";
import { ServiceExplorer, ServiceHistoryInsights } from "./ServiceAnalyticsInsights";
import { exportAnalyticsReport } from "../Lib/analyticsReport";
import "./analytics.css";

const TABS = [["finance", "Finances"], ["congregation", "Attendance"], ["giving", "Attendance & Giving"]];
const numeric = (value, decimals = 0) => value == null ? "—" : value.toLocaleString("en-GH",{ minimumFractionDigits: decimals, maximumFractionDigits: decimals });
const pct = value => value == null ? "—" : numeric(value,1) + "%";
const fullMoney = value => value == null ? "—" : numeric(value,2);
const format = (value, unit) => unit === "money" ? currency(value) : numeric(value, unit === "average" ? 1 : 0);


function Metric({ label, value, detail, icon: Icon, tone, previous, unit = "money", favor }) {
  const delta = previous != null && previous > 0 && value != null ? (value - previous) / previous * 100 : null;
  const favorable = delta === null || !favor || delta === 0 ? "" : (favor === "down" ? delta < 0 : delta > 0) ? "an-positive" : "an-negative";
  return <div className="an-card an-metric">
    <div className="an-metric-label">{label}{Icon && <span className="an-icon"><Icon size={18} strokeWidth={1.7}/></span>}</div>
    <strong className={tone || ""}>{format(value,unit)}</strong>
    {previous !== undefined && <span className={"an-change " + favorable}>{delta !== null && delta !== 0 && (delta > 0 ? <ArrowUpRight size={15}/> : <ArrowDownRight size={15}/>)}
      {delta === null ? (previous == null ? "No previous figures" : "Previous: " + format(previous,unit)) : delta === 0 ? "Same as previous period" : numeric(Math.abs(delta),1) + "% " + (delta > 0 ? "higher" : "lower") + " than previous period"}</span>}
    {detail && <small>{detail}</small>}
  </div>;
}
function Panel({ title, description, children, className = "" }) {
  return <section className={"an-card an-panel " + className}>
    <div className="an-panel-heading"><h3>{title}</h3>{description && <p>{description}</p>}</div>
    {children}
  </section>;
}
function Empty({ children }) { return <p className="an-empty">{children}</p>; }

// A consistent period axis and exact-value table accompany the chart. A dash
// means an unrecorded value; zero is a real observation, not a missing record.
function Trend({ rows, series, unit = "money", title, description, missing, style = "bar" }) {
  const valid = (row,key) => !missing?.(row) && Number.isFinite(row[key]);
  return <Panel title={title} description={description}>
    <div className="an-legend">{series.map(s => <span key={s.key}><i style={{background:s.color}}/>{s.label}</span>)}</div>
    {!rows.some(row=>series.some(s=>valid(row,s.key))) ? <Empty>No recorded figures for this period.</Empty> :
      <TrendChart rows={rows} series={series} unit={unit} title={title} missing={missing} style={style}/>}
    <details className="an-exact"><summary>View exact figures</summary>
      <div className="an-table-wrap"><table><thead><tr><th>Period</th>{series.map(s=><th key={s.key}>{s.label}</th>)}</tr></thead>
        <tbody>{rows.map(row=><tr key={row.start}><td>{row.label}</td>{series.map(s=><td key={s.key}>{valid(row,s.key)?format(row[s.key],unit):"—"}</td>)}</tr>)}</tbody></table></div>
    </details>
  </Panel>;
}

function Breakdown({ title, description, rows, total, unit = "money", rose = false }) {
  return <Panel title={title} description={description}>
    {rows.length ? <div className="an-breakdown-layout">
      {total>0 && <SourceDonut rows={rows} total={total} unit={unit} rose={rose}/>}
      <div className="an-rank">{rows.map((row,i)=><div className="an-rank-row" key={row.id || row.label}>
        <div className="an-rank-label"><span><i style={{background:sourceColors[Math.min(i,4)]}}/>{row.label}</span><strong>{format(row.amount,unit)}</strong><span>{pct(row.share)}</span></div>
        <div className="an-track"><div style={{width:(row.share||0)+"%",background:sourceColors[Math.min(i,4)]}}/></div>
      </div>)}
      {rows.length>5 && <small className="an-note">Smaller sources are grouped in the chart only.</small>}
      </div>
    </div>:<Empty>Nothing recorded for this period.</Empty>}
    {total != null && <div className="an-total-row"><span>Total</span><strong>{format(total,unit)}</strong></div>}
  </Panel>;
}
const comparison = [
  {key:"income",label:"Income",color:palette.income},
  {key:"expense",label:"Expenses",color:palette.expense},
];

function FinancialView({ result: r, period }) {
  return <>
    <div className="an-metrics">
      <Metric label="Total income" value={r.income} previous={r.previous.income} favor="up" icon={Banknote}/>
      <Metric label="Total expenses" value={r.expense} previous={r.previous.expense} icon={Wallet} detail="Includes assessments due, even if unpaid"/>
      <Metric label={r.surplus < 0 ? "Deficit" : "Surplus"} value={r.surplus} previous={r.previous.surplus} favor="up" tone={r.surplus<0?"an-negative":"an-positive"} icon={Scale}/>
      <Metric label="Money still to pay" value={r.obligations?.balance} icon={Wallet} detail={"As at " + readableDate(period.range.end)}/>
    </div>
    <div className="an-lead">
      <div><span>Service collections</span><strong>{currency(r.collectionTotal)}</strong><small>{r.income>0?pct(r.collectionTotal/r.income*100)+" of income":"No income recorded"}</small></div>
      <div><span>Money in church wallets today</span><strong>{currency(r.walletBalance)}</strong><small>{r.walletRows.length} {r.walletRows.length===1?"wallet":"wallets"} · current balance, not historical</small></div>
      <div><span>Cash received less cash paid</span><strong>{currency(r.cashMovement)}</strong><small>For the selected dates; not the wallet balance</small></div>
      <div><span>Expenses compared with income</span><strong>{pct(r.expenseShare)}</strong><small>{r.expenseShare==null?"No income to compare":r.expenseShare>100?"Expenses exceeded income":"Share of income used by recorded expenses"}</small></div>
    </div>
    <p className="an-insight-line">{r.surplus>0?<>Income was <strong>{currency(r.surplus)} more</strong> than recorded expenses.</>:r.surplus<0?<>Expenses exceeded income by <strong>{currency(-r.surplus)}</strong>.</>:"Income and recorded expenses were equal."} {r.obligations?.balance>0&&<>The church still owed <strong>{currency(r.obligations.balance)}</strong> at the end of this period.</>}</p>
    <Trend title="Income and expenses" rows={r.trend} series={comparison} description="Recorded figures for the selected reporting period"/>
    <div className="an-grid">
      <Breakdown title="Where the money came from" description={r.incomeSources.length ? r.incomeSources[0].label+" was the largest income source ("+pct(r.incomeSources[0].share)+")." : undefined} rows={r.incomeSources} total={r.income} rose/>
      <Breakdown title="Where the money went" description={r.expenseSources.length ? r.expenseSources[0].label+" was the largest expense ("+pct(r.expenseSources[0].share)+")." : undefined} rows={r.expenseSources} total={r.expense}/>
    </div>
    <div className="an-grid">
      <Panel title="Collections by service" description="Share of service collections only, excluding standalone income.">
        {r.collectionTotal>0?<div className="an-rank an-rank-unlimited">{r.collectionServiceDays.filter(row=>row.amount>0).map((row,i)=><div key={row.id} className="an-rank-row"><div className="an-rank-label"><span>{row.label}</span><strong>{currency(row.amount)}</strong><span>{pct(row.share)}</span></div><div className="an-track"><div style={{width:row.share+"%",background:sourceColors[i%sourceColors.length]}}/></div></div>)}</div>:<Empty>No service collections for this period.</Empty>}
      </Panel>
      <Panel title="Where the church's money is held" description="Current balances, regardless of the selected reporting period.">
        {r.walletRows.length?<div className="an-table-wrap"><table><thead><tr><th>Wallet</th><th>Current balance</th></tr></thead><tbody>{r.walletRows.map(row=><tr key={row.id}><td>{row.name}</td><td>{currency(row.amount)}</td></tr>)}</tbody></table></div>:<Empty>No wallets recorded.</Empty>}
        <div className="an-total-row"><span>Total balance today</span><strong>{currency(r.walletBalance)}</strong></div>
      </Panel>
    </div>
    <Panel title="Are we keeping to our budget?" description="Actual income and expenses include items that were not budgeted.">
      {!r.budget ? <Empty>{period.type==="weekly"?"Budget projections are set by month. Select a monthly, quarterly or annual period.":"No budget projections for this period."}</Empty> :
        <><div className="an-lead an-budget-lead">
          <div><span>Expense budget used</span><strong>{pct(r.budget.expense.used)}</strong><small>{r.budget.expense.budget==null?"No expense budget recorded":r.budget.expense.budget===0?"The expense budget is zero":r.budget.expense.variance<0?"Over the expense budget":"Of the planned expenses"}</small></div>
          <div><span>{r.budget.expense.variance<0?"Over budget":"Expense budget remaining"}</span><strong>{currency(r.budget.expense.variance==null?null:Math.abs(r.budget.expense.variance))}</strong></div>
          <div><span>Income target reached</span><strong>{pct(r.budget.income.used)}</strong></div>
        </div><BudgetChart budget={r.budget}/><div className="an-table-wrap"><table><thead><tr><th>Budget</th><th>Planned</th><th>Actual</th><th>Above / below plan</th></tr></thead><tbody>
          {["income","expense"].map(type=>{const line=r.budget[type];return <tr key={type}><td>{type==="income"?"Income":"Expenses"}<small>{line.monthsBudgeted} of {line.months} months with applicable budget lines</small></td>
            <td>{currency(line.budget)}</td><td>{currency(line.actual)}</td><td className={line.variance==null?"":line.variance<0?"an-negative":"an-positive"}>{line.variance==null?"—":line.variance===0?"On plan":currency(Math.abs(line.variance))+" "+((type==="income"?line.variance>0:line.variance<0)?"above":"below")}</td></tr>;})}
        </tbody></table></div><p className="an-note">The full monthly budget is used even if the month has not ended. Weekly budgets are not configured.</p></>}
    </Panel>
    <Panel title="Assessments due and paid" description="Only recorded charges and payments, not estimates.">
      <div className="an-inline-metrics">
        <div><span>Charged this period</span><strong>{currency(r.assessment.charged)}</strong></div>
        <div><span>Paid this period</span><strong>{currency(r.assessment.paid)}</strong></div>
        <div><span>Outstanding at period end</span><strong className="an-accent">{currency(r.assessment.outstanding)}</strong></div>
      </div>
      {r.assessment.rows.length ? <div className="an-table-wrap"><table><thead><tr><th>Assessment</th><th>Opening outstanding</th><th>Charged</th><th>Paid</th><th>Outstanding</th><th>Overpaid</th></tr></thead><tbody>
        {r.assessment.rows.map(row=><tr key={row.id}><td>{row.label}</td><td>{fullMoney(row.opening)}</td><td>{fullMoney(row.charged)}</td><td>{fullMoney(row.paid)}</td><td>{fullMoney(row.outstanding)}</td><td>{fullMoney(row.overpaid)}</td></tr>)}
      </tbody></table></div> : <Empty>No assessment activity or outstanding charges at this date.</Empty>}
      <p className="an-note">Amounts paid settle obligations; they are not counted again as expenses.</p>
    </Panel>
    <Panel title="Money owed and expected" description={"Balances as at " + readableDate(period.range.end) + ". Obligations include unpaid assessments."}>
      <div className="an-grid">{[["Funds to receive",r.pledges],["Funds to pay",r.obligations]].map(([label,entry])=><div className="an-subcard" key={label}><span>{label}</span>
        <strong>{entry?currency(entry.balance):"Unavailable"}</strong>
        <small>{entry?entry.count + " outstanding commitments · " + currency(entry.settled) + " settled in period":"Linked entries could not be reconciled. Check the Outstanding Funds register."}</small>
      </div>)}</div>
    </Panel>
  </>;
}

function Composition({ result: r }) {
  // The primary groups are mutually exclusive; children are not split by sex.
  const rows=[{label:"Men",amount:r.sexServices?r.male:null,color:palette.male},{label:"Women",amount:r.sexServices?r.female:null,color:palette.female},
    ...(r.unknownAdults > 0 ? [{label:"Adults without breakdown",amount:r.unknownAdults,color:palette.unknown}] : []),{label:"Children",amount:r.children,color:palette.child}].map(row=>({...row,share:r.total>0&&row.amount!=null?100*row.amount/r.total:null}));
  return <Panel title="Who attended?" description={r.sexServices+" of "+r.services+" services recorded male and female counts. Figures are visits, not separate people."}>
    {!r.services?<Empty>No finalized attendance for this period.</Empty>:<>
      <div className="an-stack-bar" aria-label="Attendance composition">{rows.filter(row=>row.amount>0).map(row=><div key={row.label} title={row.label+": "+pct(row.share)} style={{width:(row.share || 0)+"%",background:row.color}}/>)}</div>
      <div className="an-composition">{rows.map(row=><div key={row.label}><span><i style={{background:row.color}}/>{row.label}</span><strong>{numeric(row.amount)}</strong><small>{pct(row.share)} of total attendance</small></div>)}</div>
      <div className="an-total-row"><span>Adults {numeric(r.adults)} · Children {numeric(r.children)}</span><strong>{numeric(r.total)} total</strong></div></>}
  </Panel>;
}

function CongregationView({ result: r, period }) {
  const highest=r.serviceDetails.reduce((best,row)=>!best||row.total>best.total?row:best,null);
  const lowest=r.serviceDetails.reduce((best,row)=>!best||row.total<best.total?row:best,null);
  return <>
    <div className="an-metrics">
      <Metric label="Total attendance" value={r.services?r.total:null} previous={r.previous.services?r.previous.total:null} unit="count" icon={Users} detail="Visits, not unique people"/>
      <Metric label="Average per service" value={r.average} previous={r.previous.average} unit="average" icon={ChartNoAxesCombined}/>
      <Metric label="Services counted" value={r.services} unit="count" icon={CalendarDays}/>
      <Metric label="Highest attendance" value={highest?.total??null} unit="count" icon={Users} detail={highest?serviceLabel(highest):undefined}/>
    </div>
    {r.services>0&&<p className="an-insight-line">{r.previous.average!=null?<>Average attendance was <strong>{numeric(r.average,1)}</strong> people per service, compared with {numeric(r.previous.average,1)} in the previous period.</>:<>Average attendance was <strong>{numeric(r.average,1)}</strong> people per service. No previous attendance figures are available.</>} {lowest&&<>The lowest recorded attendance was {numeric(lowest.total)} ({serviceLabel(lowest)}).</>}</p>}
    <Trend title="Attendance over time" style="area" description="Total attendance in each part of the selected period." rows={r.trend} series={[{key:"adults",label:"Adults",color:palette.adult},{key:"children",label:"Children",color:palette.child}]} unit="count" missing={row=>!row.services}/>
    <div className="an-grid">
      <Composition result={r}/>
      <Panel title="Attendance by service type">
        {r.serviceTypes.length ? <div className="an-table-wrap"><table><thead><tr><th>Service</th><th>Services</th><th>Attendance</th><th>Average</th></tr></thead><tbody>
          {r.serviceTypes.map(row=><tr key={row.id}><td>{row.label}</td><td>{numeric(row.services)}</td><td>{numeric(row.total)}</td><td>{numeric(row.average,1)}</td></tr>)}</tbody></table></div>:<Empty>No attendance recorded.</Empty>}
      </Panel>
    </div>
    <ServiceExplorer key={period.label} rows={r.serviceDetails}/>
    <ServiceHistoryInsights rows={r.serviceDetails}/>
    {r.visitorServices>0&&<Panel title="Adult visitors" description={"Recorded separately in "+r.visitorServices+" of "+r.services+" services. Manual headcounts do not identify visitors."}><div className="an-total-row"><span>Adult visitor visits</span><strong>{numeric(r.visitors)}</strong></div></Panel>}
    {r.participation.sessions>0&&<Panel title="Members marked present" description="Only services with individual attendance marking are included.">
      <div className="an-inline-metrics">
        <div><span>Different members who attended</span><strong>{r.participation.sessions?numeric(r.participation.unique):"—"}</strong></div>
        <div><span>Attendance among listed members</span><strong>{pct(r.participation.rate)}</strong></div>
        <div><span>Services with individual marking</span><strong>{numeric(r.participation.sessions)}</strong></div>
      </div>
      <p className="an-note">{r.participation.sessions?numeric(r.participation.presentMarks)+" present marks out of "+numeric(r.participation.rosterMarks)+" roster places across these services.":"No finalized roster-based services in this period."}</p>
    </Panel>}
    {r.extras.length>0&&<Panel title="Other attendance counts" description="Based on the fields recorded at each service. Additional figures do not increase total attendance.">
      {r.extras.length ? <div className="an-extra-grid">{r.extras.map(row=><div className="an-subcard" key={row.id}>
        <span>{row.name}</span><strong>{row.captured?numeric(row.count):"—"}</strong>
        {row.share!=null&&<><div className="an-track"><div style={{width:row.share+"%",background:palette.income}}/></div><small>{pct(row.share)} of attendance in services with this count ({numeric(row.denominator)})</small></>}
        <small>{row.captured} of {row.configured} applicable services recorded this count{row.captured<r.services?" · Coverage varies":""}.</small>
        {row.captured>0&&row.share==null&&!row.withinAttendance&&<small>Count exceeds attendance in at least one service; percentage not shown.</small>}
      </div>)}</div>:<Empty>No additional attendance counts were captured for the selected services.</Empty>}
    </Panel>}
    <p className="an-note">{r.excluded.length>0?numeric(r.excluded.length)+" service records without confirmed counts were left out. ":""}{r.legacy>0?numeric(r.legacy)+" older services use their saved headcounts. ":""}Attendance is a count of visits across services, not the number of different people in the church.</p>
  </>;
}

function GivingView({ result: r, collectionLabel }) {
  return <>
    <div className="an-metrics">
      <Metric label="People attending" value={r.services?r.total:null} previous={r.previous.services?r.previous.total:null} unit="count" icon={Users} detail="Visits at services with giving recorded"/>
      <Metric label="Collections received" value={r.services?r.collections:null} previous={r.previous.services?r.previous.collections:null} icon={Banknote}/>
      <Metric label="Average giving per visit" value={r.perAttendee} previous={r.previous.perAttendee} icon={Wallet} detail="Total collections ÷ attendance, not individual donations"/>
      <Metric label="Services compared" value={r.services} unit="count" icon={CalendarDays}/>
    </div>
    <p className="an-note"><strong>Collections included:</strong> {collectionLabel}. Only services with both the selected collection and an attendance count are compared. A recorded zero is included; a missing amount is not.</p>
    <ServiceHistoryInsights rows={r.serviceDetails} giving/>
    <ServiceExplorer rows={r.serviceDetails} giving/>
    <Panel title="Records included in this comparison">
      <div className="an-inline-metrics">
        <div><span>Recorded collections</span><strong>{currency(r.totalCollections)}</strong></div>
        <div><span>Collections without attendance recorded</span><strong>{currency(r.unpairedCollections)}</strong><small>{r.unpairedServices} services</small></div>
        <div><span>Services without these collections</span><strong>{numeric(r.attendanceOnly)}</strong></div>
      </div>
      <p className="an-note">Standalone donations, pledges and other income are not included. Services with zero attendance are left out of the giving-per-visit average. A change in attendance does not necessarily explain a change in collections.</p>
    </Panel>
  </>;
}

// Export only aggregated analytics and the paired service totals (no personal
// names or member IDs). Guard user-configured labels against CSV formulas.
function downloadAnalytics(workspace, tab, period, kind, r, collectionLabel, selectedServiceLabel=serviceName(kind)) {
  const rows=[["Parish",workspace.organization?.name || "Parish"],["Analytics",TABS.find(t=>t[0]===tab)[1]],["From",period.range.start],["To",period.range.end],["Service type",tab==="finance"?"All":selectedServiceLabel],...(tab==="giving"?[["Collections",collectionLabel]]:[]),[]];
  const push=(heading,headers,values)=>rows.push([heading],headers,...values,[]);
  const showAdultRemainder = (r.serviceDetails || []).some(row => (row.sex?.unknown ?? row.adults) > 0);
  if (tab==="finance") {
    push("Summary",["Metric","Selected (GHS)","Previous (GHS)"],[["Income",r.income,r.previous.income],["Expenditure",r.expense,r.previous.expense],["Surplus / deficit",r.surplus,r.previous.surplus],["Cash received less cash paid",r.cashMovement,null],["Service collections",r.collectionTotal,null],["Money still to pay",r.obligations?.balance,null],["Current wallet balance (today)",r.walletBalance,null]]);
    push("Current wallets",["Wallet","GHS"],r.walletRows.map(row=>[row.name,row.amount]));
    push("Collections by service",["Service","GHS","Share (%)"],r.collectionServiceDays.map(row=>[row.label,row.amount,row.share]));
    push("Expenses as a share of income",["Percent"],[[r.expenseShare]]);
    push("Trend",["From","To","Income","Expenditure","Surplus"],r.trend.map(p=>[p.start,p.end,p.income,p.expense,p.surplus]));
    for (const [label,list] of [["Income sources",r.incomeSources],["Expense sources",r.expenseSources]]) push(label,["Account","GHS","Share (%)"],list.map(a=>[a.label,a.amount,a.share]));
    if(r.budget) push("Budget (planned months started)",["Type","Budget","Actual","Favourable variance","Budget used (%)","Months budgeted","Months"],["income","expense"].map(k=>[k,r.budget[k].budget,r.budget[k].actual,r.budget[k].variance,r.budget[k].used,r.budget[k].monthsBudgeted,r.budget[k].months]));
    push("Assessments",["Assessment","Opening","Charged","Paid","Outstanding","Overpaid"],r.assessment.rows.map(a=>[a.label,a.opening,a.charged,a.paid,a.outstanding,a.overpaid]));
    push("Outstanding funds",["Type","Balance at period end","Settlements this period"],[["To receive",r.pledges?.balance,r.pledges?.settled],["To pay (includes assessments)",r.obligations?.balance,r.obligations?.settled]]);
  } else if(tab==="congregation") {
    push("Attendance",["Metric","Count"],[["Services with headcounts",r.services],["Total attendance",r.services?r.total:null],["Adults",r.services?r.adults:null],["Men",r.services?r.male:null],["Women",r.services?r.female:null],...(r.unknownAdults>0?[["Adults without breakdown",r.unknownAdults]]:[]),["Children",r.services?r.children:null],["Average per service",r.average],["Adult visitor visits",r.visitors],["Services recording adult visitors",r.visitorServices],["Different members who attended",r.participation.sessions?r.participation.unique:null],["Attendance among listed members (%)",r.participation.rate],["Excluded provisional/incomplete records",r.excluded.length]]);
    push("Trend",["From","To","Adults","Children","Attendance"],r.trend.map(p=>[p.start,p.end,p.services?p.adults:null,p.services?p.children:null,p.services?p.total:null]));
    push("Attendance by service type",["Service","Services","Attendance","Average"],r.serviceTypes.map(row=>[row.label,row.services,row.total,row.average]));
    push("Additional counts",["Field","Count","Services recorded","Applicable services","Attendance in captured services","Share (%)"],r.extras.map(a=>[a.name,a.captured?a.count:null,a.captured,a.configured,a.denominator,a.share]));
  } else {
    push("Summary",["Matched services","Attendance","Matched collections","Collections per attendee","Unmatched collections","Unmatched services","Services without these collections"],[[r.services,r.total,r.collections,r.perAttendee,r.unpairedCollections,r.unpairedServices,r.attendanceOnly]]);
    push("Service comparison",["Date","Service","Number","Men","Women",...(showAdultRemainder?["Adults without breakdown"]:[]),"Children","Attendance","Collections","Per attendee","Previous service date","Previous service number","Attendance change","Collections change (GHS)"],r.paired.map(p=>[p.date,(p.eventName || serviceName(serviceGroup(p), p)),p.showServiceNumber?p.number:null,p.sex?.male,p.sex?.female,...(showAdultRemainder?[p.sex?.unknown??p.adults]:[]),p.children,p.total,p.collections,p.perAttendee,p.previous?.date,p.previous?.showServiceNumber?p.previous.number:null,p.attendanceChange,p.collectionsChange]));
    push("Collection breakdown by service",["Date","Service","Number","Collection","GHS","Share (%)"],r.paired.flatMap(p=>p.collectionSources.map(c=>[p.date,(p.eventName || serviceName(serviceGroup(p), p)),p.number,c.label,c.amount,c.share])));
    push("Trend",["From","To","Attendance","Collections"],r.trend.map(p=>[p.start,p.end,p.services?p.total:null,p.services?p.collections:null]));
  }
  if(tab!=="finance"){
    if(tab==="congregation")push("Attendance by service",["Date","Service","Number","Men","Women",...(showAdultRemainder?["Adults without breakdown"]:[]),"Children","Total"],r.serviceDetails.map(p=>[p.date,(p.eventName || serviceName(serviceGroup(p), p)),p.number,p.sex?.male,p.sex?.female,...(showAdultRemainder?[p.sex?.unknown??p.adults]:[]),p.children,p.total]));
    push("Additional attendance by service",["Date","Service","Number","Field","Count","Share of attendance (%)"],r.serviceDetails.flatMap(p=>p.extras.map(f=>[p.date,(p.eventName || serviceName(serviceGroup(p), p)),p.number,f.name,f.value,f.value!=null&&p.total>0&&f.value<=p.total?100*f.value/p.total:null])));
  }
  const cell=value=>{
    if(typeof value==="number")return Number.isFinite(value)?String(Math.round(value*100)/100):"";
    let str=String(value??"");
    if(/^[\s]*[=+\-@\t\r]/.test(str))str="'"+str;
    return '"'+str.replace(/"/g,'""')+'"';
  };
  const url=URL.createObjectURL(new Blob(["\ufeff"+rows.map(row=>row.map(cell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8;"}));
  const a=document.createElement("a");a.href=url;a.download=exportFilename(workspace,TABS.find(t=>t[0]===tab)[1],period.range.start+" to "+period.range.end);a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function AnalyticsContent({ settings }) {
  const workspace=useOrganization();
  const reportContent=useRef(null);
  const [exportError,setExportError]=useState("");
  const today=todayDate();
  const current=reportingMonthForDate(today,settings);
  const [tab,setTab]=useState("finance");
  const [kind,setKind]=useState("all");
  const [collection,setCollection]=useState("all");
  const [selection,setSelection]=useState({type:"monthly",year:current.year,month:current.monthIndex,quarter:Math.floor(current.monthIndex/3),weekDate:today});
  // Changing dates starts a fresh collection selection, avoiding a hidden filter.
  const update=(key,value)=>{setSelection(old=>({...old,[key]:value}));setCollection("all");};
  const period=useMemo(()=>analyticsPeriod(selection,settings,today),[selection,settings,today]);
  const {data,error,retry}=useParishAnalytics(workspace,tab);
  const attendance=useMemo(()=>{
    if(!data||tab==="finance")return null;
    try { return attendanceDataset(data.attendanceRecords,data["service-records"]); }
    catch (e) { return {error:e.message}; }
  },[data,tab]);
  const serviceOptions=useMemo(()=>serviceFilterOptions(attendance && !attendance.error
    ? attendance : {events:[],groups:[]}),[attendance]);
  // If a parish or available records change, do not retain a hidden weekday filter.
  const visibleKind=serviceOptions.some(row=>row.id===kind)?kind:"all";
  const selectedServiceLabel=serviceOptions.find(row=>row.id===visibleKind)?.label || "All services";
  const options=useMemo(()=>{
    if(!attendance||attendance.error||!period||tab!=="giving")return [];
    try { return givingCollectionOptions(attendance,period,visibleKind); }
    catch { return []; } // The calculation below reports malformed records.
  },[attendance,period,visibleKind,tab]);
  const selectedCollection=options.some(row=>row.id===collection)?collection:"all";
  const collectionLabel=options.find(row=>row.id===selectedCollection)?.label||"All collections";
  const result=useMemo(()=>{
    if(!data||!period)return null;
    try {
      if(tab==="finance")return {value:financialAnalytics(data,period)};
      if(attendance?.error)throw new Error(attendance.error);
      return {value:tab==="congregation"?congregationAnalytics(attendance,data.members,period,visibleKind):givingAnalytics(attendance,period,visibleKind,selectedCollection)};
    } catch (e) { console.error("Unable to calculate analytics:",e);return {error:e.message}; }
  },[data,period,visibleKind,tab,attendance,selectedCollection]);
  const ready=Boolean(result?.value && !error);
  async function printAnalytics(){
    setExportError("");
    if(!ready)return;
    try {
      await exportAnalyticsReport({source:reportContent.current,workspace,title:TABS.find(t=>t[0]===tab)[1],period,serviceType:tab==="finance"?"All income and expenses":selectedServiceLabel+(tab==="giving"?" · "+collectionLabel:"")});
    } catch(err){setExportError(err.message);}
  }
  const years=Array.from({length:Math.max(1,current.year-1999)},(_,i)=>current.year-i);
  return <div className="emble-analytics">
    <header className="an-header"><div><p className="eyebrow text-primary mb-2">Parish insights</p><h2 className="page-heading">Analytics</h2><p className="page-description mt-2">See how the church is doing financially, who attends and how collections change.</p></div>
      <div className="an-actions"><button type="button" className="an-secondary" onClick={retry}><RefreshCw size={16}/>Refresh</button><button type="button" className="an-secondary" disabled={!ready} onClick={()=>downloadAnalytics(workspace,tab,period,visibleKind,result.value,collectionLabel,selectedServiceLabel)}><Download size={16}/>Export CSV</button><button type="button" className="an-primary" disabled={!ready} onClick={printAnalytics}><FileText size={16}/>Export PDF</button></div></header>
    {exportError&&<p className="an-note an-negative" role="alert">{exportError}</p>}
    <nav aria-label="Analytics sections" className="an-tabs">{TABS.map(([id,label])=><button key={id} type="button" aria-current={id===tab?"page":undefined} onClick={()=>setTab(id)}>{label}</button>)}</nav>
    <div className="an-card an-filter">
      <div className="an-filter-top"><CalendarDays size={18}/><strong>Reporting period</strong></div>
      <div className="an-filters">
        <label>Period<select value={selection.type} onChange={e=>update("type",e.target.value)}><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="annual">Annual</option></select></label>
        {selection.type==="weekly"?<label>Date in week<input type="date" max={today} value={selection.weekDate} onChange={e=>update("weekDate",e.target.value)}/></label>:<><label>Year<select value={selection.year} onChange={e=>update("year",Number(e.target.value))}>{years.map(year=><option key={year}>{year}</option>)}</select></label>
          {selection.type==="monthly"&&<label>Month<select value={selection.month} onChange={e=>update("month",Number(e.target.value))}>{MONTHS.map((name,i)=><option key={name} value={i}>{name}</option>)}</select></label>}
          {selection.type==="quarterly"&&<label>Quarter<select value={selection.quarter} onChange={e=>update("quarter",Number(e.target.value))}>{[0,1,2,3].map(i=><option key={i} value={i}>Q{i+1} ({MONTHS[i*3].slice(0,3)}–{MONTHS[i*3+2].slice(0,3)})</option>)}</select></label>}</>}
        {tab!=="finance"&&<label>Service type<select aria-label="Service type" value={visibleKind} onChange={e=>{setKind(e.target.value);setCollection("all");}}>{serviceOptions.map(({id,label})=><option value={id} key={id}>{label}</option>)}</select></label>}
        {tab==="giving"&&<label>Collections to compare<select value={selectedCollection} onChange={e=>setCollection(e.target.value)}><option value="all">All collections</option>{options.map(row=><option key={row.id} value={row.id}>{row.label}</option>)}</select></label>}
      </div>
      <p className="an-note"><strong>{period?.label || "Period has not started"}</strong>{period?.partial?" · To date":""}{period?" · Previous: "+period.previousLabel:""}</p>
    </div>
    {error||result?.error?<div className="an-card an-status" role="alert"><strong>Analytics unavailable</strong><p>{error||result.error}</p><button className="an-secondary" onClick={retry}>Try again</button></div>:
      !period?<div className="an-card an-status">Choose a reporting period that has started.</div>:
      !ready?<div className="an-card an-status" role="status">Loading confirmed parish records…</div>:
      <div className="an-report-content" ref={reportContent}>
        {tab==="finance"?<FinancialView result={result.value} period={period}/>:tab==="congregation"?<CongregationView key={period.label+kind} result={result.value} period={period}/>:<GivingView key={period.label+kind+selectedCollection} result={result.value} collectionLabel={collectionLabel}/>}
      </div>}
  </div>;
}

export default function AnalyticsTab() {
  const workspace=useOrganization();
  if(!canReadAnalytics(workspace))return null;
  return <ReportingPeriodsGate>{settings=><AnalyticsContent settings={settings}/>}</ReportingPeriodsGate>;
}
