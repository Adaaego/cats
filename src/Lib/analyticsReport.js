/**
 * Print the visible analytics section as a parish-branded report. Keep the
 * export independent of the dashboard shell and capture every exact-value
 * table, including rows collapsed or limited on mobile.
 */
import { getInstanceByDom } from "echarts/core";
import { exportTitle } from "./exportNaming";
import analyticsStyles from "../components/analytics.css?raw";

const printStyles = `
@page { size:A4 portrait; margin:12mm; }
body { margin:0; color:#233333; background:white; font:13px Arial,sans-serif; }
* { box-sizing:border-box; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
.report-brand { display:flex; align-items:center; gap:16px; padding-bottom:10px; border-bottom:1px solid #dce5e3; margin-bottom:12px; }
.report-brand img { width:62px; height:62px; object-fit:contain; }
.report-brand h1 { font-size:20px; margin:0 0 4px; color:#17585b; }
.report-brand h2 { font-size:17px; font-weight:600; margin:0 0 5px; }
.report-brand p { margin:3px 0; font-size:12px; color:#506361; }
.emble-analytics { --an-teal:#17585b; --an-ink:#233333; --an-muted:#506361; --an-line:#dce5e3;
  --an-surface:#fff; --an-soft:#f2f5f4; display:block; font-family:Arial,sans-serif; }
.an-report-content { display:block!important; }
.an-report-content > * { margin-bottom:9px; }
.an-card { border-radius:8px; box-shadow:none; }
.an-panel { display:block; padding:10px 12px; overflow:visible; }
.an-panel > * + * { margin-top:8px; }
.an-panel-heading,.an-selected-heading,.an-session-extras h4,.an-majority h4 { break-after:avoid; }
.an-panel-heading h3 { font-size:16px; }
.an-metrics { grid-template-columns:repeat(2,minmax(0,1fr)); break-inside:avoid; }
.an-metric { padding:9px 11px; gap:4px; }
.an-metric strong { font-size:21px; }
.an-metric small,.an-change,.an-note { font-size:11px; }
.an-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
.an-grid > .an-panel { break-inside:avoid; }
.an-service-chart,.an-chart-frame,.an-donut,.an-comparison-bars,.an-service-composition,.an-highlights,.an-session-extras,
.an-service-money,.an-selected-heading,.an-majority,.an-explorer-comparison { break-inside:avoid; }
.an-chart-frame { height:auto; }
.an-aligned-chart { height:auto; }
.an-chart-image { display:block; width:100%; height:auto; max-height:205px; object-fit:contain; }
.an-aligned-chart .an-chart-image { max-height:300px; }
.an-donut { height:150px; }
.an-donut-canvas { height:100%; }
.an-donut-canvas .an-chart-image { height:100%; }
.an-donut-center strong { font-size:12px; }
.an-rose { height:190px; }
.an-rank,.an-collection-list,.an-table-wrap { max-height:none; overflow:visible; }
.an-breakdown-layout { grid-template-columns:minmax(0,1fr); } .an-breakdown-layout .an-donut {max-width:170px;justify-self:center;height:130px;}
.an-rank-label { font-size:11px; grid-template-columns:minmax(0,1fr) auto 42px; }
.an-table-wrap table { width:100%; font-size:11px; }
.an-table-wrap th,.an-table-wrap td { font-size:11px; padding:7px 6px; white-space:normal; }
.an-table-wrap th:first-child,.an-table-wrap td:first-child { min-width:0; }
thead { display:table-header-group; } tr { break-inside:avoid; }
.an-short-table {break-inside:avoid;}
details { display:block; } details > summary { display:none; }
tr.an-print-only { display:table-row!important; }
.an-print-group { display:block!important; }
.an-lead { grid-template-columns:repeat(2,minmax(0,1fr));break-inside:avoid; }
.an-lead > div { padding:9px; }
.an-lead strong,.an-mix-compare strong {font-size:19px;}
.an-mix-compare {break-inside:avoid;}
.an-mix-compare > div {padding:9px;}
.an-note,.an-panel-heading p,.an-change,.an-metric small {font-size:11px;}

[data-print-exclude],button,select,input { display:none!important; }
.an-service-money,.an-service-composition { padding:9px; gap:8px; }
.an-group-list { gap:5px; } .an-group-list > div { padding:7px; gap:3px; } .an-group-list strong {font-size:19px;}
.an-collection-list > div { break-inside:avoid; } .an-collection-list {gap:6px;}
.an-service-total strong { font-size:23px; } .an-service-total {gap:2px;} .an-mix .an-rose {height:105px;} .an-mix {grid-template-columns:minmax(0,1fr);gap:8px;} .an-mix .an-rose {height:100px;}
.an-insight-line { break-inside:avoid; padding:7px 9px; font-size:11px; } .an-comparison-bars {padding:9px;gap:7px;} .an-subcard {padding:8px;gap:4px;}
`;

// Use text nodes for names and labels. Never write parish-controlled strings
// into HTML; a customized label must print as text rather than executable code.
function element(doc, tag, text, className) {
  const el=doc.createElement(tag);
  if(text!=null)el.textContent=text;
  if(className)el.className=className;
  return el;
}

function waitForImage(img) {
  return new Promise(resolve=>{
    if(img.complete){resolve();return;}
    const done=()=>{clearTimeout(timer);img.removeEventListener("load",done);img.removeEventListener("error",done);resolve();};
    const timer=setTimeout(done,4000);
    img.addEventListener("load",done,{once:true});img.addEventListener("error",done,{once:true});
  });
}

/**
 * Open synchronously from the export click to avoid popup blocking. Capture
 * the same rendered charts as the screen, plus their exact figures. SVG data
 * URLs avoid copying ECharts event handlers or hidden interactive tooltips.
 * The browser's Save as PDF destination retains selectable report text.
 */
export async function exportAnalyticsReport({ source, workspace, title, period, serviceType }) {
  if(!source)throw new Error("Analytics are still loading. Try exporting again.");
  const report=window.open("","_blank");
  if(!report)throw new Error("Allow pop-ups for this website, then try Export PDF again.");
  try {
    const doc=report.document;
    doc.open();
    doc.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body></body></html>');
    doc.close();
    doc.title=exportTitle(workspace,title,period.label);
    const style=element(doc,"style",analyticsStyles+"\n"+printStyles);
    doc.head.append(style);
    const brand=element(doc,"header",null,"report-brand");
    if(workspace.logoUrl){
      const logo=element(doc,"img");logo.alt="Parish logo";logo.src=workspace.logoUrl;
      logo.addEventListener("error",()=>logo.remove(),{once:true});brand.append(logo);
    }
    const heading=element(doc,"div");
    heading.append(element(doc,"h1",workspace.organization?.name||"Parish"),
      element(doc,"h2",title),element(doc,"p",period.label+(period.partial?" · To date":"")),
      element(doc,"p",serviceType+" · Compared with "+period.previousLabel));
    brand.append(heading);doc.body.append(brand);
    const outer=element(doc,"main",null,"emble-analytics");
    const clone=doc.importNode(source,true);
    // Expand exact figures and all table rows, but do not include controls.
    clone.querySelectorAll("details").forEach(el=>el.open=true);
    // Small tables belong together. Long histories may break between rows
    // with repeating headers, which is preferable to a mostly empty page.
    clone.querySelectorAll(".an-table-wrap").forEach(el=>{
      if(el.querySelectorAll("tbody tr").length<=6)el.classList.add("an-short-table");
    });
    const originalCharts=[...source.querySelectorAll(".emble-chart")];
    clone.querySelectorAll(".emble-chart").forEach((target,i)=>{
      const chart=getInstanceByDom(originalCharts[i]);
      target.replaceChildren();
      try {
        if(!chart)throw new Error("Chart is not ready");
        // ECharts 6 SVG URL serialization can emit malformed XML when the
        // font family contains quoted names. Finish animation, then serialize
        // its real DOM with the browser's XML serializer (which escapes them).
        chart.getDataURL({type:"svg",excludeComponents:["tooltip","dataZoom"]});
        chart.getZr().flush();
        const svg=originalCharts[i].querySelector("svg")?.cloneNode(true);
        if(!svg)throw new Error("Chart is not ready");
        svg.setAttribute("xmlns","http://www.w3.org/2000/svg");
        const xml=new XMLSerializer().serializeToString(svg);
        const url="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(xml);
        const img=element(doc,"img",null,"an-chart-image");
        img.alt=originalCharts[i].getAttribute("aria-label")||"Analytics chart";img.src=url;
        img.addEventListener("error",()=>img.replaceWith(element(doc,"p","Chart unavailable. Refer to the exact figures.")),{once:true});
        target.append(img);
      } catch(error) {
        console.warn("Analytics chart could not be captured:",error);
        target.append(element(doc,"p","Chart unavailable. Refer to the exact figures."));
      }
    });
    clone.querySelectorAll("[data-print-exclude]").forEach(el=>el.remove());
    outer.append(clone);doc.body.append(outer);
    await Promise.all([...doc.images].map(waitForImage));
    if(doc.fonts?.ready)await doc.fonts.ready;
    if(!report.closed){report.focus();report.print();}
  } catch(error) {
    report.close();throw error;
  }
}
