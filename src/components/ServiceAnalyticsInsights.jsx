/**
 * Service-level analysis shared by Congregation and Attendance & Giving.
 * A service is selected by its existing session identity; switching between
 * services never modifies attendance, wallets or the original service record.
 */
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { attendanceGroups, serviceLabel, serviceTitle, SourceDonut, sourceColors,
  ServiceTimelineChart } from "./AnalyticsCharts";
import { serviceName } from "../Lib/parishAnalytics";
import { chartColors } from "../Lib/embleChartTheme";

const n = (value, decimals=0) => value == null ? "—" : Number(value).toLocaleString("en-GH", {
  minimumFractionDigits:decimals, maximumFractionDigits:decimals,
});
const cash = value => value == null ? "—" : "GH₵ " + n(value,2);
const share = (value,total) => total > 0 && value != null ? n(value/total*100,1)+"%" : "—";
const majorityNames = { female:"More women", male:"More men", equal:"Equal numbers", unknown:"Breakdown incomplete / unavailable" };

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
  const groups=attendanceGroups.map(group=>({...group,amount:!row.sex&&["male","female"].includes(group.key)?null:group.value(row)}));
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
  const delta=previous?row.total-previous.total:0;
  const financialDelta=previous&&giving?Math.round((row.collections-previous.collections)*100):0;
  const direction=delta>0?"Higher":delta<0?"Lower":"Unchanged";
  const moneyDirection=financialDelta>0?"higher":financialDelta<0?"lower":"unchanged";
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
      <div className="an-panel-heading"><h3>Compared with previous {previousName}</h3>
        <p>{previous?serviceLabel(previous):"No earlier "+previousName+" with recorded figures in this period."}</p></div>
      {previous?<>
        <div className={giving?"an-grid":"an-service-split"}>
          <ComparisonBars {...comparisonLabels} label="Attendance (people)" value={row.total} previous={previous.total} maximum={maxima.attendance}/>
          {giving&&<ComparisonBars {...comparisonLabels} label="Collections (GHS)" value={row.collections} previous={previous.collections} maximum={maxima.collections} money/>}
        </div>
        {previous.sex&&row.sex&&previous.sex.unknown===0&&row.sex.unknown===0&&<div className="an-inline-metrics">{[["Men",row.sex.male,previous.sex.male],["Women",row.sex.female,previous.sex.female],["Children",row.children,previous.children]].map(([title,now,before])=><div key={title}><span>{title}</span><strong>{n(before)} → {n(now)}</strong><small>{now===before?"No change":n(Math.abs(now-before))+(now>before?" more":" fewer")}</small></div>)}</div>}
        {giving&&<p className="an-insight-line"><strong>{direction} attendance, {moneyDirection} collections.</strong> {cash(previous.total>0?previous.collections/previous.total:null)} per attendee previously, compared with {cash(row.perAttendee)} at this service. This is a service-level comparison, not a measure of who gave more.</p>}
      </>:null}
    </div>
  </section>;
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
  // Compare only meaningful positive headcounts for a per-attendee measure.
  const shown=expanded?tableRows:tableRows.slice(0,10);
  return <section className="an-card an-panel">
    <div className="an-panel-heading"><h3>{giving?"How attendance and giving moved":"Attendance at each service"}</h3>
      <p>{rows.length>10?"Move through groups of services in the selected period. Exact figures for all services are below.":"Recorded headcounts for each service in the selected period."}{giving?" The lower chart uses a separate Ghana cedi scale.":""}</p></div>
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
    <ServiceTimelineChart rows={rows.slice(first,end)} giving={giving}/>
    {rows.length>10&&<p className="an-note">Chart: {serviceLabel(rows[first])} to {serviceLabel(rows[end-1])}.</p>}
    <div className="an-table-wrap">
      <table><thead><tr><th>Date / service</th><th>Men</th><th>Women</th><th>Unclassified adults</th><th>Children</th><th>Total</th>{giving&&<><th>Collections</th><th>Per attendee</th></>}</tr></thead>
        <tbody>{tableRows.map((row,i)=><tr key={row.id} className={i>=shown.length?"an-print-only":undefined}>
          <td>{serviceLabel(row)}</td><td>{n(row.sex?.male)}</td><td>{n(row.sex?.female)}</td><td>{n(row.sex?.unknown??row.adults)}</td><td>{n(row.children)}</td><td><strong>{n(row.total)}</strong></td>
          {giving&&<><td>{cash(row.collections)}</td><td>{cash(row.perAttendee)}</td></>}
        </tr>)}</tbody>
      </table>
    </div>
    {rows.length>10&&<button data-print-exclude type="button" className="an-secondary an-show-all" onClick={()=>setExpanded(value=>!value)}>{expanded?"Show latest 10":"Show all "+rows.length+" services"}</button>}
    <p className="an-note">A dash means not recorded or not applicable. Unclassified adults remain included in the attendance total.</p>
  </section>;
}

/** Compare like services only. Whole-service totals cannot identify who gave. */
export function MajorityInsights({ groups, giving=false }) {
  const keys=[...new Set(groups.map(g=>JSON.stringify([g.group || g.type,g.number])))];
  const [choice,setChoice]=useState("");
  const selected=keys.includes(choice)?choice:keys[0];
  if (!keys.length) return null;
  const label=key=>{const [type,number]=JSON.parse(key);return serviceName(type)+(number?" · Service "+number:"");};
  return <section className="an-card an-panel">
    <div className="an-panel-heading"><h3>Giving when more women or men attend</h3>
      <p>See whether collections differed at services with more men or more women attending. This may help plan services or outreach; it does not tell us who donated.</p></div>
    {keys.length>1&&<label className="an-majority-choice" data-print-exclude>Choose service<select value={selected} onChange={e=>setChoice(e.target.value)}>{keys.map(key=><option key={key} value={key}>{label(key)}</option>)}</select></label>}
    {keys.map(key=>{
      const rows=groups.filter(g=>JSON.stringify([g.group || g.type,g.number])===key);
      const women=rows.find(g=>g.majority==="female"), men=rows.find(g=>g.majority==="male");
      const comparable=women?.services>0&&men?.services>0;
      const enough=comparable&&women.services>=2&&men.services>=2;
      return <div className={"an-majority"+(key===selected?"":" an-print-group")} key={key}>
        <h4>{label(key)}</h4>
        <div className="an-mix-compare">{[["More women",women,chartColors.female],["More men",men,chartColors.male]].map(([title,row,color])=><div key={title}>
          <span><i style={{background:color}}/>{title}</span>
          <strong>{row?.services?cash(row.averageCollections):"—"}</strong><small>Average collections per service</small>
          <dl><div><dt>Services</dt><dd>{n(row?.services??0)}</dd></div><div><dt>Average attendance</dt><dd>{n(row?.average,1)}</dd></div><div><dt>Giving per visit</dt><dd>{cash(row?.perAttendee)}</dd></div></dl>
        </div>)}</div>
        <p className="an-insight-line">{!comparable?"There are not yet services in both groups to compare.":!enough?"Only a few services are available. These figures do not establish a pattern.":women.averageCollections===men.averageCollections?"Both groups received the same average collections.":<>Services with more {women.averageCollections>men.averageCollections?"women":"men"} received <strong>{cash(Math.abs(women.averageCollections-men.averageCollections))} more on average</strong> in this period. Check attendance size, special collections and the number of services before drawing conclusions.</>}</p>
        <p className="an-note">{rows.find(g=>g.majority==="equal")?.services??0} services with equal numbers · {rows.find(g=>g.majority==="unknown")?.services??0} with incomplete counts. They are not included in the two cards.</p>
      </div>;
    })}
    <p className="an-note">These figures describe the whole congregation, not donations by men or women. Special occasions and the number of people attending can affect collections.</p>
  </section>;
}
