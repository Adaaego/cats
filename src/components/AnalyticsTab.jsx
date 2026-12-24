import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, CalendarDays, ChartNoAxesCombined, Download,
  RefreshCw, Users, Wallet, Banknote, Scale } from "lucide-react";
import { useOrganization } from "../firebase/organizationContext";
import ReportingPeriodsGate from "./ReportingPeriodsGate";
import { canReadAnalytics, useParishAnalytics } from "../Lib/useParishAnalytics";
import { analyticsPeriod, attendanceDataset, congregationAnalytics, financialAnalytics,
  givingAnalytics, MONTHS } from "../Lib/parishAnalytics";
import { todayDate, reportingMonthForDate } from "../Lib/reportingPeriods";
import { exportFilename } from "../Lib/exportNaming";
import { TrendChart, SourceDonut, BudgetChart, GivingScatter, sourceColors } from "./AnalyticsCharts";
import { chartColors as palette } from "../Lib/embleChartTheme";
import "./analytics.css";

const TABS = [["finance", "Financial Analytics"], ["congregation", "Congregation Analytics"], ["giving", "Attendance & Giving"]];
const KINDS = { all: "All services", sunday: "Sunday services", midweek: "Midweek services", special: "Special services", unknown: "Other recorded services" };
const numeric = (value, decimals = 0) => value == null ? "—" : value.toLocaleString("en-GH",{ minimumFractionDigits: decimals, maximumFractionDigits: decimals });
const currency = value => value == null ? "—" : (value < 0 ? "−" : "") + "GH₵ " + numeric(Math.abs(value),2);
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
      {delta === null ? (previous == null ? "No comparable data" : "Previous: " + format(previous,unit)) : numeric(Math.abs(delta),1) + "% " + (delta > 0 ? "higher" : delta < 0 ? "lower" : "change") + " vs previous"}</span>}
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

function Breakdown({ title, description, rows, total, unit = "money" }) {
  return <Panel title={title} description={description}>
    {rows.length ? <div className="an-breakdown-layout">
      {total>0 && <SourceDonut rows={rows} total={total} unit={unit}/>}
      <div className="an-rank">{rows.map((row,i)=><div className="an-rank-row" key={row.id || row.label}>
        <div className="an-rank-label"><span><i style={{background:sourceColors[Math.min(i,4)]}}/>{row.label}</span><strong>{format(row.amount,unit)}</strong><span>{pct(row.share)}</span></div>
      </div>)}
      {rows.length>5 && <small className="an-note">Smaller sources are grouped in the chart only.</small>}
      </div>
    </div>:<Empty>Nothing recorded for this period.</Empty>}
    {total != null && <div className="an-total-row"><span>Total</span><strong>{format(total,unit)}</strong></div>}
  </Panel>;
}
const comparison = [
  {key:"income",label:"Income",color:palette.income},
  {key:"expense",label:"Expenditure",color:palette.expense},
];

function FinancialView({ result: r, period }) {
  return <>
    <div className="an-metrics">
      <Metric label="Total income" value={r.income} previous={r.previous.income} favor="up" icon={Banknote}/>
      <Metric label="Total expenditure" value={r.expense} previous={r.previous.expense} icon={Wallet} detail="Includes assessment charges"/>
      <Metric label={r.surplus < 0 ? "Deficit" : "Surplus"} value={r.surplus} previous={r.previous.surplus} favor="up" tone={r.surplus<0?"an-negative":"an-positive"} icon={Scale}/>
      <Metric label="Net cash movement" value={r.cashMovement} icon={Wallet} detail="Income less actual cash expenditure; not wallet balance"/>
    </div>
    <Trend title="Income and expenditure" rows={r.trend} series={comparison} description="Recorded figures for the selected reporting period"/>
    <div className="an-grid">
      <Breakdown title="Sources of income" rows={r.incomeSources} total={r.income}/>
      <Breakdown title="Where money goes" rows={r.expenseSources} total={r.expense}/>
    </div>
    <Trend title="Surplus and deficit" rows={r.trend} series={[{key:"surplus",label:"Surplus / deficit",color:palette.positive}]}/>
    <Panel title="Budget vs actual" description="Actuals include unbudgeted income and expenditure.">
      {!r.budget ? <Empty>{period.type==="weekly"?"Budget projections are set by month. Select a monthly, quarterly or annual period.":"No budget projections for this period."}</Empty> :
        <><BudgetChart budget={r.budget}/><div className="an-table-wrap"><table><thead><tr><th>Budget</th><th>Planned</th><th>Actual</th><th>Favourable / (unfavourable)</th></tr></thead><tbody>
          {["income","expense"].map(type=>{const line=r.budget[type];return <tr key={type}><td>{type==="income"?"Income":"Expenditure"}<small>{line.monthsBudgeted} of {line.months} months with applicable budget lines</small></td>
            <td>{currency(line.budget)}</td><td>{currency(line.actual)}</td><td className={line.variance==null?"":line.variance<0?"an-negative":"an-positive"}>{currency(line.variance)}</td></tr>;})}
        </tbody></table></div><p className="an-note">Uses the monthly projections and overrides for reporting months that have started. A month in progress is compared to its full projection, not a prorated target.</p></>}
    </Panel>
    <Panel title="Assessments" description="Actual posted charges and payments, not estimates.">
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
    <Panel title="Outstanding funds" description={"Balances as at " + period.range.end + ". Obligations include unpaid assessments."}>
      <div className="an-grid">{[["Funds to receive",r.pledges],["Funds to pay",r.obligations]].map(([label,entry])=><div className="an-subcard" key={label}><span>{label}</span>
        <strong>{entry?currency(entry.balance):"Unavailable"}</strong>
        <small>{entry?entry.count + " outstanding commitments · " + currency(entry.settled) + " settled in period":"Linked entries could not be reconciled. Check the Outstanding Funds register."}</small>
      </div>)}</div>
    </Panel>
  </>;
}

function Composition({ result: r }) {
  // The primary groups are mutually exclusive; children are not split by sex.
  const rows=[{label:"Male adults",amount:r.male,color:palette.male},{label:"Female adults",amount:r.female,color:palette.female},
    {label:"Adults without sex recorded",amount:r.unknownAdults,color:palette.unknown},{label:"Children",amount:r.children,color:palette.child}].map(row=>({...row,share:r.total>0?100*row.amount/r.total:null}));
  return <Panel title="Attendance composition" description={"Share of all recorded attendance · Adult sex breakdown available for " + r.sexServices + " of " + r.services + " services."}>
    {!r.services?<Empty>No finalized attendance for this period.</Empty>:<>
      <div className="an-stack-bar" aria-label="Attendance composition">{rows.filter(row=>row.amount>0).map(row=><div key={row.label} title={row.label+": "+pct(row.share)} style={{width:(row.share || 0)+"%",background:row.color}}/>)}</div>
      <div className="an-composition">{rows.map(row=><div key={row.label}><span><i style={{background:row.color}}/>{row.label}</span><strong>{numeric(row.amount)}</strong><small>{pct(row.share)} of total attendance</small></div>)}</div>
      <div className="an-total-row"><span>Adults {numeric(r.adults)} · Children {numeric(r.children)}</span><strong>{numeric(r.total)} total</strong></div></>}
  </Panel>;
}

function CongregationView({ result: r, period }) {
  return <>
    <div className="an-metrics">
      <Metric label="Total attendance" value={r.services?r.total:null} previous={r.previous.services?r.previous.total:null} unit="count" icon={Users} detail="Visits, not unique people"/>
      <Metric label="Average per service" value={r.average} previous={r.previous.average} unit="average" icon={ChartNoAxesCombined}/>
      <Metric label="Services with headcounts" value={r.services} unit="count" icon={CalendarDays}/>
      <Metric label="New member registrations" value={r.membership.registered} unit="count" icon={Users} detail="In selected period · all services"/>
    </div>
    <Trend title="Attendance trends" style="area" description="Recorded figures for the selected reporting period" rows={r.trend} series={[{key:"adults",label:"Adults",color:palette.adult},{key:"children",label:"Children",color:palette.child}]} unit="count" missing={row=>!row.services}/>
    <div className="an-grid">
      <Composition result={r}/>
      <Panel title="Attendance by service type">
        {r.serviceTypes.length ? <div className="an-table-wrap"><table><thead><tr><th>Service</th><th>Services</th><th>Attendance</th><th>Average</th></tr></thead><tbody>
          {r.serviceTypes.map(row=><tr key={row.type}><td>{KINDS[row.type] || "Other services"}</td><td>{numeric(row.services)}</td><td>{numeric(row.total)}</td><td>{numeric(row.average,1)}</td></tr>)}</tbody></table></div>:<Empty>No attendance recorded.</Empty>}
      </Panel>
    </div>
    <Panel title="Member participation" description="Calculated only from finalized services with a member roster. Manual headcounts do not identify individuals.">
      <div className="an-inline-metrics">
        <div><span>Distinct members marked present</span><strong>{r.participation.sessions?numeric(r.participation.unique):"—"}</strong></div>
        <div><span>Roster attendance rate</span><strong>{pct(r.participation.rate)}</strong></div>
        <div><span>Services with a roster</span><strong>{numeric(r.participation.sessions)}</strong></div>
      </div>
      <p className="an-note">{r.participation.sessions?numeric(r.participation.presentMarks)+" present marks out of "+numeric(r.participation.rosterMarks)+" roster places across these services.":"No finalized roster-based services in this period."}</p>
    </Panel>
    <Panel title="Additional attendance counts" description="Based on the fields recorded at each service. Additional figures do not increase total attendance.">
      {r.extras.length ? <div className="an-extra-grid">{r.extras.map(row=><div className="an-subcard" key={row.id}>
        <span>{row.name}</span><strong>{row.captured?numeric(row.count):"—"}</strong>
        {row.share!=null&&<><div className="an-track"><div style={{width:row.share+"%",background:palette.income}}/></div><small>{pct(row.share)} of attendance in services with this count ({numeric(row.denominator)})</small></>}
        <small>{row.captured} of {row.configured} applicable services recorded this count{row.captured<r.services?" · Coverage varies":""}.</small>
        {row.captured>0&&row.share==null&&!row.withinAttendance&&<small>Count exceeds attendance in at least one service; percentage not shown.</small>}
      </div>)}</div>:<Empty>No additional attendance counts were captured for the selected services.</Empty>}
    </Panel>
    <div className="an-grid">
      <Panel title="Member directory" description="Current membership, independent of the selected dates or service type.">
        <div className="an-inline-metrics"><div><span>Active members</span><strong>{numeric(r.membership.active)}</strong></div><div><span>Inactive members</span><strong>{numeric(r.membership.inactive)}</strong></div></div>
        <div className="an-composition">{[["Male",r.membership.male,palette.male],["Female",r.membership.female,palette.female],["Not recorded",r.membership.unknown,palette.unknown]].map(([label,value,color])=><div key={label}><span><i style={{background:color}}/>{label}</span><strong>{numeric(value)}</strong><small>{pct(r.membership.active?value/r.membership.active*100:null)} of active members</small></div>)}</div>
      </Panel>
      <Trend title="Member registrations" style="bar" description="Registration dates of members still in the directory. Not historical active membership." rows={r.trend} series={[{key:"registered",label:"Registrations",color:palette.income}]} unit="count"/>
    </div>
    <p className="an-note">{r.excluded.length} provisional, incomplete or ambiguous service records excluded from attendance totals. {r.legacy} older services use their saved headcounts without a session. {r.membership.withoutDate} members lack a registration date.</p>
  </>;
}

function GivingView({ result: r }) {
  const [page,setPage]=useState(1);
  const pages=Math.max(1,Math.ceil(r.paired.length/10));
  const visiblePage=Math.min(page,pages);
  return <>
    <div className="an-metrics">
      <Metric label="Matched service attendance" value={r.services?r.total:null} previous={r.previous.services?r.previous.total:null} unit="count" icon={Users} detail="Recorded visits for matched services"/>
      <Metric label="Collections from matched services" value={r.services?r.collections:null} previous={r.previous.services?r.previous.collections:null} icon={Banknote}/>
      <Metric label="Collections per attendee" value={r.perAttendee} previous={r.previous.perAttendee} icon={Wallet} detail="Aggregate, not individual giving"/>
      <Metric label="Matched services" value={r.services} unit="count" icon={CalendarDays}/>
    </div>
    <div className="an-grid">
      <Trend title="Attendance trend" style="area" description="Services with both headcounts and collection records" rows={r.trend} series={[{key:"total",label:"Attendance",color:palette.male}]} unit="count" missing={row=>!row.services}/>
      <Trend title="Collections trend" style="area" description="Same matched services and reporting periods" rows={r.trend} series={[{key:"collections",label:"Collections",color:palette.giving}]} missing={row=>!row.services}/>
    </div>
    <Panel title="Attendance and collections by service" description="Each point represents one matched service. Hover or tap a point to see its figures.">
      {r.paired.length ? <GivingScatter rows={r.paired}/> : <Empty>No matched services to compare.</Empty>}
    </Panel>
    <Panel title="Service-by-service comparison" description={"Average collection per matched service: " + currency(r.averageCollections)}>
      {r.paired.length?<><div className="an-table-wrap"><table><thead><tr><th>Date / service</th><th>Attendance</th><th>Collections</th><th>Per attendee</th></tr></thead><tbody>
        {r.paired.slice((visiblePage-1)*10,visiblePage*10).map(row=><tr key={row.id}><td>{row.date}<small>{KINDS[row.type] || "Other service"} · {row.number}{row.legacy?" · Recorded headcount":""}</small></td><td>{numeric(row.total)}</td><td>{currency(row.collections)}</td><td>{currency(row.perAttendee)}</td></tr>)}
      </tbody></table></div>{pages>1&&<div className="an-pagination"><button disabled={visiblePage===1} onClick={()=>setPage(visiblePage-1)}>Previous</button><span>Page {visiblePage} of {pages}</span><button disabled={visiblePage===pages} onClick={()=>setPage(visiblePage+1)}>Next</button></div>}</>:<Empty>No services with both a recorded collection and finalized or historical headcount.</Empty>}
    </Panel>
    <Panel title="Comparison coverage">
      <div className="an-inline-metrics">
        <div><span>All recorded service collections</span><strong>{currency(r.totalCollections)}</strong></div>
        <div><span>Collections without matched headcount</span><strong>{currency(r.unpairedCollections)}</strong><small>{r.unpairedServices} services</small></div>
        <div><span>Attendance-only services</span><strong>{numeric(r.attendanceOnly)}</strong></div>
      </div>
      <p className="an-note">Only matched service collections are compared to attendance. Standalone donations, pledges, expenses and unrelated income are not included. Services with zero recorded attendance are excluded from per-attendee ratios. Parallel trends do not prove that attendance causes changes in giving.</p>
    </Panel>
  </>;
}

// Export only aggregated analytics and the paired service totals (no personal
// names or member IDs). Guard user-configured labels against CSV formulas.
function downloadAnalytics(workspace, tab, period, kind, r) {
  const rows=[["Parish",workspace.organization?.name || "Parish"],["Analytics",TABS.find(t=>t[0]===tab)[1]],["From",period.range.start],["To",period.range.end],["Service type",tab==="finance"?"All":KINDS[kind]],[]];
  const push=(heading,headers,values)=>rows.push([heading],headers,...values,[]);
  if (tab==="finance") {
    push("Summary",["Metric","Selected (GHS)","Previous (GHS)"],[["Income",r.income,r.previous.income],["Expenditure",r.expense,r.previous.expense],["Surplus / deficit",r.surplus,r.previous.surplus],["Net cash movement",r.cashMovement,null]]);
    push("Trend",["From","To","Income","Expenditure","Surplus"],r.trend.map(p=>[p.start,p.end,p.income,p.expense,p.surplus]));
    for (const [label,list] of [["Income sources",r.incomeSources],["Expense sources",r.expenseSources]]) push(label,["Account","GHS","Share (%)"],list.map(a=>[a.label,a.amount,a.share]));
    if(r.budget) push("Budget (planned months started)",["Type","Budget","Actual","Favourable variance","Months budgeted","Months"],["income","expense"].map(k=>[k,r.budget[k].budget,r.budget[k].actual,r.budget[k].variance,r.budget[k].monthsBudgeted,r.budget[k].months]));
    push("Assessments",["Assessment","Opening","Charged","Paid","Outstanding","Overpaid"],r.assessment.rows.map(a=>[a.label,a.opening,a.charged,a.paid,a.outstanding,a.overpaid]));
    push("Outstanding funds",["Type","Balance at period end","Settlements this period"],[["To receive",r.pledges?.balance,r.pledges?.settled],["To pay (includes assessments)",r.obligations?.balance,r.obligations?.settled]]);
  } else if(tab==="congregation") {
    push("Attendance",["Metric","Count"],[["Services with headcounts",r.services],["Total attendance",r.services?r.total:null],["Adults",r.services?r.adults:null],["Male adults",r.services?r.male:null],["Female adults",r.services?r.female:null],["Adults without sex recorded",r.services?r.unknownAdults:null],["Children",r.services?r.children:null],["New member registrations",r.membership.registered],["Current active members",r.membership.active],["Current inactive members",r.membership.inactive],["Distinct members marked present",r.participation.sessions?r.participation.unique:null],["Roster attendance rate (%)",r.participation.rate],["Excluded provisional/incomplete records",r.excluded.length]]);
    push("Trend",["From","To","Adults","Children","Attendance","Registrations"],r.trend.map(p=>[p.start,p.end,p.services?p.adults:null,p.services?p.children:null,p.services?p.total:null,p.registered]));
    push("Additional counts",["Field","Count","Services recorded","Applicable services","Attendance in captured services","Share (%)"],r.extras.map(a=>[a.name,a.captured?a.count:null,a.captured,a.configured,a.denominator,a.share]));
  } else {
    push("Summary",["Matched services","Attendance","Matched collections","Collections per attendee","Unmatched collections","Unmatched services","Attendance-only services"],[[r.services,r.total,r.collections,r.perAttendee,r.unpairedCollections,r.unpairedServices,r.attendanceOnly]]);
    push("Service comparison",["Date","Service","Number","Attendance","Collections","Per attendee"],r.paired.map(p=>[p.date,p.type,p.number,p.total,p.collections,p.perAttendee]));
    push("Trend",["From","To","Attendance","Collections"],r.trend.map(p=>[p.start,p.end,p.services?p.total:null,p.services?p.collections:null]));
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
  const today=todayDate();
  const current=reportingMonthForDate(today,settings);
  const [tab,setTab]=useState("finance");
  const [kind,setKind]=useState("all");
  const [selection,setSelection]=useState({type:"monthly",year:current.year,month:current.monthIndex,quarter:Math.floor(current.monthIndex/3),weekDate:today});
  const update=(key,value)=>setSelection(old=>({...old,[key]:value}));
  const period=useMemo(()=>analyticsPeriod(selection,settings,today),[selection,settings,today]);
  const {data,error,retry}=useParishAnalytics(workspace,tab);
  const result=useMemo(()=>{
    if(!data||!period)return null;
    try {
      if(tab==="finance")return {value:financialAnalytics(data,period)};
      const dataset=attendanceDataset(data.attendanceRecords,data["service-records"]);
      return {value:tab==="congregation"?congregationAnalytics(dataset,data.members,period,kind):givingAnalytics(dataset,period,kind)};
    } catch (e) { console.error("Unable to calculate analytics:",e);return {error:e.message}; }
  },[data,period,kind,tab]);
  const ready=Boolean(result?.value && !error);
  const years=Array.from({length:Math.max(1,current.year-1999)},(_,i)=>current.year-i);
  return <div className="emble-analytics">
    <header className="an-header"><div><p className="eyebrow text-primary mb-2">Parish insights</p><h2 className="page-heading">Analytics</h2><p className="page-description mt-2">Understand financial performance, attendance and congregation participation.</p></div>
      <div className="an-actions"><button type="button" className="an-secondary" onClick={retry}><RefreshCw size={16}/>Refresh</button><button type="button" className="an-primary" disabled={!ready} onClick={()=>downloadAnalytics(workspace,tab,period,kind,result.value)}><Download size={16}/>Export CSV</button></div></header>
    <nav aria-label="Analytics sections" className="an-tabs">{TABS.map(([id,label])=><button key={id} type="button" aria-current={id===tab?"page":undefined} onClick={()=>setTab(id)}>{label}</button>)}</nav>
    <div className="an-card an-filter">
      <div className="an-filter-top"><CalendarDays size={18}/><strong>Reporting period</strong></div>
      <div className="an-filters">
        <label>Period<select value={selection.type} onChange={e=>update("type",e.target.value)}><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="annual">Annual</option></select></label>
        {selection.type==="weekly"?<label>Date in week<input type="date" max={today} value={selection.weekDate} onChange={e=>update("weekDate",e.target.value)}/></label>:<><label>Year<select value={selection.year} onChange={e=>update("year",Number(e.target.value))}>{years.map(year=><option key={year}>{year}</option>)}</select></label>
          {selection.type==="monthly"&&<label>Month<select value={selection.month} onChange={e=>update("month",Number(e.target.value))}>{MONTHS.map((name,i)=><option key={name} value={i}>{name}</option>)}</select></label>}
          {selection.type==="quarterly"&&<label>Quarter<select value={selection.quarter} onChange={e=>update("quarter",Number(e.target.value))}>{[0,1,2,3].map(i=><option key={i} value={i}>Q{i+1} ({MONTHS[i*3].slice(0,3)}–{MONTHS[i*3+2].slice(0,3)})</option>)}</select></label>}</>}
        {tab!=="finance"&&<label>Service type<select value={kind} onChange={e=>setKind(e.target.value)}>{Object.entries(KINDS).filter(([id])=>id!=="unknown").map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label>}
      </div>
      <p className="an-note"><strong>{period?.label || "Period has not started"}</strong>{period?.partial?" · To date":""}{period?" · Previous: "+period.previousLabel:""}</p>
    </div>
    {error||result?.error?<div className="an-card an-status" role="alert"><strong>Analytics unavailable</strong><p>{error||result.error}</p><button className="an-secondary" onClick={retry}>Try again</button></div>:
      !period?<div className="an-card an-status">Choose a reporting period that has started.</div>:
      !ready?<div className="an-card an-status" role="status">Loading confirmed parish records…</div>:
      tab==="finance"?<FinancialView result={result.value} period={period}/>:tab==="congregation"?<CongregationView result={result.value} period={period}/>:<GivingView key={period.label+kind} result={result.value}/>}
  </div>;
}

export default function AnalyticsTab() {
  const workspace=useOrganization();
  if(!canReadAnalytics(workspace))return null;
  return <ReportingPeriodsGate>{settings=><AnalyticsContent settings={settings}/>}</ReportingPeriodsGate>;
}
