/* eslint-disable require-jsdoc, max-len, object-curly-spacing, indent, operator-linebreak */
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");
const {createHash} = require("node:crypto");

const BASES = ["all_income", "categories", "items", "all_except"];
const FREQUENCIES = ["weekly", "monthly", "quarterly", "annually"];
const fail = (message) => {
  throw new HttpsError("invalid-argument", message);
};
const conflict = (message) => {
  throw new HttpsError("failed-precondition", message);
};
const deny = () => {
  throw new HttpsError("permission-denied", "Administrator contributor access required.");
};

function id(value) {
  if (typeof value !== "string" || !value || value.length > 200 ||
      value.trim() !== value || value.includes("/") || [".", ".."].includes(value)) {
    fail("Invalid assessment reference.");
  }
  return value;
}

function requiredText(value, label, max) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    fail(`Enter ${label} (maximum ${max} characters).`);
  }
  return value.trim();
}

function dateValue(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    fail("Choose a valid effective date.");
  }
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value) {
    fail("Choose a valid effective date.");
  }
  return value;
}

function normalizedName(value) {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

// Persist percentages as integer basis points (35% = 3500). No rounded
// money or assessment charges are produced by this configuration callable.
function configurationInput(data) {
  if (!BASES.includes(data.basis) || !FREQUENCIES.includes(data.frequency)) {
    fail("Select a calculation basis and frequency.");
  }
  if (!Number.isInteger(data.rateBps) || data.rateBps < 1 || data.rateBps > 10000) {
    fail("Enter an assessment rate between 0.01% and 100%.");
  }
  if (!Array.isArray(data.selectedIds) || data.selectedIds.length > 500) {
    fail("Select valid income accounts.");
  }
  const selectedIds = data.selectedIds.map(id).sort();
  if (new Set(selectedIds).size !== selectedIds.length ||
      (data.basis === "all_income" ? selectedIds.length !== 0 : selectedIds.length === 0)) {
    fail("Choose the income accounts for this calculation basis.");
  }
  if (data.frequency === "weekly" && ![0, 1].includes(data.weekStartsOn)) {
    fail("Choose the first day of the assessment week.");
  }
  return {
    name: requiredText(data.name, "an assessment name", 100),
    rateBps: data.rateBps,
    basis: data.basis,
    selectedIds,
    frequency: data.frequency,
    weekStartsOn: data.frequency === "weekly" ? data.weekStartsOn : null,
    expenseAccountItemId: id(data.expenseAccountItemId),
  };
}

/**
 * Validates parish membership and administrator permissions before
 * allowing assessment configurations to be saved.
 *
 * @param {Object} tx Firestore transaction.
 * @param {Object} db Firestore database instance.
 * @param {Object} request Authenticated callable request.
 * @param {string} organizationId Parish organization ID.
 * @return {Promise<Object>} Authorized parish and recorder details.
 */
async function authorize(tx, db, request, organizationId) {
  if (!request.auth || request.auth.token.email_verified !== true) deny();
  const uid = request.auth.uid;
  const profile = (await tx.get(db.collection("users").doc(uid))).data();
  if (!profile || profile.access !== true || profile.status !== "active" ||
      profile.role !== "admin" || profile.accessLevel !== "contributor" ||
      profile.accessScope !== "own" || profile.organizationId !== organizationId ||
      !profile.membershipId || !profile.tenantId) deny();

  const org = db.collection("organizations").doc(organizationId);
  const [member, tenant, organization] = await Promise.all([
    tx.get(db.collection("memberships").doc(id(profile.membershipId))),
    tx.get(db.collection("tenants").doc(id(profile.tenantId))),
    tx.get(org),
  ]);
  const m = member.data();
  const o = organization.data();
  if (!m || m.userId !== uid || m.status !== "active" ||
      ["organizationId", "tenantId", "role", "accessLevel", "accessScope"]
          .some((key) => m[key] !== profile[key]) ||
      tenant.data()?.status !== "active" || !o || o.status !== "active" ||
      o.tenantId !== profile.tenantId ||
      !["parish", "church", "branch"].includes(o.type)) deny();
  const actor = String(profile.displayName || request.auth.token.name ||
    request.auth.token.email || uid).slice(0, 200);
  return {org, uid, actor};
}

async function accountSnapshot(tx, org, settings) {
  const [categoryDocs, itemDocs] = await Promise.all([
    tx.get(org.collection("account_categories")),
    tx.get(org.collection("account_items")),
  ]);
  const categories = categoryDocs.docs.map((row) => ({...row.data(), id: row.id}));
  const items = itemDocs.docs.map((row) => ({...row.data(), id: row.id}));
  const activeCategory = (categoryId, type) => categories.find((row) =>
    row.id === categoryId && row.isActive === true && row.type === type);
  const incomeCategories = categories.filter((row) => row.isActive === true && row.type === "income");
  const incomeItems = items.filter((row) => row.isActive === true && row.type === "income" &&
    activeCategory(row.categoryId, "income"));
  const candidates = settings.basis === "categories" ? incomeCategories : incomeItems;
  const selected = settings.selectedIds.map((selectedId) => {
    const row = candidates.find((account) => account.id === selectedId);
    if (!row) fail("A selected income account is missing or archived. Review your selection.");
    return {id: row.id, name: row.name};
  });
  const eligible = incomeItems.filter((row) => {
    if (settings.basis === "all_income") return true;
    if (settings.basis === "categories") return settings.selectedIds.includes(row.categoryId);
    if (settings.basis === "items") return settings.selectedIds.includes(row.id);
    return !settings.selectedIds.includes(row.id);
  });
  if (eligible.length === 0) fail("Choose a calculation basis that includes at least one active income item.");

  const expense = items.find((row) => row.id === settings.expenseAccountItemId &&
    row.type === "expense" && row.isActive === true);
  const category = expense && activeCategory(expense.categoryId, "expense");
  if (!expense || !category) fail("Select an active expense account for assessment charges.");

  // Keep both stable IDs and labels as they were at setup time. Category
  // rules and all-income rules are dynamic predicates, not frozen item lists.
  return {
    selectedAccounts: selected,
    expenseAccount: {
      accountItemId: expense.id,
      categoryId: category.id,
      name: expense.name,
      categoryName: category.name,
      code: expense.code,
    },
  };
}

function retainedSettings(old) {
  // Pausing must remain possible even if a referenced account was archived.
  // The existing configuration is preserved; reactivation validates it again.
  const {name, rateBps, basis, selectedIds, frequency, weekStartsOn,
    expenseAccountItemId, expenseAccount, selectedAccounts} = old;
  return {name, rateBps, basis, selectedIds, frequency, weekStartsOn,
    expenseAccountItemId, expenseAccount, selectedAccounts};
}

exports.saveAssessmentConfiguration = onCall(async (request) => {
  const data = request.data || {};
  const organizationId = id(data.organizationId);
  const assessmentId = id(data.assessmentId);
  const operationId = id(data.operationId);
  const expectedRevision = data.expectedRevision;
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 ||
      expectedRevision >= 100000) fail("Invalid configuration revision.");
  const status = data.status;
  if (!["active", "inactive"].includes(status) || (!expectedRevision && status === "inactive")) {
    fail("Invalid assessment status.");
  }
  const effectiveFrom = dateValue(data.effectiveFrom);
  const reason = expectedRevision ? requiredText(data.reason, "a reason for the change", 250) : "";
  const settings = status === "active" ? configurationInput(data) : null;
  const fingerprint = createHash("sha256").update(JSON.stringify({
    assessmentId, expectedRevision, status, effectiveFrom, reason, settings,
  })).digest("hex");
  // Use UTC calendar dates for the Ghana workspace. No device clock is
  // trusted for choosing past/future effective dates.
  const today = new Date().toISOString().slice(0, 10);
  const db = getFirestore();
  return db.runTransaction(async (tx) => {
    const {org, uid, actor} = await authorize(tx, db, request, organizationId);
    const collection = org.collection("assessment_configurations");
    const ref = collection.doc(assessmentId);
    const nextRevision = expectedRevision + 1;
    const revisionRef = ref.collection("revisions").doc(String(nextRevision));
    const [head, prior] = await Promise.all([tx.get(ref), tx.get(revisionRef)]);
    const old = head.data();
    const existing = prior.data();

    // Retries after a network interruption cannot create a second revision.
    // Even an idempotent retry must still pass authorization.
    if (existing && existing.operationId === operationId &&
        existing.fingerprint === fingerprint && existing.changedByUid === uid) {
      return {id: assessmentId, revision: nextRevision, effectiveFrom};
    }
    if (existing || (old ? old.revision !== expectedRevision : expectedRevision !== 0)) {
      conflict("The assessment changed in another session. Reload its settings.");
    }
    if (old && old.effectiveFrom > today) {
      if (effectiveFrom !== old.effectiveFrom) {
        conflict("Edit the scheduled revision using its existing effective date.");
      }
    } else if (effectiveFrom < today || (old && effectiveFrom <= today)) {
      fail(old ? "Changes must start on a future date." : "The assessment cannot start before today.");
    }

    const configuration = status === "inactive" ? retainedSettings(old) : {
      ...settings,
      ...await accountSnapshot(tx, org, settings),
    };

    // Duplicate names are easy to mistake for duplicate charges. The query
    // is read in the transaction so concurrent setup cannot claim a name.
    const others = await tx.get(collection);
    if (others.docs.some((row) => row.id !== assessmentId &&
      normalizedName(row.data().name) === normalizedName(configuration.name))) {
      conflict("An assessment with this name already exists. Edit the existing assessment instead.");
    }

    const previousEffectiveRevision = old ?
      (old.effectiveFrom <= today ? old.revision : old.previousEffectiveRevision ?? null) : null;
    const timestamp = FieldValue.serverTimestamp();
    const revision = {
      schemaVersion: 1,
      assessmentId,
      revision: nextRevision,
      ...configuration,
      status,
      effectiveFrom,
      reason,
      previousEffectiveRevision,
      changedByUid: uid,
      changedBy: actor,
      changedAt: timestamp,
    };

    // Save the latest revision and its immutable history atomically. Nothing
    // touches ledger entries, obligations, wallets or existing assessments.
    tx.create(revisionRef, {...revision, operationId, fingerprint});
    tx.set(ref, {...revision, createdAt: old?.createdAt || timestamp});
    return {id: assessmentId, revision: nextRevision, effectiveFrom};
  });
});
