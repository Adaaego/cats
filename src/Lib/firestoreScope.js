import { collection, doc } from "firebase/firestore";
import { db } from "../firebase/firebase.js";

// Keep collection names explicit so a typo cannot silently create an unintended
// collection or accidentally fall back to the old single-parish database.
export const WORKSPACE_COLLECTIONS = Object.freeze([
  "wallets",
  "wallet_transfers",
  "incomes",
  "expenses",
  "unified_ledger",
  "service-records",
  "budget-items",
  "account_categories",
  "account_items",
  "account_configuration",
  "assessment_configurations",
  "assessment_charges",
  "configurations",
  "outstanding_obligations",
  "obligation_payments",
  "outstanding_receivables",
  "receivable_receipts",
  "members",
  "attendanceRecords",
  "youth-members",
  "youth-rosters",
  // Both service record names are used by existing modules. Keep them
  // separate until the service review establishes their intended schema.
  "serviceRecords",
  "audit_logs",
]);

function requireDocumentId(value, label) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value !== value.trim() ||
    value.includes("/") ||
    value === "." ||
    value === ".."
  ) {
    throw new Error(`Invalid ${label}.`);
  }
  return value;
}

// Pass the current OrganizationProvider value, not an ID taken from a form.
// This is a client-side guard; Firestore rules must independently authorize
// every request. There is deliberately no fallback to legacy collections.
export function createWorkspaceScope(context) {
  if (!context?.authorized || context.workspaceType !== "operational") {
    throw new Error("An authorized operational workspace is required.");
  }
  const organizationId = requireDocumentId(
    context.organizationId,
    "organisation ID",
  );
  const tenantId = requireDocumentId(context.tenantId, "tenant ID");
  if (
    context.organization?.id !== organizationId ||
    context.organization?.tenantId !== tenantId ||
    context.organization?.status !== "active"
  ) {
    throw new Error("The organisation context is inconsistent.");
  }

  function collectionRef(name) {
    if (!WORKSPACE_COLLECTIONS.includes(name)) {
      throw new Error(`Unsupported workspace collection: ${name}`);
    }
    return collection(db, "organizations", organizationId, name);
  }

  return Object.freeze({
    organizationId,
    tenantId,
    collection: collectionRef,
    doc(name, id) {
      return doc(collectionRef(name), requireDocumentId(id, "record ID"));
    },
    // Firestore generates IDs for new records without writing anything yet.
    newDoc(name) {
      return doc(collectionRef(name));
    },
  });
}
