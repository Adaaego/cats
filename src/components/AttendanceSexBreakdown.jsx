export function AdultSexCountFields({ values, onChange, visitors = false, disabled = false }) {
  const labels = [
    ["male", visitors ? "Male visitors" : "Male adults"],
    ["female", visitors ? "Female visitors" : "Female adults"],
    // Keep a previously recorded nonzero value editable without asking for
    // an unclassified headcount on new services. The stored key stays intact.
    ...(Number(values?.unclassified) > 0 ? [["unclassified", visitors ? "Visitors — sex not recorded" : "Adults — sex not recorded"]] : []),
  ];
  return <div className="space-y-2.5">
    <div className={`grid grid-cols-1 gap-3 ${labels.length > 2 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
      {labels.map(([key, label]) => <label key={key} className="min-w-0 space-y-1.5 text-sm font-medium">
        <span className="block">{label}</span>
        <input type="number" min="0" max="100000" step="1" inputMode="numeric" disabled={disabled} value={values?.[key] ?? ""} placeholder="0" onChange={e => onChange(key, e.target.value)} className="w-full min-w-0 rounded-lg border border-border bg-input px-3 py-2.5 text-sm font-normal tabular-nums disabled:opacity-60" />
      </label>)}
    </div>
    <p className="text-xs text-muted-foreground">Leave unused counts blank.</p>
  </div>;
}

// This summary uses the session snapshot, never today's member directory.
export function AdultSexBreakdown({ breakdown, showMembers = false }) {
  if (!breakdown) return null;
  const rows = [
    { label: "Male adults", total: breakdown.male, member: breakdown.maleMembers, visitors: breakdown.visitors.male },
    { label: "Female adults", total: breakdown.female, member: breakdown.femaleMembers, visitors: breakdown.visitors.female },
    ...(breakdown.unclassified > 0 ? [{ label: "Sex not recorded", total: breakdown.unclassified, member: breakdown.unclassifiedMembers, visitors: breakdown.visitors.unclassified }] : []),
  ];
  return <div className="space-y-3">
    <div><h4 className="text-sm font-semibold">Adult attendance breakdown</h4><p className="mt-1 text-xs text-muted-foreground">Included in the adult total, not added separately.</p></div>
    <dl className={`grid grid-cols-1 gap-2 ${rows.length > 2 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
      {rows.map(row => <div key={row.label} className="rounded-lg border border-border bg-card p-3">
        <dt className="text-xs text-muted-foreground">{row.label}</dt>
        <dd className="mt-1 text-xl font-semibold tabular-nums text-primary">{row.total}</dd>
        {showMembers && <div className="mt-1.5 text-xs text-muted-foreground">{row.member} marked · {row.visitors} visitors</div>}
      </div>)}
    </dl>
  </div>;
}
