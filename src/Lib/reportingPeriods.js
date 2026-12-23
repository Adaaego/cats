/** Parish reporting calendar. No posting or assessment calculations belong here. */
export const DEFAULT_REPORTING_PERIODS = Object.freeze({
    schemaVersion: 1, revision: 0, weekStartsOn: 1, monthStartsOn: 1,
  });
  export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  
  export function validReportingPeriods(value) {
    return value && value.schemaVersion === 1 &&
      Number.isInteger(value.revision) && value.revision >= 0 &&
      Number.isInteger(value.weekStartsOn) && value.weekStartsOn >= 0 && value.weekStartsOn <= 6 &&
      Number.isInteger(value.monthStartsOn) && value.monthStartsOn >= 1 && value.monthStartsOn <= 28;
  }
  
  // Date-only transaction values must never shift when converted to a timezone.
  export function dateKey(value) {
    if (typeof value === "string") {
      if (!/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value)) return "";
      const key = value.slice(0, 10);
      const date = new Date(key + "T00:00:00Z");
      return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key ? key : "";
    }
    const date = value?.toDate ? value.toDate() : value;
    if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return "";
    return [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
  }
  export const todayDate = (now = new Date()) => dateKey(now);
  export const localDate = key => new Date(key + "T00:00:00");
  const utcDate = key => new Date(key + "T00:00:00Z");
  const iso = date => date.toISOString().slice(0,10);
  
  export function addDays(value, days) {
    const key = dateKey(value);
    if (!key) return "";
    const date = utcDate(key);
    date.setUTCDate(date.getUTCDate()+days);
    return iso(date);
  }
  export function reportingWeek(value, settings = DEFAULT_REPORTING_PERIODS) {
    const key = dateKey(value);
    if (!key) return null;
    const start = addDays(key, -((utcDate(key).getUTCDay()-settings.weekStartsOn+7)%7));
    return { start, end: addDays(start,6) };
  }
  
  // A custom reporting month is named by its closing month. The 26th–25th
  // cycle means December begins November 26 and closes December 25.
  export function reportingMonth(year, monthIndex, settings = DEFAULT_REPORTING_PERIODS) {
    const day = settings.monthStartsOn;
    const start = iso(new Date(Date.UTC(year, monthIndex - (day === 1 ? 0 : 1), day)));
    const next = iso(new Date(Date.UTC(year, monthIndex + (day === 1 ? 1 : 0), day)));
    return {start, end: addDays(next,-1)};
  }
  export function reportingMonthForDate(value, settings = DEFAULT_REPORTING_PERIODS) {
    const key = dateKey(value);
    if (!key) return null;
    const date = utcDate(key);
    if (settings.monthStartsOn !== 1 && date.getUTCDate() >= settings.monthStartsOn) {
      date.setUTCDate(1);
      date.setUTCMonth(date.getUTCMonth()+1);
    }
    return {year: date.getUTCFullYear(), monthIndex: date.getUTCMonth()};
  }
  export function reportingMonths(year, monthIndex, count, settings = DEFAULT_REPORTING_PERIODS) {
    return {start: reportingMonth(year,monthIndex,settings).start,
      end: reportingMonth(year,monthIndex+count-1,settings).end};
  }
  export function throughToday(range, today = todayDate()) {
    return range && {start: range.start, end: range.end < today ? range.end : today};
  }
  export function containsDate(range, value) {
    const key = dateKey(value);
    return Boolean(key && range && key >= range.start && key <= range.end);
  }
  
  // Intersect calendar weeks with the report range. Adjacent months cannot
  // duplicate a service or an assessment charge that falls across a boundary.
  export function splitReportingWeeks(range, settings = DEFAULT_REPORTING_PERIODS) {
    const result = [];
    if (!range || range.start > range.end) return result;
    for (let date = range.start; date <= range.end;) {
      const week = reportingWeek(date,settings);
      const end = week.end < range.end ? week.end : range.end;
      result.push({start: date,end,weekStart: week.start,weekEnd: week.end});
      date = addDays(end,1);
    }
    return result;
  }
  const label = key => utcDate(key).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
  export function formatReportingRange(range) {
    if (!range) return "All time";
    if (range.start > range.end) return "Period has not started";
    return range.start === range.end ? label(range.start) : label(range.start) + " – " + label(range.end);
  }
  