import { formatMoneyNumber } from "./displayFormats";
// Shared column definitions keep the register, preview and exports consistent.
export const DEFAULT_COLUMNS = ['sunday-children', 'sunday-contributions', 'sunday-tithe'];
const legacy = {'sunday-children': 'childrenOffering', 'sunday-contributions': 'contributions', 'sunday-tithe': 'tithe'};
export const defaultOptions = DEFAULT_COLUMNS.map((id, i) => ({id, name: ["Children's Offering", 'Contributions', 'Tithe'][i]}));
export function resolveColumns(ids, options) {
  return ids.map(id => ({id, name: options.find(f => f.id === id)?.name || defaultOptions.find(f => f.id === id)?.name || id}));
}
/** Snapshot values are authoritative, including zero. Never fall back to legacy
 * aggregates for a missing snapshot field: it may have been archived. */
export function collectionValue(record, id) {
  if (Array.isArray(record.collections)) {
    // Older snapshots may carry fieldId instead of collectionFieldId.
    // Match the saved identity, never the label or the income account:
    // separate collections can legitimately share a single account.
    const field = record.collections.find(f => id === 'offering'
      ? f.semanticKey === 'offering'
      : (f.collectionFieldId || f.fieldId) === id);
    return field?.amount ?? null;
  }
  if (id === 'offering') return record.offering ?? null;
  if (record.serviceType !== 'sunday') return null;
  return legacy[id] ? record[legacy[id]] ?? null : null;
}
export const displayCollection = (record, id) => { const value = collectionValue(record, id); return value == null ? '—' : formatMoneyNumber(value); };
export const historyHeaders = columns => ['Date', 'Service Type', 'Adults', 'Children', 'Offering', ...columns.map(c => c.name), 'Total Attendance', 'Total Sum'];
