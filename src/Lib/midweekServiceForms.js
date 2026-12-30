import { serviceDay } from "./serviceDates";

/** A named service selects existing collection IDs, not new income accounts.
 * A null weekday denotes an event template usable on any calendar date. */
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const SERVICE_NUMBERS = ["1", "2", "3", "4", "5"];
export const MAX_SERVICE_FORMS = 40;

export function scheduledKind(weekday) {
  return weekday >= 1 && weekday <= 5 && weekday !== null ? "midweek" : "special";
}

export function availableServiceNumbers(forms, weekday, excludedId) {
  const occupied = new Set(forms.filter(form =>
    form.id !== excludedId && form.weekday === weekday).map(form => form.serviceNumber));
  return SERVICE_NUMBERS.filter(number => !occupied.has(number));
}

/** Validate the complete revision before saving; archived collection fields
 * cannot remain assigned. Service numbers identify the shared attendance
 * sessions on a date, so two recurring services cannot share a number. */
export function validateServiceForms(forms, fields) {
  if (!Array.isArray(forms) || !forms.length || forms.length > MAX_SERVICE_FORMS) {
    throw new Error("Add at least one named service or event form.");
  }
  const active = new Map(fields.filter(f => f.isActive).map(f => [f.id, f]));
  const ids = new Set(), slots = new Set(), names = new Set();
  return forms.map(form => {
    const name = typeof form.name === "string" ? form.name.trim() : "";
    const { id, weekday, serviceNumber, fieldIds } = form;
    if (typeof id !== "string" || !id || id.length > 200 || id.includes("/") ||
        ids.has(id) || !name || name.length > 100 ||
        !(weekday === null || Number.isInteger(weekday) && weekday >= 0 && weekday <= 6)) {
      throw new Error("Enter a valid, unique service form name and day.");
    }
    const nameKey = JSON.stringify([weekday, name.toLowerCase()]);
    if (names.has(nameKey)) throw new Error("Give forms on the same day different names.");
    ids.add(id); names.add(nameKey);
    if (weekday !== null) {
      const slot = JSON.stringify([weekday, serviceNumber]);
      if (!SERVICE_NUMBERS.includes(serviceNumber) || slots.has(slot)) {
        throw new Error("Choose a different service number for each service on the same day (up to five).");
      }
      slots.add(slot);
    }
    if (!Array.isArray(fieldIds) || !fieldIds.length || new Set(fieldIds).size !== fieldIds.length ||
        fieldIds.some(fieldId => !active.has(fieldId))) {
      throw new Error(`Select at least one active collection for "${name}".`);
    }
    const labels = fieldIds.map(fieldId => active.get(fieldId).name.trim().toLowerCase());
    if (new Set(labels).size !== labels.length) {
      throw new Error(`Collection names within "${name}" must be different.`);
    }
    // The shared field list controls display order for every named form.
    return { id, name, weekday, serviceNumber: weekday === null ? null : serviceNumber, fieldIds: [...fieldIds] };
  });
}

/** Match a calendar date without timezone drift. Do not pick arbitrarily when
 * multiple forms match; the recorder must explicitly select one. */
export function resolveServiceForm(config, { date, mode = "recurring", templateId = "" } = {}) {
  if (!config || !Object.hasOwn(config, "serviceForms")) return null;
  const forms = validateServiceForms(config.serviceForms, config.fields);
  const weekday = serviceDay(date);
  const recurring = forms.filter(form => weekday >= 0 && form.weekday === weekday)
    .sort((a,b) => Number(a.serviceNumber) - Number(b.serviceNumber));
  const events = forms.filter(form => form.weekday === null);
  const options = mode === "event" ? events : recurring;
  const selected = options.find(form => form.id === templateId) || (options.length === 1 ? options[0] : null);
  const fields = selected ? config.fields.filter(field => field.isActive && selected.fieldIds.includes(field.id)) : [];
  const eventNumbers = weekday < 0 ? [] : [0,6].includes(weekday)
    ? availableServiceNumbers(forms, weekday) : SERVICE_NUMBERS;
  return { recurring, events, options, selected, fields, eventNumbers };
}
