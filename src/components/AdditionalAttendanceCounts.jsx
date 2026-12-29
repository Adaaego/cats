import { describeCounts } from "../Lib/attendanceStructure";

// A group has its own total; these figures are never summed across groups.
function StructuredCounts({ plan, values, onChange, disabled, readOnly, originalValues }) {
  const sections = describeCounts(plan, values).sections;
  return <div className="space-y-4">
    {sections.map(section => <section key={section.id} className="overflow-hidden rounded-xl border border-border">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/40 px-4 py-3">
        <div><h4 className="text-sm font-semibold">{section.name}</h4><p className="mt-1 text-xs text-muted-foreground">{section.core ? "Included in total attendance" : "Already included in total attendance"}</p></div>
        <div className="text-right"><span className="block text-xs text-muted-foreground">Total</span><strong className="text-lg tabular-nums text-primary">{section.total ?? "—"}</strong></div>
      </header>
      <div className="divide-y divide-border">
        {section.rows.map(row => {
          // Preserve cell indices and the saved schema for historical records.
          // Only expose the legacy third field when it contains a real count.
          const visibleCells = row.cells.map((cell, i) => ({cell, i})).filter(({cell, i}) =>
            cell.sex !== "unclassified" || Number(row.values[i]) > 0 ||
            (!readOnly && Number(originalValues?.[cell.id]) > 0));
          return <div key={row.id} className="px-4 py-3">
          {(section.rows.length > 1 || section.core) && <div className="mb-3 flex items-center justify-between gap-2"><span className="text-sm font-medium">{row.label}{row.child && <span className="ml-2 text-xs font-normal text-muted-foreground">(children)</span>}</span>{section.sex && <span className="text-sm font-semibold tabular-nums">Total: {row.total ?? "—"}</span>}</div>}
          <div className={section.sex ? `grid grid-cols-2 gap-2 ${visibleCells.length > 2 ? "sm:grid-cols-3" : ""}` : "grid grid-cols-1 sm:max-w-[180px]"}>
            {visibleCells.map(({cell, i}) => <label key={cell.id} className="min-w-0 space-y-1 text-sm">
              <span className="block text-xs text-muted-foreground">{cell.label}</span>
              {readOnly ? <span className="block rounded-md bg-secondary/30 px-3 py-2.5 font-medium tabular-nums">{row.values[i] ?? "—"}</span> :
                <input type="number" min="0" max="100000" step="1" inputMode="numeric" aria-label={cell.name} className="w-full min-w-0 rounded-lg border border-border bg-input px-3 py-2.5 text-sm" disabled={disabled} value={values[cell.id] ?? ""} placeholder="—" onChange={e => onChange(cell.id, e.target.value)} />}
            </label>)}
          </div>
        </div>;})}
      </div>
    </section>)}
    {!readOnly && sections.length > 0 && <p className="text-xs text-muted-foreground">Leave an optional group blank if it was not recorded. Within a group you record, blank figures count as zero.</p>}
  </div>;
}

// The same fields are shown in both service forms and the shared attendance register.
export default function AdditionalAttendanceCounts({ fields, plan, values, onChange, disabled = false, readOnly = false, originalValues }) {
  if (plan) return <StructuredCounts plan={plan} values={values} onChange={onChange} disabled={disabled} readOnly={readOnly} originalValues={originalValues} />;
  if (!fields?.length) return null;
  return <div className="space-y-3 border-t border-border pt-4">
    <div><h4 className="text-sm font-semibold">Additional attendance counts</h4><p className="mt-1 text-xs text-muted-foreground">Recorded separately from total attendance.</p></div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {fields.map(field => <label key={field.id} className="space-y-1.5 text-sm">
        <span className="block font-medium">{field.name}</span>
        {readOnly ? <span className="block rounded-lg border border-border bg-secondary/40 px-3 py-2.5 tabular-nums">{values[field.id] ?? "—"}</span> :
          <input type="number" min="0" max="100000" step="1" inputMode="numeric" disabled={disabled} placeholder="Not recorded" value={values[field.id] ?? ""} onChange={e => onChange(field.id, e.target.value)} className="w-full min-w-0 rounded-lg border border-border bg-input px-3 py-2.5 text-sm text-foreground disabled:opacity-60" />}
      </label>)}
    </div>
  </div>;
}
