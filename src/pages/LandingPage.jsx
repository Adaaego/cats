import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import embleLogo from "../assets/emble-logo.png";
import "./landing.css";
import { ArrowRight, BookOpen, CalendarCheck, ChevronDown, ChevronLeft, Church, ClipboardList, Download, FilePen, FileText, LogOut, BarChart3, Moon, PiggyBank, Plus, Settings, Sun, TrendingUp, Users, Wallet } from "lucide-react";


// Public marketing preview of four existing Emble screens.
// Intentionally isolated from Firebase: no customer names, actual finances,
// permissions, navigation or transaction actions are exposed on the public site.
const wallets = [
  { name: "Bank account", balance: 36300, change: 1750, updated: "20/12/2026" },
  { name: "Undeposited Funds", balance: 6500, change: 600, updated: "18/12/2026" },
];
const obligations = 3200;
const total = wallets.reduce((sum, wallet) => sum + wallet.balance, 0);
const uncommitted = total - obligations;
const committed = (obligations / total) * 100;
const money = (value) => `GHS ${value.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const nav = [
  ["Administration", [["New Entries", FilePen], ["Service Records", FileText]]],
  ["Finance", [["Wallets & Balances", Wallet], ["Financial Ledger", BookOpen], ["Budget Management", PiggyBank], ["Financial Reports", BarChart3], ["Outstanding Obligations", ClipboardList]]],
  ["Congregation", [["Members", Users], ["Attendance", CalendarCheck]]],
  ["Settings", [["Configuration", Settings]]],
];

// Recent transactions are a representative subset of the full monthly ledger.
const transactions = [
  { date: "20/12/2026", description: "Sunday offering", type: "Income", amount: 1750, wallet: "Bank account", category: "Sunday service" },
  { date: "20/12/2026", description: "Welfare offering", type: "Income", amount: 450, wallet: "Bank account", category: "Welfare income" },
  { date: "18/12/2026", description: "Friday collection", type: "Income", amount: 600, wallet: "Undeposited Funds", category: "Midweek service" },
  { date: "18/12/2026", description: "Church utilities", type: "Expense", amount: 280, wallet: "Bank account", category: "Utilities" },
  { date: "16/12/2026", description: "Midweek offering", type: "Income", amount: 320, wallet: "Undeposited Funds", category: "Midweek service" },
];

// All four views share this demo dataset. Collections, attendance, monthly
// income and ending wallet balances therefore reconcile across the preview.
const parish = "Grace Anglican Church";
const collections = [
  { key: "offering", name: "Offering", account: "Sunday Service", amount: 1750, color: "#236C68", wallet: "Bank account" },
  { key: "children", name: "Children's Offering", account: "Children Service", amount: 350, color: "#82B5AA", wallet: "Bank account" },
  { key: "contributions", name: "Contributions", account: "Fundraising Income", amount: 850, color: "#527C9E", wallet: "Bank account" },
  { key: "tithe", name: "Tithe (Carded)", account: "Tithes", amount: 1400, color: "#D2AE68", wallet: "Bank account" },
  { key: "welfare", name: "Welfare Offering", account: "Welfare Income", amount: 450, color: "#B4A2C8", wallet: "Bank account" },
];
const sundayTotal = collections.reduce((sum, item) => sum + item.amount, 0);
const services = [
  { id: "sun", date: "Sun, Dec 20, 2026", short: "20 Dec 2026", type: "Sunday", adults: 105, children: 48, offering: 1750, childrenOffering: 350, contributions: 850, tithe: 1400, total: sundayTotal },
  { id: "fri", date: "Fri, Dec 18, 2026", short: "18 Dec 2026", type: "Midweek", adults: 31, children: 8, offering: 600, total: 600 },
  { id: "wed", date: "Wed, Dec 16, 2026", short: "16 Dec 2026", type: "Midweek", adults: 25, children: 7, offering: 320, total: 320 },
];
const income = services.reduce((sum, service) => sum + service.total, 0);
const attendance = services.reduce((sum, service) => sum + service.adults + service.children, 0);
const expense = 280;
const surplus = income - expense;
const openingBalance = total - surplus;
const amount = n => n == null ? "—" : n.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cedis = n => "GH₵ " + amount(n);
const pct = n => (100 * n / sundayTotal).toFixed(1) + "%";

function ScreenHeading({ title, description, actions }) {
  return <header className="ep-page-heading"><div><small className="ep-eyebrow">Parish administration</small><h2>{title}</h2><p>{description}</p></div>{actions}</header>;
}

function DemoAction({ children, primary = false }) {
  // Public visitors see the actual feature layout but cannot execute exports.
  return <span className={primary ? "ep-action" : "ep-outline-action"}>{children}</span>;
}

function Metric({ label, value, Icon, theme = "teal" }) {
  return <div className="ep-card ep-metric"><div className={"ep-metric-icon ep-theme-" + theme}><Icon /></div><small>{label}</small><strong>{value}</strong></div>;
}

function ServiceRecordsScreen({ openDetail }) {
  return <div className="ep-main ep-records">
    <ScreenHeading title="Service Records" description="Complete history of all Sunday and mid-week services" actions={<div className="ep-actions"><DemoAction><FileText /> Export PDF</DemoAction><DemoAction primary><Download /> Export to CSV</DemoAction></div>} />
    <section className="ep-card ep-report-filter">
      <div className="ep-filter-caption"><CalendarCheck /> Reporting period</div>
      <div className="ep-filter-line"><span>Service type</span><span className="ep-select">All services <ChevronDown /></span></div>
      <div className="ep-periods"><span className="ep-action">All Time</span><span className="ep-outline-action">Today</span><span className="ep-filter-segment"><span>Month</span><b>2026 <ChevronDown /></b><b>December <ChevronDown /></b></span><span className="ep-filter-segment"><span>Quarter</span><b>2026 <ChevronDown /></b><b>Q4 (Oct – Dec) <ChevronDown /></b></span><span className="ep-filter-segment"><span>Custom Date</span><b>dd/mm/yyyy <CalendarCheck /></b></span></div>
    </section>
    <div className="ep-four-metrics">
      <Metric label="Total received" value={cedis(income)} Icon={Wallet} />
      <Metric label="Total attendance" value={attendance} Icon={Users} theme="gold" />
      <Metric label="Services recorded" value={services.length} Icon={BookOpen} theme="purple" />
      <Metric label="Average per service" value={cedis(income / services.length)} Icon={TrendingUp} theme="green" />
    </div>
    <section className="ep-card ep-table-wrap ep-record-table">
      <div className="ep-table-title"><h3>Service history</h3><small>{services.length} records</small></div>
      <table><thead><tr>{["Date","Service Type","Adults","Children","Offering","Children’s Offering","Contributions","Tithe (Carded)","Total Attendance","Total Sum"].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{services.map(service => <tr key={service.id}>
          <td>{service.id === "sun" ? <button type="button" className="ep-record-link" onClick={openDetail} title="Preview Sunday service details">{service.date}</button> : service.date}</td>
          <td><span className={"ep-service-pill " + (service.type === "Sunday" ? "ep-sunday" : "ep-midweek")}>{service.type === "Sunday" ? <Sun /> : <Moon />} {service.type}</span></td>
          <td>{service.adults}</td><td>{service.children}</td><td>{amount(service.offering)}</td><td>{amount(service.childrenOffering)}</td><td>{amount(service.contributions)}</td><td>{amount(service.tithe)}</td>
          <td>{service.adults + service.children}<small>Final</small></td><td className="ep-primary ep-amount">{amount(service.total)}</td>
        </tr>)}</tbody>
      </table>
    </section>
  </div>;
}

function ServiceDetailScreen() {
  return <div className="ep-main ep-detail">
    <article className="ep-card ep-detail-paper">
      <header className="ep-document-header"><span className="ep-doc-logo"><Church /></span><div><strong>{parish}</strong><small>Service record</small></div></header>
      <div className="ep-heading"><h2>Sunday · Service 1</h2><p>20 December 2026</p></div>
      <div className="ep-summary-grid">
        <div className="ep-detail-summary"><small>Total collections</small><strong className="ep-primary">{cedis(sundayTotal)}</strong></div>
        <div className="ep-detail-summary"><small>Total attendance</small><strong>{services[0].adults + services[0].children}</strong></div>
      </div>
      <section><h3>Service information</h3><div className="ep-info-grid">{[["Service date","20 December 2026"],["Service number","1"],["Recorded by","Demo administrator"],["Destination wallet","Bank account"],["Recorded on","20/12/2026, 14:30"],["Attendance status","Final"]].map(([name,value])=><div key={name}><small>{name}</small><p>{value}</p></div>)}</div></section>
      <section><h3>Attendance breakdown</h3><div className="ep-three-metrics">{[["Adults",services[0].adults],["Children",services[0].children],["Total",services[0].adults+services[0].children]].map(([name,value])=><div className="ep-card ep-attendance-card" key={name}><small>{name}</small><strong>{value}</strong></div>)}</div></section>
      <section><h3>Financial collections</h3><small>Contribution to total collections</small>
        <div className="ep-collection-bar">{collections.map(c=><span key={c.key} style={{width:100*c.amount/sundayTotal+"%",background:c.color}} />)}</div>
        <div className="ep-legend">{collections.map(c=><span key={c.key}><i style={{background:c.color}} />{c.name} <b>{pct(c.amount)}</b></span>)}</div>
        <div className="ep-card ep-table-wrap ep-detail-table"><table><thead><tr><th>Collection</th><th>Income account</th><th>GHS</th><th>Contribution (%)</th></tr></thead><tbody>
          {collections.map(c=><tr key={c.key}><td><i className="ep-dot" style={{background:c.color}} />{c.name}</td><td>{c.account}</td><td>{amount(c.amount)}</td><td>{pct(c.amount)}</td></tr>)}
        </tbody><tfoot><tr><th colSpan={2}>Total collections</th><th>{amount(sundayTotal)}</th><th>100%</th></tr></tfoot></table></div>
      </section>
    </article>
  </div>;
}

const reportWeeks = [
  { number: 3, label: "Week 3 · 13 Dec 2026 – 19 Dec 2026", rows: [
    ["16 Dec 2026", "Wednesday Bible Studies", 320, 0],
    ["18 Dec 2026", "Friday collection", 600, 0],
    ["18 Dec 2026", "Church utilities", 0, expense],
  ]},
  { number: 4, label: "Week 4 · 20 Dec 2026 – 26 Dec 2026", rows: collections.map(c => ["20 Dec 2026", c.name, c.amount, 0]) },
];

function ReportAmount({ value, kind }) {
  return <td className={kind === "expense" ? "ep-expense" : "ep-success"}>{value ? amount(value) : "—"}</td>;
}
function ReportWeek({ group }) {
  const sumIncome = group.rows.reduce((sum,r)=>sum+r[2],0);
  const sumExpense = group.rows.reduce((sum,r)=>sum+r[3],0);
  return <tbody>
    <tr className="ep-week-heading"><th colSpan={5}>{group.label}</th></tr>
    {group.rows.map((r,i)=><tr key={i}><td>{r[0]}</td><td>{r[1]}</td><ReportAmount value={r[2]} /><ReportAmount value={r[3]} kind="expense" /><td>—</td></tr>)}
    <tr className="ep-week-subtotal"><th colSpan={2}>Week {group.number} subtotal</th><td className="ep-success">{amount(sumIncome)}</td><td className="ep-expense">{amount(sumExpense)}</td><td className="ep-success">{amount(sumIncome-sumExpense)}</td></tr>
  </tbody>;
}
function FinancialReportsScreen() {
  return <div className="ep-main ep-reports">
    <ScreenHeading title="Financial Reports" description="Detailed monthly accounts" actions={<div className="ep-actions"><span className="ep-select">December 2026 <ChevronDown /></span><DemoAction primary><Download /> Export PDF</DemoAction></div>} />
    <article className="ep-card ep-finance-paper">
      <header className="ep-accounts-header"><span className="ep-accounts-logo"><Church /></span><h3>{parish}</h3><h4>Detailed Monthly Accounts</h4><small>For the period 1 Dec 2026 – 21 Dec 2026 · Amounts in GHS</small></header>
      <table className="ep-accounts-table"><thead><tr>{["Date","Item / activity","Income","Expense","Balance"].map(label=><th key={label}>{label}</th>)}</tr></thead>
        {reportWeeks.map(group=><ReportWeek key={group.label} group={group} />)}
        <tfoot><tr><th colSpan={2}>Grand total</th><th className="ep-success">{amount(income)}</th><th className="ep-expense">{amount(expense)}</th><th className="ep-success">{amount(surplus)}</th></tr></tfoot>
      </table>
      <div className="ep-surplus"><div><strong>Monthly surplus</strong><small>Based on recorded transactions</small></div><b>{cedis(surplus)}</b></div>
      <section className="ep-final-accounts"><h3>Final accounts as at 21 Dec 2026</h3>{[["Balance brought forward",openingBalance],["Total income",income],["Total expenditure",expense],["Closing wallet balance",total]].map(([label,value])=><div className="ep-between" key={label}><span>{label}</span><strong>{amount(value)}</strong></div>)}</section>
    </article>
  </div>;
}

function WalletsScreen() {
  return (
<div className="ep-main ep-wallets">
          <header className="ep-heading">
            <h2>Wallets &amp; Balances</h2>
            <p>Manage church financial wallets and track transactions</p>
          </header>
          <section className="ep-balance">
            <div><div className="ep-balance-label">Total balance across all wallets</div><strong>{money(total)}</strong><span>2 parish wallets</span></div>
            <div className="ep-balance-icon"><Wallet /></div>
          </section>
          <div className="ep-summary-grid">
            <section className="ep-card ep-summary">
              <div className="ep-between"><p>Outstanding obligations</p><ClipboardList className="ep-warning" /></div>
              <strong className="ep-warning">{money(obligations)}</strong><small>Financial commitments yet to be settled.</small>
            </section>
            <section className="ep-card ep-summary">
              <div className="ep-between"><p>Uncommitted funds</p><Wallet className="ep-primary" /></div>
              <strong className="ep-success">{money(uncommitted)}</strong><small>Total wallet balance less recorded outstanding obligations.</small>
            </section>
          </div>
          <section className="ep-card ep-commitments">
            <div className="ep-between"><p>Wallet balance committed to obligations</p><b>{committed.toFixed(1)}%</b></div>
            <small>{(100 - committed).toFixed(1)}% uncommitted · informational only; funds are not reserved.</small>
            <div className="ep-progress"><div style={{ width: `${committed}%` }} /></div>
          </section>
          <section>
            <div className="ep-section-heading">
              <div><h3>Wallets</h3><p>View the current balance of each church account.</p></div>
              <span className="ep-action"><Plus /> Create Wallet</span>
            </div>
            <div className="ep-wallet-grid">
              {wallets.map(wallet => (
                <div className="ep-card ep-wallet" key={wallet.name}>
                  <div className="ep-between"><div><small className="ep-wallet-label">Wallet</small><h4>{wallet.name}</h4></div><div className="ep-wallet-icon"><Wallet /></div></div>
                  <strong>{money(wallet.balance)}</strong>
                  <div className="ep-wallet-details"><div className="ep-between"><p>Change</p><span className="ep-success">+{money(wallet.change)}</span></div><div className="ep-between"><p>Last Updated</p><span>{wallet.updated}</span></div></div>
                </div>
              ))}
            </div>
          </section>
          <section>
            <div className="ep-section-heading">
              <div><h3>Recent Transactions</h3><p>Review recent income and expense activity across church wallets.</p></div>
              <span className="ep-select">All Wallets <ChevronDown /></span>
            </div>
            <div className="ep-card ep-table-wrap">
              <table>
                <thead><tr>{["Date", "Description", "Type", "Amount", "Wallet", "Category"].map(label => <th key={label}>{label}</th>)}</tr></thead>
                <tbody>{transactions.map(row => <tr key={row.description}>
                  <td>{row.date}</td><td>{row.description}</td>
                  <td><span className={`ep-type ${row.type === "Expense" ? "ep-expense-pill" : ""}`}>{row.type}</span></td>
                  <td className={row.type === "Expense" ? "ep-expense ep-amount" : "ep-success ep-amount"}>{row.type === "Expense" ? "−" : "+"}{money(row.amount)}</td>
                  <td>{row.wallet}</td><td>{row.category}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </section>
        </div>
  );
}

// Keep sidebar fixed; only the selected panel changes. This public demo has no
// Firebase connection and no actual permissions, account or transaction actions.
const slides = [
  { id: "records", label: "Service Records", sidebar: "Service Records" },
  { id: "detail", label: "Service Details", sidebar: "Service Records" },
  { id: "wallets", label: "Wallets & Balances", sidebar: "Wallets & Balances" },
  { id: "reports", label: "Financial Reports", sidebar: "Financial Reports" },
];

function EmbleDashboardSlideshow() {
  const frame = useRef(null);
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);
  const [inView, setInView] = useState(false);

  // No polling or animation while off-screen or in a background tab.
  // Reduced-motion users can still choose a view from the preview sidebar.
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    const syncVisibility = () => setPageVisible(!document.hidden);
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.15 });
    if (frame.current) observer.observe(frame.current);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, []);

  // Give each screen time to be read. Pause rotation during pointer or
  // keyboard interaction instead of adding controls below the dashboard.
  useEffect(() => {
    if (hovered || focused || reducedMotion || !pageVisible || !inView) return;
    const timer = window.setTimeout(() => setIndex(value => (value + 1) % slides.length), 5200);
    return () => window.clearTimeout(timer);
  }, [index, hovered, focused, reducedMotion, pageVisible, inView]);

  const active = slides[index];
  const sidebarIndices = { "Service Records": 0, "Wallets & Balances": 2, "Financial Reports": 3 };
  const select = next => setIndex(next);

  return (
    <figure
      ref={frame}
      className="emble-preview-frame"
      aria-label="Interactive Emble demo with fictional parish data"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <div className="emble-preview">
        <aside className="ep-sidebar" aria-label="Demo workspace navigation">
          <div className="ep-parish">
            <div className="ep-avatar"><Church /></div>
            <div className="ep-parish-name"><strong>{parish}</strong><small>Parish workspace</small></div>
            <span className="ep-collapse" aria-hidden="true"><ChevronLeft /></span>
          </div>
          <nav aria-label="Choose a demo screen">
            {nav.map(([label, items]) => (
              <div className="ep-nav-group" key={label}>
                <div className="ep-nav-label">{label}</div>
                {items.map(([name, Icon]) => {
                  const interactive = Object.hasOwn(sidebarIndices, name);
                  const selected = name === active.sidebar;
                  const classes = "ep-nav-item" + (selected ? " ep-active" : "");
                  const content = <><Icon aria-hidden="true" /><span className="ep-nav-text">{name}</span>{name === "New Entries" && <span className="ep-count">3</span>}</>;
                  return interactive
                    ? <button type="button" className={classes} key={name} aria-label={name} onClick={() => select(sidebarIndices[name])} aria-current={selected ? "true" : undefined}>{content}</button>
                    : <div className={classes} key={name}>{content}</div>;
                })}
              </div>
            ))}
          </nav>
          <div className="ep-sign-out"><LogOut aria-hidden="true" /> <span>Sign Out</span></div>
        </aside>
        <div className="ep-stage" aria-live="off" aria-label={active.label}>
          {/* Keep all panels mounted to avoid a white flash or layout jump.
              Inactive slides are inert, so only the visible panel can receive focus. */}
          <div className="ep-panel-stack">
            {slides.map((slide, i) => (
              <div
                key={slide.id}
                className={"ep-panel" + (index === i ? " ep-panel-active" : "")}
                aria-hidden={index !== i}
                inert={index !== i ? true : undefined}
              >
                {slide.id === "records" && <ServiceRecordsScreen openDetail={() => select(1)} />}
                {slide.id === "detail" && <ServiceDetailScreen />}
                {slide.id === "wallets" && <WalletsScreen />}
                {slide.id === "reports" && <FinancialReportsScreen />}
              </div>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}

const demoUrl = "https://wa.me/233535702336?text=" + encodeURIComponent(
  "Hello, I would like to request a demo of Emble for my church."
);

export default function LandingPage() {
  return (
    <div className="emble-landing">
      <a className="el-skip" href="#main">Skip to content</a>
      <header className="el-header">
        <div className="el-header-inner">
          <Link to="/" aria-label="Emble home" className="el-logo">
            <img src={embleLogo} alt="Emble" width={1041} height={458} />
          </Link>
          <nav aria-label="Primary" className="el-nav">
            <Link to="/login" className="el-signin">Sign in</Link>
            <a href={demoUrl} target="_blank" rel="noopener noreferrer" className="el-demo el-demo-header">Request a demo</a>
          </nav>
        </div>
      </header>
      <main id="main" className="el-main">
        <section aria-labelledby="hero-heading" className="el-hero">
          <div className="el-hero-inner">
            <div className="el-hero-copy">
              <h1 id="hero-heading" className="el-title el-reveal el-reveal-title">
                Church management,<br /> <span>simplified.</span>
              </h1>
              <p className="el-lede el-reveal el-reveal-copy">
                {"Manage your church's finances, membership, attendance and reporting in one place, with greater transparency and accountability."}
              </p>
              <div className="el-cta-row el-reveal el-reveal-cta">
                <a href={demoUrl} target="_blank" rel="noopener noreferrer" className="el-demo el-demo-primary">
                  Request a demo
                  <ArrowRight aria-hidden="true" />
                </a>
              </div>
            </div>
            <div className="el-preview el-reveal-preview">
              <EmbleDashboardSlideshow />
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
