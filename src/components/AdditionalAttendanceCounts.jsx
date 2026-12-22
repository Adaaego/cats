// The same fields are shown in both service forms and the shared attendance register.
export default function AdditionalAttendanceCounts({ fields, values, onChange, disabled = false, readOnly = false }) {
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
