import { formatCurrency, formatDisplayDate as date } from "../Lib/displayFormats";
/**
 * ECharts adapters for already-calculated parish analytics. They present
 * recorded values only; balances and headcounts stay in parishAnalytics.js.
 */
import { useMemo } from "react";
import EmbleChart from "./EmbleChart";
import { serviceGroup, serviceName } from "../Lib/parishAnalytics";
import { chartColors, sourceColors, valueAxis, escapeChartText } from "../Lib/embleChartTheme";

export { sourceColors };

const compact = (value, unit) => (unit === "money" ? "GH₵ " : "") +
  Intl.NumberFormat("en-GH", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const exact = (value, unit) => value == null ? "Not recorded" : unit === "money"
  ? formatCurrency(value) : Intl.NumberFormat("en-GH", { maximumFractionDigits: 1 }).format(value);
const periodLabel = row => row?.start ? date(row.start) +
  (row.end !== row.start ? " – " + date(row.end) : "") : row?.label || "";
// ECharts may provide an object or an array depending on the trigger.
const dataIndex = params => (Array.isArray(params) ? params[0] : params)?.dataIndex;
const shortService = row => serviceName(serviceGroup(row), row).split(" ")[0].slice(0,3);

function tooltip(title, rows) {
  const e = escapeChartText;
  return '<div class="an-echart-tooltip"><strong>' + e(title) + "</strong>" +
    rows.map(row => '<div><span>' + e(row.label) + '</span><b>' + e(row.value) + "</b></div>").join("") + "</div>";
}

function gradient(color) {
  // Subtle area fill supports the trend without obscuring the exact line.
  return { type: "linear", x: 0, y: 0, x2: 0, y2: 1,
    colorStops: [{ offset: 0, color: color + "30" }, { offset: 1, color: color + "03" }] };
}

function categoryAxis(rows, theme, width, isArea) {
  return {
    type: "category",
    data: rows.map(row => row.label),
    boundaryGap: !isArea || rows.length === 1,
    axisLine: { lineStyle: { color: theme.colors.line } },
    axisTick: { show: false },
    axisLabel: {
      color: theme.colors.muted, fontSize: 11, margin: 12,
      hideOverlap: true, interval: "auto", showMinLabel: true, showMaxLabel: true,
      // On narrow screens a weekly range can be longer than its tick slot.
      formatter: label => width < 420 && label.includes("–") ? label.split("–").join("–\n") : label,
    },
  };
}

/** Missing attendance remains a gap, even between otherwise valid services.
 * Show symbols at actual observations, including a single service in a week.
 */
export function TrendChart({ rows, series, unit, missing, style = "bar", title }) {
  const description = title + ". Exact values are available in the figures table.";
  const buildOption = useMemo(() => (theme, width) => {
    const area = style === "area";
    const values = series.map(s => rows.map(row =>
      missing?.(row) || !Number.isFinite(row[s.key]) ? null : row[s.key]));
    const negative = values.some(list => list.some(v => v !== null && v < 0));
    return {
      grid: { left: 6, right: 12, top: 16, bottom: width < 420 ? 15 : 10, containLabel: true },
      xAxis: categoryAxis(rows, theme, width, area),
      yAxis: valueAxis(theme, v => compact(v, unit), unit === "count",
        negative ? ({ min }) => Math.min(0, min) : 0),
      tooltip: {
        trigger: "axis",
        axisPointer: { type: area ? "line" : "shadow",
          lineStyle: { color: theme.colors.muted, type: "dashed" },
          shadowStyle: { color: theme.colors.soft, opacity: .8 } },
        formatter: params => {
          const index = dataIndex(params);
          if (index == null || !rows[index]) return "";
          return tooltip(periodLabel(rows[index]), series.map((s, i) => ({
            label: s.label, value: exact(values[i][index], unit),
          })));
        },
      },
      series: series.map((s, i) => area ? {
        id: s.key, name: s.label, type: "line", data: values[i],
        smooth: .2, smoothMonotone: "x", connectNulls: false,
        symbol: "circle", symbolSize: 6, showSymbol: rows.length <= 12,
        lineStyle: { color: s.color, width: 2.5 },
        itemStyle: { color: s.color, borderColor: theme.colors.surface, borderWidth: 1.5 },
        areaStyle: { color: gradient(s.color) },
        emphasis: { focus: "series", scale: true },
      } : {
        id: s.key, name: s.label, type: "bar",
        data: values[i].map(value => value === null ? null : ({
          value, itemStyle: {
            color: value < 0 ? chartColors.negative : s.color,
            borderRadius: value < 0 ? [0, 0, 5, 5] : [5, 5, 0, 0],
          },
        })),
        barMaxWidth: width < 420 ? 25 : 38,
        barGap: "25%", barCategoryGap: "33%",
        emphasis: { focus: "series" },
      }),
    };
  }, [rows, series, unit, missing, style]);
  return <EmbleChart className="an-chart-frame" description={description} buildOption={buildOption}/>;
}

/** The visual donut can combine small sources. Exact individual amounts stay
 * in the adjacent list, so aggregation never hides any financial entry. */
export function SourceDonut({ rows, total, unit = "money", rose = false }) {
  const buildOption = useMemo(() => (theme) => {
    const shown = rows.length <= 5 ? rows : [
      ...rows.slice(0, 4),
      { id: "other", label: "Other (" + (rows.length - 4) + ")",
        amount: rows.slice(4).reduce((n, r) => n + r.amount, 0) },
    ];
    return {
      tooltip: {
        trigger: "item",
        formatter: p => tooltip(p.name, [
          { label: "Amount", value: exact(p.value, unit) },
          { label: "Share", value: total > 0 ? (p.value / total * 100).toFixed(1) + "%" : "—" },
        ]),
      },
      series: [{
        id: "sources", type: "pie", roseType: rose && shown.length > 1 ? "area" : undefined, radius: rose ? ["27%", "95%"] : ["65%", "93%"], center: ["50%", "50%"],
        startAngle: 90, clockwise: true, minAngle: 0,
        label: { show: false }, labelLine: { show: false },
        itemStyle: { borderWidth: 2, borderColor: theme.colors.surface, borderRadius: 3 },
        emphasis: { scale: false, focus: "self" },
        data: shown.map((row, i) => ({
          name: row.label, value: row.amount, itemStyle: { color: sourceColors[i] },
        })),
      }],
    };
  }, [rows, total, unit, rose]);
  if (!rows.length || total <= 0) return null;
  return <div className={"an-donut" + (rose ? " an-rose" : "")}>
    <EmbleChart className="an-donut-canvas" description={(rose ? "Nightingale chart. " : "") + "Share of total by source. Total " + exact(total, unit) + ". Exact source amounts appear beside the chart."}
      buildOption={buildOption}/>
    {!rose && <div className="an-donut-center" aria-hidden="true"><span>Total</span><strong>{compact(total, unit)}</strong></div>}
  </div>;
}

export function BudgetChart({ budget }) {
  const rows = useMemo(() => ["income", "expense"].map(type => ({
    label: type === "income" ? "Income" : "Expenditure",
    planned: budget[type].budget, actual: budget[type].actual,
  })), [budget]);
  return <div className="an-budget-chart">
    <div className="an-legend">
      <span><i style={{ background: chartColors.planned }}/>Planned</span>
      <span><i style={{ background: chartColors.income }}/>Actual</span>
    </div>
    <TrendChart rows={rows} title="Budget versus actual" unit="money"
      series={[{ key: "planned", label: "Planned", color: chartColors.planned },
        { key: "actual", label: "Actual", color: chartColors.income }]}/>
  </div>;
}

/** Compare paired service records, not individual giving. Distinct symbols
 * identify service types. A zoom slider is useful only for longer histories.
 */
export function GivingScatter({ rows }) {
  const groups = useMemo(() => ["sunday", "midweek", "special", "unknown"]
    .map(type => ({
      type, label: serviceName(type), color: chartColors[type] || chartColors.unknown,
      symbol: type === "midweek" ? "diamond" : type === "special" ? "triangle" : type === "unknown" ? "rect" : "circle",
      rows: rows.filter(row => row.type === type),
    })).filter(group => group.rows.length > 0), [rows]);
  const zoom = rows.length > 24;
  const buildOption = useMemo(() => (theme, width) => ({
    grid: { left: 8, right: 14, top: 20, bottom: zoom ? 86 : 37, containLabel: true },
    xAxis: {
      ...valueAxis(theme, v => compact(v, "count"), true),
      name: "Attendance", nameLocation: "middle", nameGap: 29,
      nameTextStyle: { color: theme.colors.muted, fontSize: 12 },
    },
    yAxis: valueAxis(theme, v => compact(v, "money")),
    dataZoom: zoom ? [{
      type: "slider", xAxisIndex: 0, bottom: 7, height: 20, start: 0, end: 100,
      borderColor: theme.colors.line, fillerColor: "#217A8020", brushSelect: false,
      showDataShadow: false, showDetail: false, handleSize: 14,
      handleStyle: { color: theme.colors.surface, borderColor: chartColors.income },
      textStyle: { color: theme.colors.muted },
      filterMode: "none",
    }] : [],
    tooltip: {
      trigger: "item",
      formatter: p => {
        const row = p.data.service;
        return tooltip(serviceLabel(row), [
          { label: "Attendance", value: exact(row.total, "count") },
          { label: "Collections", value: exact(row.collections, "money") },
          { label: "Per attendee", value: exact(row.perAttendee, "money") },
        ]);
      },
    },
    series: groups.map(group => ({
      id: group.type, type: "scatter", name: group.label,
      symbol: group.symbol, symbolSize: width < 420 ? 10 : 12,
      itemStyle: { color: group.color, opacity: .85, borderWidth: 1.5,
        borderColor: theme.colors.surface },
      emphasis: { scale: 1.35, focus: "self" },
      data: group.rows.map(row => ({ value: [row.total, row.collections], service: row })),
    })),
  }), [groups, zoom]);
  return <>
    <div className="an-legend">{groups.map(group => <span key={group.type}>
      <i className={"an-symbol-" + group.symbol} style={{ background: group.color }}/>{group.label}
    </span>)}</div>
    <EmbleChart className={"an-chart-frame an-chart-scatter" + (zoom ? " an-chart-zoom" : "")}
      description="Each point is a matched service. Horizontal axis: attendance. Vertical axis: collections in Ghana cedis. Exact values are in the service comparison table."
      buildOption={buildOption}/>
    {zoom && <p className="an-note">Drag the slider handles to focus on a range of attendance figures.</p>}
  </>;
}

// Each attendance group contributes exactly once to the same bar. A service
// without a recorded split still shows its adult count as unclassified.
export const attendanceGroups = [
  { key: "male", label: "Male adults", color: chartColors.male, value: row => row.sex?.male ?? 0 },
  { key: "female", label: "Female adults", color: chartColors.female, value: row => row.sex?.female ?? 0 },
  { key: "unknown", label: "Adults without breakdown", color: chartColors.unknown, value: row => row.sex?.unknown ?? row.adults },
  { key: "children", label: "Children", color: chartColors.child, value: row => row.children },
];

export function serviceTitle(row) {
  return (row.eventName || serviceName(serviceGroup(row), row)) + (row.showServiceNumber ? " " + row.number : "");
}
export function serviceLabel(row) {
  return date(row.date) + " · " + serviceTitle(row);
}

// The two aligned panels share service dates, but never a numeric scale.
// Ghana cedis and people are different units. Their movement can be
// compared visually, without implying a shared scale or causation.
export function ServiceTimelineChart({ rows, giving = false }) {
  const shown = useMemo(() => rows.slice(-10), [rows]);
  // Keep the historical adult remainder in charts only when it contributes
  // to a displayed service. Fully classified services need no third legend.
  const shownGroups = useMemo(() => attendanceGroups.filter(group => group.key !== "unknown" ||
    shown.some(row => group.value(row) > 0)), [shown]);
  const buildOption = useMemo(() => (theme, width) => {
    const labels = shown.map(row => row.date.slice(8) + "/" + row.date.slice(5,7) +
      "\n" + shortService(row) + (row.showServiceNumber ? " " + row.number : ""));
    const x = index => ({
      ...categoryAxis(shown.map((row,i) => ({...row,label:labels[i]})),theme,width,false),
      gridIndex:index, axisLabel: { color:theme.colors.muted, fontSize:11, interval:"auto", hideOverlap:true,
        show: !giving || index === 1, margin:10 },
    });
    return {
      grid: giving ? [
        {left:width<420?73:90,right:16,top:15,height:"35%",containLabel:false},
        {left:width<420?73:90,right:16,top:"55%",bottom:48,containLabel:false},
      ] : {left:8,right:12,top:16,bottom:8,containLabel:true},
      xAxis: giving ? [x(0),x(1)] : x(0),
      yAxis: giving ? [
        {...valueAxis(theme,v=>compact(v,"count"),true),gridIndex:0},
        {...valueAxis(theme,v=>compact(v,"money")),gridIndex:1},
      ] : valueAxis(theme,v=>compact(v,"count"),true),
      tooltip: {trigger:"axis",axisPointer:{type:giving?"line":"shadow"},formatter:params=>{
        const row = shown[dataIndex(params)];
        if(!row)return "";
        return tooltip(serviceLabel(row), [
          {label:"Total attendance",value:exact(row.total,"count")},
          ...shownGroups.filter(group => group.key !== "unknown" || group.value(row) > 0).map(group=>({label:group.label,
            value:!row.sex && ["male","female"].includes(group.key) ? "Not recorded" : exact(group.value(row),"count")})),
          ...(giving ? [{label:"Collections",value:exact(row.collections,"money")}] : []),
        ]);
      }},
      series:giving ? [
        {id:"attendance-total",name:"Attendance (people)",type:"line",xAxisIndex:0,yAxisIndex:0,
          data:shown.map(row=>row.total),symbol:"circle",symbolSize:7,showSymbol:true,
          lineStyle:{width:2.5,color:chartColors.male},itemStyle:{color:chartColors.male},
          areaStyle:{color:gradient(chartColors.male)}},
        {id:"collections",name:"Collections (GHS)",type:"line",xAxisIndex:1,yAxisIndex:1,
          data:shown.map(row=>row.collections),symbol:"circle",symbolSize:7,showSymbol:true,
          lineStyle:{width:2.5,color:chartColors.giving},itemStyle:{color:chartColors.giving},
          areaStyle:{color:gradient(chartColors.giving)}},
      ] : [
        ...shownGroups.map(group=>({id:group.key,name:group.label,type:"bar",
          stack:"attendance",xAxisIndex:0,yAxisIndex:0,barMaxWidth:42,
          data:shown.map(row=>group.value(row)),itemStyle:{color:group.color}})),
      ],
    };
  }, [shown,giving,shownGroups]);
  return <div className="an-service-chart">
    <div className="an-legend">{giving?<><span><i style={{background:chartColors.male}}/>Attendance (people, upper chart)</span><span><i style={{background:chartColors.giving}}/>Collections (GHS, lower chart)</span></>:shownGroups.map(group=><span key={group.key}><i style={{background:group.color}}/>{group.label}</span>)}</div>
    <EmbleChart className={"an-chart-frame "+(giving?"an-aligned-chart":"an-attendance-chart")}
      description={(giving?"Attendance and collections trend by service, on separate people and Ghana cedi axes.":"Attendance composition by service.")+" Exact values are in the comparison table."} buildOption={buildOption}/>
  </div>;
}
