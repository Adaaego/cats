/**
 * Parish display conventions. Dates stored as yyyy-mm-dd remain calendar
 * dates; timestamps are shown in Ghana time. Never use these display strings
 * as Firestore values, sorting keys, or inputs to financial calculations.
 */
const parishZone = "Africa/Accra";
const fullDate = new Intl.DateTimeFormat("en-US", {
  timeZone: parishZone, weekday: "short", month: "short", day: "numeric", year: "numeric",
});
const clockTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: parishZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
const decimalMoney = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});

function asDate(value) {
  if (value == null || value === "") return null;
  try {
    if (typeof value?.toDate === "function") value = value.toDate();
    else if (typeof value?.seconds === "number") value = value.seconds * 1000;
    if (typeof value === "string") {
      // Reject browser-dependent date strings and impossible calendar dates.
      const match = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(value);
      if (!match) return null;
      const day = new Date(match[1] + "T00:00:00Z");
      if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== match[1]) return null;
      if (value === match[1]) return day;
      // Offset-less timestamps are interpreted as parish-local (UTC) time.
      if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) value += "Z";
    }
    if (!(value instanceof Date) && typeof value !== "string" && typeof value !== "number") return null;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
  } catch {
    return null;
  }
}

/** Format a calendar date or Timestamp, e.g. Sun, Dec 27, 2026. */
export function formatDisplayDate(value, missing = "—") {
  const date = asDate(value);
  return date ? fullDate.format(date) : missing;
}

/** Preserve recorded time, using Ghana time rather than the device timezone. */
export function formatDisplayTimestamp(value, missing = "—") {
  const date = asDate(value);
  return date ? fullDate.format(date) + " · " + clockTime.format(date) : missing;
}

function numeric(value) {
  if (value == null || (typeof value !== "number" && typeof value !== "string") || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** Numeric-only table cells when the table heading already specifies GHS. */
export function formatMoneyNumber(value) {
  const number = numeric(value);
  return number === null ? "—" : decimalMoney.format(number === 0 ? 0 : number);
}

/** Put the cedi symbol before the figure, including signed comparisons. */
export function formatCurrency(value, signed = false) {
  const number = numeric(value);
  if (number === null) return "—";
  const sign = number < 0 ? "−" : signed && number > 0 ? "+" : "";
  return sign + "GH₵ " + decimalMoney.format(Math.abs(number));
}
