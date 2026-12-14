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

// Keep the stored birthday format unchanged while presenting readable dates.
export const birthdayMonths = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function formatBirthday(value = "") {
  if (!value) return "";
  const [day, month, year] = value.split("-");
  const number = Number(day);
  const name = birthdayMonths[Number(month) - 1];
  if (!name || !number) return value;
  const suffix = number >= 11 && number <= 13 ? "th" :
    ({1: "st", 2: "nd", 3: "rd"}[number % 10] || "th");
  return `${number}${suffix} ${name}${year ? ` ${year}` : ""}`;
}
