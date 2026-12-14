export function validateBirthday(value = "") {
  if (!value) return "";
  const match = /^(\d{2})-(\d{2})(?:-(\d{4}))?$/.exec(value.trim());
  if (!match) throw new Error("Use DD-MM or DD-MM-YYYY for the birthday.");
  const [,d,m,y] = match;
  const year = Number(y || 2000);
  const date = new Date(year, Number(m)-1, Number(d));
  if (date.getFullYear() !== year || date.getMonth() !== Number(m)-1 || date.getDate() !== Number(d) || date > new Date()) throw new Error("Enter a valid birthday.");
  return value.trim();
}
