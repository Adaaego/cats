/** Historical opening totals are for comparative reports, not cash posting. */
import { dateKey } from "./reportingPeriods";

export const EMPTY_TO_DATE = Object.freeze({
  schemaVersion: 1, revision: 0, enabled: false,
  startDate: "", throughDate: "", balances: [],
});
export const MAX_BASELINE_CENTS = 1000000000000;
export const MAX_BASELINE_ITEMS = 500;
export const ghanaToday = () => new Date().toISOString().slice(0, 10);
export const validBaselineDate = value => typeof value === "string" &&
  value >= "1900-01-01" && dateKey(value) === value;
const isType = value => ["income", "expense"].includes(value);
const text = value => typeof value === "string" ? value.trim() : "";
const normalized = value => text(value).toLowerCase();

/** Reject an incomplete configuration rather than silently understate totals. */
export function validToDateSettings(value) {
  return value?.schemaVersion === 1 && Number.isSafeInteger(value.revision) &&
    value.revision > 0 && typeof value.enabled === "boolean" &&
    validBaselineDate(value.startDate) && validBaselineDate(value.throughDate) &&
    value.startDate <= value.throughDate && value.throughDate <= ghanaToday() &&
    Array.isArray(value.balances) && value.balances.length <= MAX_BASELINE_ITEMS &&
    value.balances.every(r => r && text(r.accountItemId) && text(r.name) &&
      text(r.code) && text(r.categoryId) && isType(r.type) &&
      Number.isSafeInteger(r.amountCents) && r.amountCents > 0 &&
      r.amountCents <= MAX_BASELINE_CENTS) &&
    new Set(value.balances.map(r => r.accountItemId)).size === value.balances.length;
}

/** Parse exact pesewas; an empty field means zero, not a missing transaction. */
export function parseBaselineAmount(input) {
  const value = String(input ?? "").trim();
  if (!value) return 0;
  if (!/^\d+(?:\.\d{0,2})?$/.test(value)) {
    throw new Error("Enter a nonnegative amount with at most two decimal places.");
  }
  const [whole, frac = ""] = value.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > MAX_BASELINE_CENTS) {
    throw new Error("Amount exceeds the supported historical balance limit.");
  }
  return cents;
}

/**
 * Build ordinary comparison columns independently of historical totals.
 * A stable item ID takes priority over a code or label. A legacy row with
 * no ID can match a unique code or (if absent) a unique name. Ambiguous or
 * retired identities are retained separately, never discarded or guessed.
 */
export function buildToDateComparative({ rows, accounts, settings, groups, end }) {
  if (!settings?.enabled || !validToDateSettings(settings) ||
      !validBaselineDate(end) || end < settings.throughDate) return null;
  const known = new Map();
  const keyFor = (type, id) => type + ":id:" + id;
  // Preserve archived and removed account identities associated with baselines.
  settings.balances.forEach(r => known.set(keyFor(r.type, r.accountItemId),
    { ...r, id: r.accountItemId }));
  accounts.forEach(r => {
    if (isType(r.type) && text(r.id)) {
      const key = keyFor(r.type, r.id);
      known.set(key, { ...r, historical: known.get(key) });
    }
  });
  const lookup = new Map();
  for (const [key, r] of known) {
    for (const [field, values] of [["code", [r.code, r.historical?.code]],
      ["name", [r.name, r.historical?.name]]]) {
      for (const value of new Set(values.map(normalized).filter(Boolean))) {
        const token = r.type + ":" + field + ":" + value;
        if (!lookup.has(token)) lookup.set(token, new Set());
        lookup.get(token).add(key);
      }
    }
  }
  const result = new Map();
  const unmatched = new Set();
  const width = groups.length + 1;
  const ensure = (key, identity, unresolved = false) => {
    if (!result.has(key)) result.set(key, {
      key, type: identity.type, name: text(identity.name) || "Unclassified",
      code: text(identity.code), unmatched: unresolved,
      cents: Array(width).fill(0), assessmentLabels: new Set(),
    });
    return result.get(key);
  };
  const resolve = row => {
    const id = text(row.accountItemId);
    const code = normalized(row.accountCode);
    const name = normalized(row.accountName || row.item);
    let key = id ? keyFor(row.type, id) : "";
    if (!id) {
      const match = lookup.get(row.type + (code ? ":code:" + code : ":name:" + name));
      if (match?.size === 1) key = [...match][0];
    }
    const account = known.get(key);
    if (account) return ensure(key, account);
    // Unknown explicit IDs are not assigned to a different item with a similar name.
    unmatched.add(row);
    key = key || row.type + ":legacy:" + JSON.stringify([code, name]);
    return ensure(key, { type: row.type, name: row.accountName || row.item, code }, true);
  };
  const add = (bucket, index, amount) => {
    const next = bucket.cents[index] + amount;
    if (!Number.isSafeInteger(next)) throw new Error("A cumulative total exceeds the supported amount.");
    bucket.cents[index] = next;
  };
  const addRow = (row, index) => {
    const bucket = resolve(row);
    add(bucket, index, Math.round(row.amount * 100));
    if (row.assessment) bucket.assessmentLabels.add(row.item);
  };
  // Historical totals seed only the final column. All actual period columns
  // use their existing date filters, including any pre-cutoff entries.
  settings.balances.forEach(r =>
    add(ensure(keyFor(r.type, r.accountItemId), known.get(keyFor(r.type, r.accountItemId))), width - 1, r.amountCents));
  groups.forEach((group, i) => group.forEach(row => addRow(row, i)));
  rows.forEach(row => {
    const day = dateKey(row.date);
    if (day > settings.throughDate && day <= end) addRow(row, width - 1);
  });
  const section = type => {
    const list = [...result.values()].filter(r => r.type === type)
      .sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
    const totals = Array(width).fill(0);
    for (const row of list) row.cents.forEach((amount, i) => {
      totals[i] += amount;
      if (!Number.isSafeInteger(totals[i])) throw new Error("A report total exceeds the supported amount.");
    });
    const names = new Map();
    list.forEach(r => names.set(normalized(r.name), (names.get(normalized(r.name)) || 0) + 1));
    return {
      rows: list.map(r => ({
        ...r, distinguish: names.get(normalized(r.name)) > 1 ? r.code || r.key.slice(r.type.length + 1) : "",
        values: r.cents.map(v => v / 100), assessmentLabels: [...r.assessmentLabels].sort(),
      })),
      totals: totals.map(v => v / 100),
    };
  };
  return { income: section("income"), expense: section("expense"), unmatchedCount: unmatched.size };
}
