import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { useOrganization } from "../firebase/organizationContext";
import ReportingPeriodsGate from "./ReportingPeriodsGate";
import { saveReportingPeriods } from "../Lib/reportingPeriodsService";
import { WEEKDAYS, todayDate, reportingWeek, reportingMonth, reportingMonthForDate, formatReportingRange } from "../Lib/reportingPeriods";

const selectClass = "w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm focus:ring-2 focus:ring-primary/20";

function CalendarSettings({settings}) {
  const workspace = useOrganization();
  const [draft,setDraft] = useState(settings);
  const [busy,setBusy] = useState(false);
  const [confirm,setConfirm] = useState(false);
  const [message,setMessage] = useState("");
  const canEdit = workspace.can("accounts.manage");
  const changed = settings.weekStartsOn !== draft.weekStartsOn || settings.monthStartsOn !== draft.monthStartsOn;
  const today = todayDate();
  const month = reportingMonthForDate(today,draft);
  const edit = (name,value) => {setDraft(old => ({...old,[name]:Number(value)}));setConfirm(false);setMessage("");};
  const save = async () => {
    setBusy(true);setMessage("");
    try {await saveReportingPeriods(workspace,draft,settings.revision);setConfirm(false);}
    catch(error) {setMessage(error.message || "Unable to save reporting periods.");}
    finally {setBusy(false);}
  };
  return <section className="space-y-5">
    <div><h3 className="section-heading">Reporting periods</h3><p className="page-description mt-1">Set the date boundaries used by this parish's reports and exports.</p></div>
    <div className="surface-card p-5 space-y-5">
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor="reporting-week" className="block text-sm font-semibold">Weekly reporting period</label>
          <select id="reporting-week" value={draft.weekStartsOn} disabled={!canEdit || busy} onChange={e=>edit("weekStartsOn",e.target.value)} className={selectClass}>
            {WEEKDAYS.map((day,i)=><option key={day} value={i}>{day} – {WEEKDAYS[(i+6)%7]}</option>)}
          </select>
          <div className="rounded-lg bg-secondary p-3 text-sm"><p className="text-muted-foreground text-xs">Current reporting week</p><p className="font-semibold mt-1">{formatReportingRange(reportingWeek(today,draft))}</p></div>
        </div>
        <div className="space-y-2">
          <label htmlFor="reporting-month" className="block text-sm font-semibold">Monthly reporting period</label>
          <select id="reporting-month" value={draft.monthStartsOn} disabled={!canEdit || busy} onChange={e=>edit("monthStartsOn",e.target.value)} className={selectClass}>
            <option value={1}>Calendar month (1st to last day)</option>
            {Array.from({length:27},(_,i)=>i+2).map(day=><option key={day} value={day}>Day {day} to day {day-1} of the next month</option>)}
          </select>
          <div className="rounded-lg bg-secondary p-3 text-sm"><p className="text-muted-foreground text-xs">Current reporting month</p><p className="font-semibold mt-1">{formatReportingRange(reportingMonth(month.year,month.monthIndex,draft))}</p></div>
          {draft.monthStartsOn !== 1 && <p className="text-xs text-muted-foreground">Custom periods are named by the month in which they end.</p>}
        </div>
      </div>
      <div className="flex items-start gap-2 rounded-lg border border-border p-3 text-sm text-muted-foreground"><CalendarDays className="shrink-0 text-primary" size={18}/><p>These settings apply to reports, exports and assessment period dates. Each assessment keeps its own frequency. Completed assessment charges, recorded transaction dates and wallet balances are preserved. New reporting dates apply to assessments at the next check; refresh assessments if you need an estimate immediately.</p></div>
      {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
      {confirm && changed && <div role="alert" className="border border-border rounded-lg p-4 space-y-3"><p className="text-sm">Regenerated historical reports will also use this calendar. Previously exported documents remain unchanged. Apply these settings?</p><div className="flex flex-wrap gap-2"><button disabled={busy} onClick={save} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy?"Saving...":"Apply changes"}</button><button disabled={busy} onClick={()=>setConfirm(false)} className="rounded-lg border border-border px-4 py-2 text-sm">Cancel</button></div></div>}
      {!confirm && <div className="flex items-center justify-between gap-3"><p className="text-xs text-muted-foreground">{canEdit ? (settings.revision ? "Saved reporting calendar" : "Default reporting calendar") : "Read-only access"}</p><button disabled={!canEdit || !changed || busy} onClick={()=>setConfirm(true)} className="rounded-xl bg-primary text-primary-foreground px-4 py-2.5 text-sm font-semibold disabled:opacity-40">Save reporting periods</button></div>}
    </div>
  </section>;
}
export default function ReportingPeriodsTab() {
  return <ReportingPeriodsGate>{settings=><CalendarSettings settings={settings}/>}</ReportingPeriodsGate>;
}
