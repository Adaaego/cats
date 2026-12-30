/**
 * Service-level analysis shared by Congregation and Attendance & Giving.
 * A service is selected by its existing session identity; switching between
 * services never modifies attendance, wallets or the original service record.
 */
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { attendanceGroups, serviceLabel, serviceTitle, SourceDonut, sourceColors,
  ServiceTimelineChart } from "./AnalyticsCharts";
import { ordinalServiceDate } from "../Lib/parishAnalytics";
import { chartColors, escapeChartText, valueAxis } from "../Lib/embleChartTheme";
import EmbleChart from "./EmbleChart";

const n = (value, decimals=0) => value == null ? "—" : Number(value).toLocaleString("en-GH", {
  minimumFractionDigits:decimals, maximumFractionDigits:decimals,
});
const cash = value => value == null ? "—" : "GH₵ " + n(value,2);
const share = (value,total) => total > 0 && value != null ? n(value/total*100,1)+"%" : "—";

function diffText(value, previous, previousName, money=false) {
  if (previous == null || value == null) return "No earlier " + previousName + " in these dates.";
  const delta = money ? Math.round((value-previous)*100)/100 : value-previous;
  if (!delta) return "Unchanged from the previous " + previousName + ".";
  return (money ? cash(Math.abs(delta))+(delta>0?" more":" less") : n(Math.abs(delta))+(delta>0?" more":" fewer")+" people") + (previous>0 ? " ("+share(Math.abs(delta),previous)+")" : "") +
    " than the previous " + previousName + ".";
}

// The denominator is every service within the filter, not just the currently
// selected pair. Keeping it fixed during replay makes bar lengths comparable.
function ComparisonBars({ label, value, previous, maximum, currentLabel, previousLabel, previousName, money=false }) {
  const format = money ? cash : n;
  return <div className="an-comparison-bars">
    <h4>{label}</h4>
    {[[currentLabel,value,chartColors.giving],[previousLabel,previous,chartColors.planned]].map(([name,amount,color])=>
      <div key={name} className="an-compare-row">
        <div><span>{name}</span><strong>{format(amount)}</strong></div>
        <div className="an-track"><div style={{width:amount==null||maximum<=0?"0%":amount/maximum*100+"%",background:color}}/></div>
      </div>)}
    <p className="an-note">{diffText(value,previous,previousName,money)}</p>
  </div>;
}

function GenderBalance({ row }) {
  if (!row.sex) return <p className="an-insight-line">Male and female counts were not recorded for this service. All {n(row.adults)} adults remain unclassified.</p>;
  const { male,female,unknown } = row.sex;
  const difference=Math.abs(male-female);
  if(male===0&&female===0)return <p className="an-insight-line">No classified adult attendance recorded. {unknown>0?n(unknown)+" adults are unclassified.":""}</p>;
  return <p className="an-insight-line">{difference
    ? <><strong>{n(difference)} more {female>male?"women than men":"men than women"}</strong> among adults with sex recorded.</>
    : <><strong>Equal recorded numbers of men and women.</strong></>}
    {unknown>0&&<> {n(unknown)} adult{unknown===1?" was":"s were"} not classified; the full adult balance is not known.</>}
  </p>;
}

function ServiceComposition({ row }) {
  const groups=attendanceGroups.filter(group=>group.key !== "unknown" || group.value(row) > 0).map(group=>({...group,amount:!row.sex&&["male","female"].includes(group.key)?null:group.value(row)}));
  return <div className="an-service-composition">
    <div className="an-service-total"><span>Total attendance</span><strong>{n(row.total)}</strong><small>{n(row.adults)} adults · {n(row.children)} children</small></div>
    <div className="an-stack-bar" aria-label="Attendance group shares">
      {groups.filter(group=>group.amount>0).map(group=><div key={group.key} style={{width:share(group.amount,row.total),background:group.color}}/>)}
    </div>
    <div className="an-group-list">{groups.map(group=><div key={group.key}>
      <span><i style={{background:group.color}}/>{group.label}</span><strong>{n(group.amount)}</strong>
      <small>{group.amount==null?"Not recorded":share(group.amount,row.total)+" of attendance"}</small>
    </div>)}</div>
    <GenderBalance row={row}/>
  </div>;
}

function CollectionMix({ row }) {
  const sources=row.collectionSources || [];
  return <div className="an-service-money">
    <div className="an-service-total"><span>Collections received</span><strong>{cash(row.collections)}</strong>
      <small>{cash(row.perAttendee)} per attendance visit</small></div>
    {sources.length ? <>
      <div className="an-mix">
        <SourceDonut rows={sources} total={row.collections} rose/>
        <div className="an-collection-list">{sources.map((source,i)=><div key={source.id}>
          <div><span><i style={{background:sourceColors[Math.min(i,4)]}}/>{source.label}</span><strong>{cash(source.amount)}</strong></div>
          <div className="an-collection-share"><div className="an-track"><div style={{width:source.share+"%",background:sourceColors[Math.min(i,4)]}}/></div><small>{n(source.share,1)}%</small></div>
        </div>)}</div>
      </div>
      <p className="an-note"><strong>{sources[0].label}</strong> contributed the most: {cash(sources[0].amount)} ({n(sources[0].share,1)}%).
        {sources.length>5?" Smaller sources are grouped in the flower chart only; the list shows every collection.":""}</p>
    </>:<p className="an-empty">No positive collection amounts recorded.</p>}
  </div>;
}

function ExtraCounts({ row }) {
  if (!row.extras?.length) return null;
  return <div className="an-session-extras"><h4>Other attendance counts</h4>
    <div className="an-extra-grid">{row.extras.map(field=><div className="an-subcard" key={field.id}>
      <span>{field.name}</span><strong>{n(field.value)}</strong>
      <small>{field.value==null?"Not recorded":field.value<=row.total&&row.total>0?share(field.value,row.total)+" of total attendance":"Percentage unavailable"}</small>
    </div>)}</div>
    <p className="an-note">These counts may overlap and do not add to total attendance.</p>
  </div>;
}

export function ServiceExplorer({ rows, giving=false }) {
  const [id,setId]=useState("");
  const found=rows.findIndex(row=>row.id===id);
  const index=found<0?rows.length-1:found;
  const row=rows[index];
  const maxima=useMemo(()=>rows.reduce((max,r)=>({
    attendance:Math.max(max.attendance,r.total,r.previous?.total||0),
    collections:Math.max(max.collections,r.collections||0,r.previous?.collections||0),
  }),{attendance:0,collections:0}),[rows]);
  const jump=next=>setId(rows[next].id);
  if (!row) return <section className="an-card an-panel"><h3>Explore a service</h3><p className="an-empty">No finalized {giving?"matched ":""}services in this period.</p></section>;
  const previous=row.previous;
  const previousName=serviceTitle(previous || row);
  const comparisonLabels={currentLabel:serviceLabel(row),
    previousLabel:previous?serviceLabel(previous):"Previous "+previousName, previousName};
  const attendanceChange = row.attendanceChange;
  const moneyChange = row.collectionsChange;
  const attendanceMovement = attendanceChange === 0 ? "Attendance stayed the same"
    : "Attendance " + (attendanceChange > 0 ? "increased" : "decreased") + " by " + n(Math.abs(attendanceChange)) + (Math.abs(attendanceChange) === 1 ? " person" : " people");
  const collectionMovement = moneyChange === 0 ? "collections stayed the same"
    : "collections " + (moneyChange > 0 ? "increased" : "decreased") + " by " + cash(Math.abs(moneyChange));
  return <section className="an-card an-panel an-explorer">
    <div className="an-panel-heading"><h3>Explore a service</h3><p>Choose a service to see how many people attended{giving?" and what was collected":""}.</p></div>
    <div className="an-explorer-controls" data-print-exclude>
      <label>Choose service<select aria-label="Choose service" value={row.id} onChange={e=>setId(e.target.value)}>
        {rows.map(r=><option key={r.id} value={r.id}>{serviceLabel(r)} · {n(r.total)} people</option>)}
      </select></label>
      <div className="an-replay-controls">
        <button className="an-secondary" type="button" aria-label="Previous service" disabled={index===0} onClick={()=>jump(index-1)}><ChevronLeft size={18}/></button>
        <span className="an-note">{index+1} of {rows.length}</span>
        <button className="an-secondary" type="button" aria-label="Next service" disabled={index===rows.length-1} onClick={()=>jump(index+1)}><ChevronRight size={18}/></button>
      </div>
    </div>
    <div className="an-selected-heading"><h4>{serviceLabel(row)}</h4><span>{index+1} of {rows.length} services{row.legacy?" · Saved headcount":""}</span></div>
    <div className={giving?"an-grid an-service-split":"an-service-split"}>
      <ServiceComposition row={row}/>
      {giving&&<CollectionMix row={row}/>}
    </div>
    <ExtraCounts row={row}/>
    <div className="an-explorer-comparison">
      <div className="an-panel-heading"><h3>{previous ? "Compared with previous " + previousName + " — " + ordinalServiceDate(previous.date) : "No previous " + previousName + " recorded in this period"}</h3></div>
      {previous?<>
        <div className={giving?"an-grid":"an-service-split"}>
          <ComparisonBars {...comparisonLabels} label="Attendance (people)" value={row.total} previous={previous.total} maximum={maxima.attendance}/>
          {giving&&<ComparisonBars {...comparisonLabels} label="Collections (GHS)" value={row.collections} previous={previous.collections} maximum={maxima.collections} money/>}
        </div>
        {previous.sex&&row.sex&&previous.sex.unknown===0&&row.sex.unknown===0&&<div className="an-inline-metrics">{[["Men",row.sex.male,previous.sex.male],["Women",row.sex.female,previous.sex.female],["Children",row.children,previous.children]].map(([title,now,before])=><div key={title}><span>{title}</span><strong>{n(before)} → {n(now)}</strong><small>{now===before?"No change":n(Math.abs(now-before))+(now>before?" more":" fewer")}</small></div>)}</div>}
        {giving&&<p className="an-insight-line"><strong>{attendanceMovement}, while {collectionMovement}.</strong> Collections may also change because of special offerings, events or other factors.</p>}
      </>:null}
    </div>
  </section>;
}

// Use the existing chart tooltip styling and escape labels from service records.
function givingTooltip(title, rows) {
  return '<div class="an-echart-tooltip"><strong>' + escapeChartText(title) + "</strong>" +
    rows.map(([label, value]) => "<div><span>" + escapeChartText(label) +
      "</span><b>" + escapeChartText(value) + "</b></div>").join("") + "</div>";
}

// Attendance and collections are distinct measures. Keep both on the same
// service timeline but on their own zero-based numeric axes. Distinguish the
// lines with color and shape so the chart remains readable in a printed report.
function GivingComparisonChart({ rows }) {
  const attendanceColor = chartColors.male;
  const givingColor = "#A4782B";
  const buildOption = useMemo(() => (theme, width) => {
    const axisNumber = value => Number(value).toLocaleString("en-GH", {
      maximumFractionDigits: 2,
    });
    // Dates remain chronological; same-day services retain distinct slots.
    const labels = rows.map(row => {
      const day = new Date(row.date + "T12:00:00Z");
      const label = day.toLocaleDateString("en-US", {
        day: "numeric", month: "short", timeZone: "UTC",
        ...(rows[0]?.date.slice(0, 4) !== rows.at(-1)?.date.slice(0, 4) ? { year: "2-digit" } : {}),
      });
      const sameDate = rows.filter(service => service.date === row.date).length > 1;
      const shortTitle = row.type === "midweek"
        ? "Midweek" + (row.showServiceNumber ? " " + row.number : "")
        : serviceTitle(row).replace(/\bservice\b/i, "").replace(/\s+/g, " ").trim();
      return sameDate ? label + "\n" + shortTitle : label;
    });
    const axis = (color, name, count, position) => ({
      ...valueAxis(theme, axisNumber, count),
      position,
      name,
      nameLocation: "end",
      nameGap: 12,
      nameTextStyle: { color, fontSize: 12, fontWeight: 600, align: position === "left" ? "left" : "right" },
      axisLabel: {
        color, fontSize: width < 420 ? 10 : 12, margin: 8,
        formatter: axisNumber,
      },
      axisLine: { show: true, lineStyle: { color, opacity: 0.5 } },
      splitLine: { show: position === "left", lineStyle: { color: theme.colors.line, type: "dashed" } },
      // Ensure a period containing only zeros still has a usable scale.
      max: rows.every(row => (count ? row.total : row.collections) === 0) ? 1 : undefined,
    });
    return {
      grid: { left: 7, right: 7, top: 36, bottom: 12, containLabel: true },
      xAxis: {
        type: "category", data: rows.map(row => row.id), boundaryGap: rows.length === 1,
        axisLine: { lineStyle: { color: theme.colors.line } },
        axisTick: { show: false },
        axisLabel: {
          color: theme.colors.muted, fontSize: width < 420 ? 10 : 11,
          margin: 11, hideOverlap: true, interval: "auto", showMinLabel: true, showMaxLabel: true,
          formatter: id => labels[rows.findIndex(row => row.id === id)] ?? "",
          width: width < 420 ? 62 : 102, overflow: "truncate",
        },
      },
      yAxis: [
        axis(attendanceColor, "Attendance (people)", true, "left"),
        axis(givingColor, "Giving (GH₵)", false, "right"),
      ],
      tooltip: {
        trigger: "axis", axisPointer: { type: "line", lineStyle: { color: theme.colors.muted, type: "dashed" } },
        formatter: params => {
          const index = (Array.isArray(params) ? params[0] : params)?.dataIndex;
          const row = rows[index];
          if (!row) return "";
          return givingTooltip(serviceLabel(row), [
            ["Attendance", n(row.total) + " people"],
            ["Giving", cash(row.collections)],
          ]);
        },
      },
      series: [
        { id: "attendance", name: "Attendance", type: "line", yAxisIndex: 0,
          data: rows.map(row => row.total), symbol: "circle", symbolSize: 8,
          showSymbol: true, smooth: false, connectNulls: false,
          lineStyle: { color: attendanceColor, width: 3 },
          itemStyle: { color: attendanceColor, borderColor: theme.colors.surface, borderWidth: 1.5 } },
        { id: "giving", name: "Giving", type: "line", yAxisIndex: 1,
          data: rows.map(row => row.collections), symbol: "diamond", symbolSize: 9,
          showSymbol: true, smooth: false, connectNulls: false,
          lineStyle: { color: givingColor, width: 3, type: "dashed" },
          itemStyle: { color: givingColor, borderColor: theme.colors.surface, borderWidth: 1.5 } },
      ],
    };
  }, [rows, attendanceColor, givingColor]);

  return <div className="an-service-chart">
    <div className="an-legend">
      <span><i style={{ background: attendanceColor, borderRadius: "50%" }}/>Attendance · left scale</span>
      <span><i className="an-symbol-diamond" style={{ background: givingColor }}/>Giving · right scale</span>
    </div>
    <EmbleChart className="an-chart-frame an-attendance-chart"
      description="Attendance and giving by service date. The left scale counts people and the right scale measures Ghana cedis. Exact figures appear in the service table."
      buildOption={buildOption}/>
  </div>;
}

export function ServiceHistoryInsights({ rows, giving=false }) {
  const [expanded,setExpanded]=useState(false);
  // Show readable groups of ten services rather than squeezing a year of
  // dates into one chart. The exact-value register remains available below.
  const [page,setPage]=useState(0);
  const pages=Math.max(1,Math.ceil(rows.length/10));
  const selectedPage=Math.min(page,pages-1);
  const end=rows.length-selectedPage*10;
  const first=Math.max(0,end-10);
  if (!rows.length) return null;
  const highest=rows.reduce((best,row)=>row.total>best.total?row:best,rows[0]);
  const highestGiving=giving?rows.reduce((best,row)=>row.collections>best.collections?row:best,rows[0]):null;
  const sameGiving=giving&&rows.every(row=>row.collections===highestGiving.collections);
  const tableRows=[...rows].reverse();
  const showAdultRemainder = rows.some(row => (row.sex?.unknown ?? row.adults) > 0);
  // Compare only meaningful positive headcounts for a per-attendee measure.
  const shown=expanded?tableRows:tableRows.slice(0,10);
  return <section className="an-card an-panel">
    <div className="an-panel-heading"><h3>{giving?"How attendance and giving moved":"Attendance at each service"}</h3>
      <p>{giving ? "Compare both lines by service date. Attendance is on the left scale and giving is on the right. Follow their direction rather than comparing their heights." : rows.length>10 ? "Move through groups of services in the selected period. Exact figures for all services are below." : "Recorded headcounts for each service in the selected period."}</p></div>
    <div className="an-highlights">
      <div><span>Highest attendance</span><strong>{n(highest.total)} people</strong><small>{serviceLabel(highest)}{giving?" · "+cash(highest.collections):""}</small></div>
      {giving&&<div><span>Highest collections</span><strong>{cash(highestGiving.collections)}</strong><small>{sameGiving?"Same amount at every service":serviceLabel(highestGiving)+" · "+n(highestGiving.total)+" people"}</small></div>}
      {giving&&<p className="an-insight-line">{sameGiving?"Collections were the same at every recorded service.":rows.some(row=>row.total===highest.total&&row.collections===highestGiving.collections)?"A highest-attendance service also recorded the highest collections.":"The largest collections and the largest headcount did not occur at the same service."} Attendance alone does not determine giving.</p>}
    </div>
    {rows.length>10&&<div className="an-history-nav" data-print-exclude>
      <button type="button" className="an-secondary" disabled={selectedPage===pages-1} onClick={()=>setPage(selectedPage+1)}><ChevronLeft size={16}/> Earlier services</button>
      <span className="an-note">Services {first+1}–{end} of {rows.length}</span>
      <button type="button" className="an-secondary" disabled={selectedPage===0} onClick={()=>setPage(selectedPage-1)}>Later services <ChevronRight size={16}/></button>
    </div>}
    {giving ? <GivingComparisonChart rows={rows.slice(first,end)}/> : <ServiceTimelineChart rows={rows.slice(first,end)}/> }
    {rows.length>10&&<p className="an-note">Chart: {serviceLabel(rows[first])} to {serviceLabel(rows[end-1])}.</p>}
    <div className="an-table-wrap">
      <table><thead><tr><th>Date / service</th><th>Men</th><th>Women</th>{showAdultRemainder&&<th>Adults without breakdown</th>}<th>Children</th><th>Total</th>{giving&&<><th>Collections</th><th>Per attendee</th></>}</tr></thead>
        <tbody>{tableRows.map((row,i)=><tr key={row.id} className={i>=shown.length?"an-print-only":undefined}>
          <td>{serviceLabel(row)}</td><td>{n(row.sex?.male)}</td><td>{n(row.sex?.female)}</td>{showAdultRemainder&&<td>{n(row.sex?.unknown??row.adults)}</td>}<td>{n(row.children)}</td><td><strong>{n(row.total)}</strong>{giving&&row.attendanceChange!=null&&<small>{row.attendanceChange>0?"+":""}{n(row.attendanceChange)} vs previous</small>}</td>
          {giving&&<><td>{cash(row.collections)}{row.collectionsChange!=null&&<small>{row.collectionsChange>0?"+":row.collectionsChange<0?"−":""}{cash(Math.abs(row.collectionsChange))} vs previous</small>}</td><td>{cash(row.perAttendee)}</td></>}
        </tr>)}</tbody>
      </table>
    </div>
    {rows.length>10&&<button data-print-exclude type="button" className="an-secondary an-show-all" onClick={()=>setExpanded(value=>!value)}>{expanded?"Show latest 10":"Show all "+rows.length+" services"}</button>}
    <p className="an-note">A dash means not recorded or not applicable.{showAdultRemainder?" Adults without a breakdown remain included in the attendance total.":""}{giving?" Changes compare the previous matching service in this period.":""}</p>
  </section>;
}

