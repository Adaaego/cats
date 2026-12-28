// Assessment form vocabulary and preview helpers. Posting will use persisted
// revisions on the server, not this browser preview or today's account labels.
export const ASSESSMENT_BASES = [
  {id: "all_income", label: "All income", description: "Every recorded income item."},
  {id: "categories", label: "Selected income categories", description: "All items within the categories you select."},
  {id: "items", label: "Selected income items", description: "Only the individual items you select."},
  {id: "all_except", label: "All income except selected items", description: "All income items other than the ones you exclude."},
];

export const ASSESSMENT_FREQUENCIES = [
  {id: "weekly", label: "Weekly"},
  {id: "monthly", label: "Monthly"},
  {id: "quarterly", label: "Quarterly"},
  {id: "annually", label: "Annually"},
];

export const todayAssessmentDate = () => new Date().toISOString().slice(0, 10);
export const nextDate = date => {
  const value = new Date(date + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
};

// Legacy date helper retained for callers that need calendar boundaries.
// The server now determines assessment effective dates using the parish calendar.
export function nextAssessmentPeriod(date, frequency, weekStartsOn = 0) {
  const value = new Date(date + "T00:00:00Z");
  if (frequency === "weekly") {
    const offset = (weekStartsOn - value.getUTCDay() + 7) % 7 || 7;
    value.setUTCDate(value.getUTCDate() + offset);
  } else if (frequency === "monthly") {
    value.setUTCMonth(value.getUTCMonth() + 1, 1);
  } else if (frequency === "quarterly") {
    value.setUTCMonth(Math.floor(value.getUTCMonth() / 3) * 3 + 3, 1);
  } else {
    value.setUTCFullYear(value.getUTCFullYear() + 1, 0, 1);
  }
  return value.toISOString().slice(0, 10);
}

export function assessmentRateBps(value) {
  const text = String(value).trim();
  if (!/^(?:\d{1,3})(?:\.\d{1,2})?$/.test(text)) return null;
  const rate = Math.round(Number(text) * 100);
  return rate >= 1 && rate <= 10000 ? rate : null;
}

export const assessmentRateLabel = rateBps => (rateBps / 100).toLocaleString("en-GH", {maximumFractionDigits: 2}) + "%";
export const assessmentDateLabel = date => date ? new Date(date + "T00:00:00Z").toLocaleDateString("en-US", {weekday:"short",day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}) : "—";

// Account IDs, not labels, define inclusion. Archive status controls choices
// for future setup only. Historical transactions keep their saved references.
export function assessmentAccountOptions(accounts) {
  const categories = (accounts.categories || []).filter(category => category.isActive === true);
  const incomeCategories = categories.filter(category => category.type === "income");
  const incomeItems = (accounts.items || []).filter(item =>
    item.isActive === true && item.type === "income" &&
    incomeCategories.some(category => category.id === item.categoryId));
  const expenseItems = (accounts.items || []).filter(item =>
    item.isActive === true && item.type === "expense" &&
    categories.some(category => category.id === item.categoryId && category.type === "expense"));
  return {categories, incomeCategories, incomeItems, expenseItems};
}

export function matchesAssessmentBasis(item, basis, ids = []) {
  if (item.type !== "income") return false;
  if (basis === "all_income") return true;
  if (basis === "categories") return ids.includes(item.categoryId);
  if (basis === "items") return ids.includes(item.id);
  if (basis === "all_except") return !ids.includes(item.id);
  return false;
}

export const assessmentBasisLabel = basis => ASSESSMENT_BASES.find(option => option.id === basis)?.label || "Unknown basis";
export const assessmentFrequencyLabel = frequency => ASSESSMENT_FREQUENCIES.find(option => option.id === frequency)?.label || "Unknown frequency";

export function assessmentScheduleLabel(record, today = todayAssessmentDate()) {
  if (record.effectiveFrom > today) return record.status === "active" ? "Scheduled" : "Pause scheduled";
  return record.status === "active" ? "Active" : "Inactive";
}


// The frequency controls how often a charge is generated; this label
// describes the closing dates inherited from the parish reporting calendar.
export function assessmentCalendarLabel(frequency, calendar) {
  const weekdays = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  if (frequency === "weekly") {
    const start = calendar.weekStartsOn ?? 1;
    return weekdays[start] + " – " + weekdays[(start + 6) % 7];
  }
  const start = calendar.monthStartsOn ?? 1;
  if (start === 1) return "Calendar " + ({monthly:"month",quarterly:"quarter",annually:"year"}[frequency] || "period");
  const ordinal = n => n + (n >= 11 && n <= 13 ? "th" : ({1:"st",2:"nd",3:"rd"}[n % 10] || "th"));
  return "Reporting months: " + ordinal(start) + " – " + ordinal(start - 1);
}

// Superseded settings remain visible for audit, but never look like a
// second active schedule. Mirror the server's immutable timeline rules.
export function effectiveAssessmentRevisionIds(history) {
  const dates = new Map();
  for (const row of [...history].sort((a,b) => a.revision - b.revision)) {
    if (row.supersedesFuture) {
      for (const date of dates.keys()) {
        if (date >= (row.supersedesFrom ?? row.effectiveFrom)) dates.delete(date);
      }
    }
    dates.set(row.effectiveFrom, row.revision);
  }
  return new Set(dates.values());
}
