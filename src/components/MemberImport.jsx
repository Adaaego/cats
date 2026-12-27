import { useEffect, useRef, useState } from "react";
import { Upload, X, FileSpreadsheet, CheckCircle2, AlertCircle } from "lucide-react";
import {
  canImportMembers, getImportDirectory, importMembers, planMemberImport, readMemberFile,
} from "../Lib/memberImport";

const secondary = "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-secondary disabled:opacity-50";
const primary = "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50";

/**
 * The only setup is selecting a workbook. Recognizable columns are mapped
 * automatically, and the confirmation helps avoid accidental registrations.
 */
export default function MemberImport({ workspace, disabled = false }) {
  const picker = useRef(null);
  const dialog = useRef(null);
  const job = useRef(null);
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState([]);
  const [directory, setDirectory] = useState([]);
  const [selected, setSelected] = useState(0);
  const [plan, setPlan] = useState([]);
  const [stage, setStage] = useState("idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [showIssues, setShowIssues] = useState(false);
  const busy = stage === "reading" || stage === "saving";
  const ready = plan.filter(row => !row.issue);
  const issues = plan.filter(row => row.issue);

  // Stop scheduling writes if the parish tab is unmounted or changes.
  useEffect(() => () => job.current?.abort(), [workspace.organizationId]);

  function reset() {
    job.current?.abort();
    setFileName(""); setSheets([]); setDirectory([]); setSelected(0);
    setPlan([]); setStage("idle"); setError(""); setResult(null); setShowIssues(false);
  }

  function close() {
    if (busy) return;
    dialog.current?.close();
    reset();
  }

  async function chooseFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !canImportMembers(workspace)) return;
    reset();
    const controller = new AbortController();
    job.current = controller;
    setFileName(file.name);
    setStage("reading");
    dialog.current?.showModal();
    try {
      const [parsed, members] = await Promise.all([
        readMemberFile(file), getImportDirectory(workspace),
      ]);
      if (controller.signal.aborted) return;
      const preview = planMemberImport(parsed[0].data, members);
      setDirectory(members); setSheets(parsed); setPlan(preview); setStage("preview");
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err.message || "The spreadsheet could not be read.");
        setStage("error");
      }
    }
  }

  function changeSheet(index) {
    setSelected(index);
    setError("");
    try { setPlan(planMemberImport(sheets[index].data, directory)); }
    catch (err) { setPlan([]); setError(err.message); }
  }

  async function confirm() {
    if (busy || !ready.length || !canImportMembers(workspace)) return;
    const controller = new AbortController();
    job.current = controller;
    setStage("saving"); setError("");
    const initial = { imported: 0, skipped: 0, failed: 0, remaining: ready.length };
    setResult(initial);
    try {
      const completion = await importMembers(workspace, ready, {
        signal: controller.signal,
        onProgress: progress => { if (!controller.signal.aborted) setResult(progress); },
      });
      if (!controller.signal.aborted) {
        setResult(completion); setStage("done");
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err.message || "The import could not start.");
        setStage("error");
      }
    }
  }

  if (!canImportMembers(workspace)) return null;
  return <>
    <input ref={picker} type="file" accept=".xlsx,.csv" className="hidden" onChange={chooseFile} aria-label="Choose member spreadsheet"/>
    <button type="button" disabled={disabled || busy} className={secondary}
      onClick={() => picker.current?.click()}><Upload size={16}/> Import members</button>
    <dialog ref={dialog} aria-labelledby="member-import-title"
      onCancel={event => { event.preventDefault(); close(); }}
      className="m-auto w-[min(94vw,720px)] max-h-[88dvh] rounded-2xl border border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/35">
      <div className="flex items-center justify-between gap-3 border-b border-border p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary"><FileSpreadsheet size={21}/></span>
          <div className="min-w-0"><h3 id="member-import-title" className="font-semibold text-lg">Import members</h3>
            <p className="truncate text-sm text-muted-foreground">{fileName || "Excel or CSV"}</p></div>
        </div>
        <button type="button" aria-label="Close import" disabled={busy} onClick={close}
          className="rounded-lg p-2 hover:bg-secondary disabled:opacity-40"><X size={20}/></button>
      </div>
      <div className="space-y-4 p-5">
        {stage === "reading" && <p role="status" className="py-6 text-sm text-muted-foreground">Reading your spreadsheet and checking the current directory…</p>}
        {error && <div role="alert" className="rounded-xl border border-destructive/20 bg-destructive-soft p-3 text-sm text-destructive"><AlertCircle size={16} className="mr-2 inline"/>{error}</div>}
        {stage === "preview" && <>
          {sheets.length > 1 && <label className="block text-sm font-medium">Members sheet
            <select value={selected} onChange={event => changeSheet(Number(event.target.value))}
              className="mt-2 w-full rounded-lg border border-input bg-background p-3 text-sm">
              {sheets.map((sheet, index) => <option key={index} value={index}>{sheet.sheet}</option>)}
            </select>
          </label>}
          <div className="grid grid-cols-3 gap-2">
            {[
              ["Rows found", plan.length, "bg-background"],
              ["Ready to import", ready.length, "bg-success-soft"],
              ["Not imported", issues.length, "bg-background"],
            ].map(([label, value, tone]) => <div key={label} className={tone + " rounded-xl border border-border p-3"}>
              <p className="text-xs text-muted-foreground">{label}</p><p className="financial-value mt-1 text-2xl">{value}</p>
            </div>)}
          </div>
          <p className="text-sm text-muted-foreground">New members will be marked active. Missing phone numbers and birthdates stay blank. Existing members will not be changed.</p>
          {ready.length > 0 && <div className="max-h-52 overflow-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-secondary"><tr><th className="p-2.5">Name</th><th className="p-2.5">Sex</th><th className="p-2.5">Phone</th></tr></thead>
              <tbody>{ready.slice(0, 15).map(row => <tr key={row.row} className="border-t border-border">
                <td className="p-2.5">{row.fullName}</td><td className="capitalize p-2.5">{row.sex}</td><td className="p-2.5 text-muted-foreground">{row.phoneNumber || "—"}</td>
              </tr>)}</tbody>
            </table>
            {ready.length > 15 && <p className="border-t border-border p-2 text-xs text-muted-foreground">Previewing 15 of {ready.length} members. All ready rows will be imported.</p>}
          </div>}
          {issues.length > 0 && <div className="rounded-xl border border-border p-3">
            <button type="button" className="text-sm font-medium text-primary" onClick={() => setShowIssues(value => !value)} aria-expanded={showIssues}>
              {showIssues ? "Hide" : "Review"} {issues.length} skipped {issues.length === 1 ? "row" : "rows"}
            </button>
            <p className="mt-1 text-xs text-muted-foreground">Correct these rows in the spreadsheet or register a different person with the same name manually.</p>
            {showIssues && <div className="mt-3 max-h-48 overflow-auto divide-y divide-border text-xs">
              {issues.map(row => <p className="py-2" key={row.row}><strong>Row {row.row}: {row.fullName || "(blank name)"}</strong> — {row.issue}</p>)}
            </div>}
          </div>}
          {!plan.length && <p className="text-sm text-muted-foreground">No member rows were found below the headings.</p>}
        </>}
        {stage === "saving" && <div role="status" className="space-y-3 py-5">
          <p className="font-medium">Importing your members…</p>
          <progress max={ready.length} value={ready.length - (result?.remaining ?? ready.length)} className="h-2 w-full accent-primary"/>
          <p className="text-sm text-muted-foreground">{result?.imported || 0} saved · {result?.remaining || 0} remaining. Keep this page open.</p>
        </div>}
        {stage === "done" && result && <div role="status" className="space-y-3 rounded-xl border border-border bg-background p-4">
          <div className="flex items-center gap-2 text-primary font-semibold"><CheckCircle2 size={20}/>{result.failed || result.remaining ? "Import partially completed" : "Import complete"}</div>
          <p className="text-2xl financial-value">{result.imported} {result.imported === 1 ? "member" : "members"} added</p>
          <p className="text-sm text-muted-foreground">{issues.length + result.skipped} skipped · {result.failed} unconfirmed · {result.remaining} not attempted.</p>
          {(result.failed || result.remaining) > 0 && <p className="text-sm">Select the same file again to retry. Confirmed members are skipped automatically.</p>}
        </div>}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-border p-4">
        <button type="button" disabled={busy} className={secondary} onClick={close}>{stage === "done" ? "Done" : "Cancel"}</button>
        {stage === "preview" && <button type="button" className={primary} disabled={!ready.length || !!error} onClick={confirm}>Import {ready.length} {ready.length === 1 ? "member" : "members"}</button>}
      </div>
    </dialog>
  </>;
}
