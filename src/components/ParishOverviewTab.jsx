/**
 * The first page parish administrators see. Use the configured reporting
 * month and the same read-only calculations as Analytics and financial reports.
 * Current wallet balances are intentionally separate from monthly surplus.
 */
import { useMemo } from "react";
import { ArrowRight, Banknote, BookOpen, CalendarCheck, ChartNoAxesCombined,
  RefreshCw, Users, Wallet } from "lucide-react";
import { useOrganization } from "../firebase/organizationContext";
import ReportingPeriodsGate from "./ReportingPeriodsGate";
import { canReadAnalytics, useParishAnalytics } from "../Lib/useParishAnalytics";
import { analyticsPeriod, parishOverview, MONTHS } from "../Lib/parishAnalytics";
import { reportingMonthForDate, todayDate } from "../Lib/reportingPeriods";
import { TrendChart, serviceLabel } from "./AnalyticsCharts";
import { chartColors } from "../Lib/embleChartTheme";
import "./analytics.css";

const number = (value, digits = 0) => value == null ? "—" :
  value.toLocaleString("en-GH", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const currency = value => value == null ? "—" :
  (value < 0 ? "−" : "") + "GH₵ " + number(Math.abs(value), 2);

function SummaryMetric({ label, value, note, icon: Icon, tone }) {
  return <div className="an-card an-metric">
    <div className="an-metric-label">{label}<span className="an-icon"><Icon size={18} strokeWidth={1.7}/></span></div>
    <strong className={tone}>{value}</strong>
    {note && <small>{note}</small>}
  </div>;
}

function NavigateButton({ onNavigate, destination, children }) {
  return <button type="button" className="an-overview-link"
    onClick={() => onNavigate(destination)}>{children}<ArrowRight size={15}/></button>;
}

function OverviewContent({ settings, onNavigate }) {
  const workspace = useOrganization();
  const today = todayDate();
  const month = reportingMonthForDate(today, settings);
  const period = useMemo(() => analyticsPeriod({
    type: "monthly", year: month.year, month: month.monthIndex,
  }, settings, today), [month.year, month.monthIndex, settings, today]);
  const { data, error, retry } = useParishAnalytics(workspace, "overview");
  // Neither a failed read nor an incomplete subscription may appear as zero.
  const result = useMemo(() => {
    if (!data || !period) return null;
    try { return { value: parishOverview(data, period) }; }
    catch (err) {
      console.error("Unable to calculate parish overview:", err);
      return { error: err.message };
    }
  }, [data, period]);

  return <div className="emble-analytics an-overview">
    <header className="an-header">
      <div><h2 className="page-heading">Parish overview</h2>
        <p className="page-description mt-2">{workspace.organization?.name || "Parish"} · {MONTHS[month.monthIndex]} {month.year}</p>
        {period && <p className="an-note">{period.label}{period.partial ? " · To date" : ""}</p>}</div>
      <div className="an-actions">
        <button type="button" className="an-secondary" onClick={retry}><RefreshCw size={16}/>Refresh</button>
        <button type="button" className="an-primary" onClick={() => onNavigate("analytics")}><ChartNoAxesCombined size={17}/>View analytics<ArrowRight size={15}/></button>
      </div>
    </header>
    {error || result?.error ? <div className="an-card an-status" role="alert">
      <strong>Overview unavailable</strong><p>{error || result.error}</p>
      <button type="button" className="an-secondary" onClick={retry}>Try again</button>
    </div> : !result?.value ? <div className="an-card an-status" role="status">Loading confirmed parish records…</div>
      : <OverviewSummary result={result.value} onNavigate={onNavigate}/>}
  </div>;
}

function OverviewSummary({ result: { finance: f, attendance: a, recentServices }, onNavigate }) {
  return <>
    <div className="an-overview-kpis">
      <section className="an-overview-wallet">
        <div><span>Current wallet balance</span><Wallet size={20}/></div>
        <strong>{currency(f.walletBalance)}</strong>
        <small>{f.walletRows.length} wallet{f.walletRows.length === 1 ? "" : "s"} · Current balance, not monthly surplus</small>
        <NavigateButton onNavigate={onNavigate} destination="balances">View wallets</NavigateButton>
      </section>
      <SummaryMetric label="Income this period" value={currency(f.income)} icon={Banknote} tone="an-positive"/>
      <SummaryMetric label="Expenses this period" value={currency(f.expense)} icon={BookOpen} note="Includes assessment charges due" tone="an-negative"/>
      <SummaryMetric label={f.surplus < 0 ? "Deficit this period" : "Surplus this period"}
        value={currency(f.surplus)} icon={Wallet} tone={f.surplus < 0 ? "an-negative" : "an-accent"}/>
    </div>
    <div className="an-grid an-overview-grid">
      <section className="an-card an-panel">
        <div className="an-overview-panel-heading"><h3>Income and expenses</h3>
          <NavigateButton onNavigate={onNavigate} destination="monthly-reports">Financial reports</NavigateButton></div>
        <TrendChart rows={f.trend} series={[
          {key:"income",label:"Income",color:chartColors.income},
          {key:"expense",label:"Expenses",color:chartColors.expense},
        ]} unit="money" title="Income and expenses this reporting month"/>
        <div className="an-legend"><span><i style={{background:chartColors.income}}/>Income</span>
          <span><i style={{background:chartColors.expense}}/>Expenses</span></div>
      </section>
      <section className="an-card an-panel">
        <div className="an-overview-panel-heading"><h3>Outstanding funds</h3>
          <NavigateButton onNavigate={onNavigate} destination="outstanding-obligations">View outstanding funds</NavigateButton></div>
        <div className="an-overview-fund">
          <div><span>Money still to pay</span><small>{f.obligations ? number(f.obligations.count) + " open obligations, including assessments" : "Outstanding balance unavailable"}</small></div>
          <strong className="an-negative">{currency(f.obligations?.balance)}</strong>
        </div>
        <div className="an-overview-fund">
          <div><span>Money still to receive</span><small>{f.pledges ? number(f.pledges.count) + " open pledges" : "Outstanding balance unavailable"}</small></div>
          <strong className="an-accent">{currency(f.pledges?.balance)}</strong>
        </div>
        <p className="an-note">Outstanding pledges are not money already received.</p>
      </section>
    </div>
    <div className="an-grid an-overview-grid">
      <section className="an-card an-panel">
        <div className="an-overview-panel-heading"><h3>Congregation</h3>
          <NavigateButton onNavigate={onNavigate} destination="members">View members</NavigateButton></div>
        <div className="an-overview-congregation">
          <div><Users size={18}/><span>Active members</span><strong>{number(a.membership.active)}</strong></div>
          <div><CalendarCheck size={18}/><span>Average attendance</span><strong>{number(a.average, 1)}</strong><small>People per confirmed service this period</small></div>
          <div><Users size={18}/><span>Total attendance</span><strong>{a.services ? number(a.total) : "—"}</strong><small>Attendance visits this period, not unique people</small></div>
          <div><CalendarCheck size={18}/><span>Confirmed services this period</span><strong>{number(a.services)}</strong></div>
        </div>
        {a.excluded.length > 0 && <p className="an-note">{number(a.excluded.length)} service records without confirmed attendance are not counted.</p>}
      </section>
      <section className="an-card an-panel">
        <div className="an-overview-panel-heading"><h3>Latest confirmed services</h3>
          <NavigateButton onNavigate={onNavigate} destination="records">Service records</NavigateButton></div>
        {recentServices.length ? <div className="an-table-wrap"><table>
          <thead><tr><th>Date / service</th><th>Attendance</th><th>Collections</th></tr></thead>
          <tbody>{recentServices.map(row => <tr key={row.id}>
            <td>{serviceLabel(row)}</td><td><strong>{number(row.total)}</strong></td>
            <td>{currency(row.collections)}</td>
          </tr>)}</tbody>
        </table></div> : <p className="an-empty">No confirmed services recorded yet.</p>}
        <p className="an-note">Up to five most recent services. A dash means collections were not recorded.</p>
      </section>
    </div>
  </>;
}

export default function ParishOverviewTab({ onNavigate }) {
  const workspace = useOrganization();
  if (!canReadAnalytics(workspace)) return null;
  return <ReportingPeriodsGate>{settings => <OverviewContent settings={settings} onNavigate={onNavigate}/>}</ReportingPeriodsGate>;
}
