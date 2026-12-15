// Use calendar dates rather than the browser timezone when validating services.
export function serviceDay(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return -1;
  const parsed = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date ? -1 : parsed.getUTCDay();
}
export function validServiceDate(date, type) {
  const day = serviceDay(date);
  return day >= 0 && (type === "special" || (type === "sunday" && day === 0) || (type === "midweek" && day >= 1 && day <= 5));
}
export function defaultServiceType(date) {
  const day = serviceDay(date);
  return day === 0 ? "sunday" : day === 6 ? "special" : "midweek";
}
export function recentSunday() {
  const date = new Date();
  date.setDate(date.getDate() - date.getDay());
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}
