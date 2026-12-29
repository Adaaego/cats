// Shared attendance calculation. Keep this module identical in the browser
// and Cloud Functions so an entered breakdown cannot disagree with reports.
const MODES = ["total", "sex", "age", "ageSex"];
const SEXES = ["male", "female", "unclassified"];
const SEX_LABELS = ["Male", "Female", "Sex not recorded"];
const usesAge = (mode) => mode === "age" || mode === "ageSex";
const usesSex = (mode) => mode === "sex" || mode === "ageSex";
const validCount = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 100000;
const fail = (message) => {
  throw new Error(message);
};
const MAX_CELLS = 180;
const defaultBands = (childAge = 15) => [
  {kind: "below", from: childAge, to: null},
  {kind: "between", from: childAge, to: Math.max(35, childAge)},
  {kind: "above", from: Math.max(35, childAge), to: null},
];
const defaultPlan = (config = {}) => ({
  childAge: 15, mode: config.sexBreakdownEnabled ? "sex" : "total",
  bands: defaultBands(),
  categories: (config.fields || []).map((f) => ({
    ...f, mode: "total", bands: [],
  })),
});

// Convert inclusive ranges to a canonical interval. Above 35 starts at 36;
// Below 15 ends at 14. Bounds never depend on the current year.
const interval = (band) => [
  band.kind === "below" ? 0 : band.kind === "above" ? band.from + 1 : band.from,
  band.kind === "below" ? band.from - 1 : band.kind === "above" ? 150 : band.to,
];
const bandLabel = (band) => band.kind === "below" ? `Below ${band.from}` :
  band.kind === "above" ? `Above ${band.from}` : `${band.from}–${band.to}`;

const normalizeBands = (raw, childAge = null) => {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 12) {
    fail("Choose between 1 and 12 age groups.");
  }
  const bands = raw.map((b) => {
    if (!b || !["below", "between", "above"].includes(b.kind) ||
        !Number.isInteger(b.from) || b.from < 0 || b.from > 150 ||
        (b.kind === "between" && (!Number.isInteger(b.to) ||
          b.to < b.from || b.to > 150))) {
      fail("Enter valid whole-number ages between 0 and 150.");
    }
    const band = {kind: b.kind, from: b.from,
      to: b.kind === "between" ? b.to : null};
    const [lo, hi] = interval(band);
    if (lo > hi) fail("An age group cannot be empty.");
    if (childAge !== null && lo < childAge && hi >= childAge) {
      fail(`Separate children below ${childAge} from older attendees.`);
    }
    return band;
  }).sort((a, b) => interval(a)[0] - interval(b)[0]);
  let end = -1;
  for (const band of bands) {
    const [lo, hi] = interval(band);
    if (lo <= end) fail("Age groups must not overlap.");
    if (childAge !== null && lo !== end + 1) {
      fail("Attendance age groups must cover every age without gaps.");
    }
    end = hi;
  }
  if (childAge !== null && end !== 150) {
    fail("Add an age group for the remaining older attendees.");
  }
  return bands;
};

const validatePlan = (raw) => {
  if (!raw || !MODES.includes(raw.mode) || !Number.isInteger(raw.childAge) ||
      raw.childAge < 1 || raw.childAge > 30 ||
      !Array.isArray(raw.categories)) {
    fail("Choose a valid attendance breakdown and child age (1–30).");
  }
  // Additional categories are optional. Bound the actual stored count fields,
  // not the number of named categories, to keep the snapshot manageable.
  if (raw.categories.length > MAX_CELLS) {
    fail("This configuration supports up to 180 recorded count fields.");
  }
  const names = new Set(["adults", "children", "total", "total attendance",
    "number of adults", "number of children"]);
  const ids = new Set();
  const categories = raw.categories.map((c) => {
    const name = typeof c?.name === "string" ? c.name.trim() : "";
    const key = name.toLowerCase().replace(/\s+/g, " ");
    if (!name || name.length > 80 || typeof c.id !== "string" ||
        !/^[a-zA-Z0-9_-]{1,80}$/.test(c.id) ||
        !MODES.includes(c.mode) || ids.has(c.id) || names.has(key) ||
        c.id.startsWith("core_") || c.id.startsWith("extra_")) {
      fail("Use a different name for each additional count.");
    }
    ids.add(c.id);
    names.add(key);
    return {id: c.id, name, mode: c.mode,
      bands: usesAge(c.mode) ? normalizeBands(c.bands) : []};
  });
  const plan = {childAge: raw.childAge, mode: raw.mode,
    bands: usesAge(raw.mode) ? normalizeBands(raw.bands, raw.childAge) : [],
    categories};
  if (planFields(plan).length > MAX_CELLS) {
    fail("Choose fewer breakdown fields (maximum 180 counts).");
  }
  return plan;
};

// Stable identities preserve analytics across configuration revisions. Age
// ranges get a different identity when their boundaries change.
const planSections = (plan) => {
  if (!plan) return [];
  const sections = [];
  if (usesAge(plan.mode)) {
    sections.push({id: "age", name: "Attendance by age", core: true,
      rows: plan.bands.map((band) => {
        const [lo, hi] = interval(band);
        return {id: `core_age_${lo}_${hi}`, label: bandLabel(band),
          child: hi < plan.childAge};
      }), sex: usesSex(plan.mode)});
  } else if (usesSex(plan.mode)) {
    sections.push({id: "children", name: "Children by sex", core: true,
      rows: [{id: "core_children", label: "Children", child: true}],
      sex: true});
  }
  for (const category of plan.categories) {
    let rows = [{id: category.id, label: category.name}];
    if (usesAge(category.mode)) {
      rows = category.bands.map((band) => {
        const [lo, hi] = interval(band);
        return {id: `extra_${category.id}_${lo}_${hi}`,
          label: bandLabel(band)};
      });
      // Additional groups can cover only the ages the church cares about.
      // A remainder bucket prevents partial distributions implying a total.
      const covered = category.bands.reduce((n, band) => {
        const [lo, hi] = interval(band);
        return n + hi - lo + 1;
      }, 0);
      if (covered < 151) {
        rows.push({
          id: `extra_${category.id}_other`,
          label: "Other ages / age not recorded",
        });
      }
    } else if (usesSex(category.mode)) {
      rows = [{id: `extra_${category.id}`, label: category.name}];
    }
    sections.push({id: category.id, name: category.name, core: false,
      rows, sex: usesSex(category.mode)});
  }
  return sections.map((section) => ({...section,
    rows: section.rows.map((row) => ({...row,
      cells: (section.sex ? SEXES : ["total"]).map((sex, i) => ({
        id: section.sex ? `${row.id}_${sex}` : row.id,
        name: [section.core ? "" : section.name,
          row.label === section.name ? "" : row.label,
          section.sex ? SEX_LABELS[i] : ""].filter(Boolean).join(" · "),
        sex, label: section.sex ? SEX_LABELS[i] : "Count",
      })),
    })),
  }));
};
const planFields = (plan) => planSections(plan).flatMap((s) =>
  s.rows.flatMap((r) => r.cells.map(({id, name}) => ({id, name}))));
const sameFields = (a, b) => Array.isArray(a) && a.length === b.length &&
  b.every((f, i) => a[i]?.id === f.id && a[i]?.name === f.name);

// Draft values may be blank; zero is an actual headcount, and an untouched
// optional category is not recorded. Once any cell is entered, blank cells
// in that category represent zero (made explicit by the entry interface).
const normalizeValues = (plan, values) => {
  const fields = planFields(plan);
  if (!Array.isArray(values) || values.length !== fields.length ||
      values.some((n) => n !== null && !validCount(n))) {
    fail("Enter valid whole-number attendance counts.");
  }
  const result = [...values];
  let index = 0;
  for (const section of planSections(plan)) {
    const size = section.rows.reduce((n, row) => n + row.cells.length, 0);
    if (result.slice(index, index + size).some((n) => n !== null)) {
      for (let i = index; i < index + size; i++) result[i] ??= 0;
    }
    index += size;
  }
  return result;
};
const valueMap = (plan, values) => Object.fromEntries(planFields(plan)
    .map((f, i) => [f.id, values[i] ?? null]));
const sum = (values) => values.reduce((a, b) => a + (Number(b) || 0), 0);

// Derive standard totals without a second child headcount. With a roster,
// the marked adult members plus visitors remain the authoritative adult count.
const describeCounts = (plan, draft) => {
  let adults = 0;
  let children = 0;
  let adultEntered = false;
  let childEntered = false;
  const adultSex = {male: 0, female: 0, unclassified: 0};
  const childSex = {male: 0, female: 0, unclassified: 0};
  const sections = planSections(plan).map((s) => {
    const rows = s.rows.map((row) => {
      const values = row.cells.map((c) => draft[c.id]);
      const entered = values.some((n) =>
        n !== null && n !== undefined && n !== "");
      const total = sum(values);
      if (s.core) {
        if (row.child) {
          children += total;
          childEntered ||= entered;
        } else {
          adults += total;
          adultEntered ||= entered;
        }
        if (s.sex) {
          row.cells.forEach((c, i) => {
            const target = row.child ? childSex : adultSex;
            target[c.sex] += Number(values[i]) || 0;
          });
        }
      }
      return {...row, total: entered ? total : null,
        values: values.map((n) => n == null || n === "" ? null : Number(n))};
    });
    const hasValues = rows.some((r) => r.total !== null);
    return {...s, rows,
      total: hasValues ? sum(rows.map((r) => r.total)) : null};
  });
  const coreEntered = adultEntered || childEntered;
  return {adults, children, adultSex, childSex, sections,
    adultEntered, childEntered, coreEntered};
};

// Validate a finalized record against its own saved configuration, not the
// parish's current settings. Additional categories can overlap one another.
const validateFinal = (session) => {
  if (!session.attendancePlan) return;
  const plan = validatePlan(session.attendancePlan);
  const fields = planFields(plan);
  if (!sameFields(session.attendanceFields, fields)) {
    fail("Attendance fields do not match the saved configuration.");
  }
  const counts = normalizeValues(plan, session.attendanceCounts);
  const d = describeCounts(plan, valueMap(plan, counts));
  const adults = session.presentMemberIds.length + session.adultVisitorCount;
  const children = session.childrenCount;
  if (!validCount(adults) || !validCount(children)) {
    fail("Invalid attendance totals.");
  }
  if (usesAge(plan.mode) && (!d.coreEntered || d.adults !== adults ||
      d.children !== children)) {
    fail("Age-group counts must match the total adults and children present.");
  }
  if (usesSex(plan.mode) && (!d.coreEntered || d.children !== children)) {
    fail("Enter the children's breakdown, using zero if no children attended.");
  }
  if (plan.mode === "ageSex") {
    const b = session.adultSexBreakdown;
    if (!b) fail("Adult sex breakdown is missing.");
    const male = b.maleMemberIds.length + b.maleVisitors;
    const female = b.femaleMemberIds.length + b.femaleVisitors;
    if (d.adultSex.male !== male || d.adultSex.female !== female ||
        d.adultSex.unclassified !== adults - male - female) {
      fail("Adult age groups by sex must match the saved sex totals.");
    }
  }
  for (const s of d.sections.filter((s) => !s.core)) {
    if (s.total !== null && (s.total > adults + children ||
        !Number.isSafeInteger(s.total))) {
      fail(`${s.name} cannot exceed total attendance.`);
    }
  }
  return counts;
};

// In reports, each additional category has its own total. Child and age
// breakdowns are shown separately; they never increase total attendance.
const reportSections = (session) => session?.attendancePlan ?
  describeCounts(session.attendancePlan, valueMap(session.attendancePlan,
      session.attendanceCounts || [])).sections : [];

module.exports = {MODES, SEXES, SEX_LABELS, usesAge, usesSex, defaultBands,
  defaultPlan, interval, bandLabel, validatePlan, planSections, planFields,
  sameFields, normalizeValues, valueMap, describeCounts, validateFinal,
  reportSections, MAX_CELLS};
