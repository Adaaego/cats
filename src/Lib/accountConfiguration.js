/**
 * Optional, denomination-neutral starter accounts and dependency checks.
 * No account is created until an administrator explicitly selects it.
 */
export const STARTER_ACCOUNTS = Object.freeze({
    income: [
      { category: "Giving", name: "General Offering" },
      { category: "Giving", name: "Tithes" },
      { category: "Giving", name: "Donations" },
      { category: "Other Income", name: "Fundraising Income" },
    ],
    expense: [
      { category: "Administration", name: "Office Supplies" },
      { category: "Administration", name: "Utilities" },
      { category: "Administration", name: "Bank Charges" },
      { category: "Maintenance", name: "Repairs and Maintenance" },
      { category: "Ministry and Welfare", name: "Welfare Expenses" },
      { category: "Ministry and Welfare", name: "Ministry Expenses" },
    ],
  });
  
  /** Find active settings that would be left pointing to unavailable accounts. */
  export function accountDependencies({ itemIds, categoryIds, forms, assessments }) {
    const items = new Set(itemIds);
    const categories = new Set(categoryIds);
    const links = [];
    for (const { name, fields } of forms) {
      for (const field of fields || []) {
        if (field.isActive && items.has(field.accountItemId)) {
          links.push({ section: "Collection Forms", name: `${name}: ${field.name}` });
        }
      }
    }
    for (const a of assessments) {
      if (a.status !== "active") continue;
      const selected = a.selectedIds || [];
      const affected = items.has(a.expenseAccountItemId) ||
        (a.basis === "categories" && selected.some(id => categories.has(id))) ||
        (["items", "all_except"].includes(a.basis) && selected.some(id => items.has(id)));
      if (affected) links.push({ section: "Assessments", name: a.name });
    }
    return [...new Map(links.map(link => [`${link.section}:${link.name}`, link])).values()];
  }
  