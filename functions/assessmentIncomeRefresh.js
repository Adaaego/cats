/* eslint-disable require-jsdoc, max-len, object-curly-spacing, indent, operator-linebreak */
const {FieldValue} = require("firebase-admin/firestore");
const {clock} = require("./assessmentSchedule");

/**
 * Flag potentially closed assessment periods in the same atomic transaction
 * as the source income. Ordinary same-day receipts before cutoff need no
 * extra assessment writes or lookups. Dates come from validated server-side
 * records, including both dates when a receipt moves to another period.
 * @param {Object} tx Firestore transaction.
 * @param {Object} db Firestore database.
 * @param {string} organizationId Authorized parish ID.
 * @param {Array<string>} dates Affected source income dates.
 * @param {Date} asOf Accounting instant.
 * @return {boolean} Whether a recalculation was queued.
 */
function queueAssessmentIncome(tx, db, organizationId, dates, asOf = new Date()) {
  const {closedThrough} = clock(asOf);
  const affected = [...new Set(dates)].filter((date) =>
    typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= closedThrough);
  if (!affected.length) return false;
  tx.set(db.collection("assessment_dirty").doc(organizationId), {
    dates: FieldValue.arrayUnion(...affected),
    updatedAt: FieldValue.serverTimestamp(),
  }, {merge: true});
  return true;
}

/**
 * Run the existing calculation engine inside the original callable, after
 * its income transaction has committed. A failure must never make a
 * successful receipt or correction look unsaved. The durable queue stays
 * available to the next daily check or a manual refresh; no event retry.
 * @param {Object} db Firestore database.
 * @param {string} organizationId Authorized parish ID.
 * @param {Object} result Committed callable result.
 * @return {Promise<Object>} Original response and optional pending status.
 */
async function finishAssessmentIncome(db, organizationId, result) {
  const {assessmentQueued, ...response} = result;
  if (!assessmentQueued) return response;
  try {
    const {refreshPendingAssessments} = require("./generateAssessments");
    const refresh = await refreshPendingAssessments(db, organizationId);
    if (refresh.remainingChanges) return {...response, assessmentRefreshPending: true};
    return response;
  } catch (error) {
    console.error("Income saved; assessment refresh pending", organizationId, error.message);
    return {...response, assessmentRefreshPending: true};
  }
}

module.exports = {queueAssessmentIncome, finishAssessmentIncome};
