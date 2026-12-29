const {setGlobalOptions} = require("firebase-functions");
const {initializeApp} = require("firebase-admin/app");

initializeApp();
setGlobalOptions({maxInstances: 10});

// Organization management functions
const {
  createOrganization,
  updateOrganization,
  updateOrganizationStatus,
  updateOrganizationLogo,
} = require("./organizations");

// Invitation management functions
const {
  createInvitation,
  getInvitationLink,
  listInvitations,
  revokeInvitation,
  replaceInvitation,
  validateInvitationToken,
  acceptInvitation,
} = require("./invitations");

exports.createOrganization = createOrganization;
exports.updateOrganization = updateOrganization;
exports.updateOrganizationStatus = updateOrganizationStatus;
exports.updateOrganizationLogo = updateOrganizationLogo;
exports.createInvitation = createInvitation;
exports.getInvitationLink = getInvitationLink;
exports.listInvitations = listInvitations;
exports.revokeInvitation = revokeInvitation;
exports.replaceInvitation = replaceInvitation;
exports.validateInvitationToken = validateInvitationToken;
exports.acceptInvitation = acceptInvitation;

// Resolve branding without exposing parent organization documents.
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore} = require("firebase-admin/firestore");
exports.resolveWorkspaceLogo = onCall(async (request) => {
  if (!request.auth || request.auth.token.email_verified !== true) {
    throw new HttpsError("unauthenticated", "Verified account required.");
  }
  const db = getFirestore();
  const uid = request.auth.uid;
  const profile = (await db.collection("users").doc(uid).get()).data();
  if (!profile || profile.status !== "active" || profile.access !== true ||
      !["admin", "attendance", "data_entry"].includes(profile.role) ||
      profile.accessScope !== "own" ||
      !["viewer", "contributor"].includes(profile.accessLevel) ||
      !profile.membershipId || !profile.organizationId || !profile.tenantId) {
    throw new HttpsError("permission-denied", "Workspace access required.");
  }
  const membership = (await db.collection("memberships")
      .doc(profile.membershipId).get()).data();
  const membershipKeys = [
    "organizationId", "tenantId", "role", "accessLevel", "accessScope",
  ];
  if (!membership || membership.status !== "active" ||
      membership.userId !== uid ||
      membershipKeys.some((key) => membership[key] !== profile[key])) {
    throw new HttpsError("permission-denied", "Invalid membership.");
  }
  const tenant = (await db.collection("tenants")
      .doc(profile.tenantId).get()).data();
  let id = profile.organizationId;
  const visited = new Set();
  while (id && !visited.has(id) && visited.size < 20) {
    visited.add(id);
    const org = (await db.collection("organizations").doc(id).get()).data();
    if (!org || org.tenantId !== profile.tenantId || org.status !== "active" ||
        (visited.size === 1 && (!tenant || tenant.status !== "active" ||
        !["parish", "church", "branch"].includes(org.type)))) break;
    if (typeof org.logoUrl === "string" && org.logoUrl.trim()) {
      return {logoUrl: org.logoUrl, sourceName: org.name || "", sourceId: id};
    }
    id = org.parentId;
  }
  return {logoUrl: null, sourceName: null, sourceId: null};
});

exports.submitOfficerEntry = require("./submitOfficerEntry").submitOfficerEntry;

// Financial corrections must pass through the atomic server-side workflow.
exports.correctServiceRecord =
  require("./correctServiceRecord").correctServiceRecord;

// Record pledges and settle outstanding funds atomically.
exports.manageOutstandingFunds =
  require("./manageOutstandingFunds").manageOutstandingFunds;

// Correct ordinary income and expense postings with an immutable audit.
exports.correctFinancialTransaction =
require("./correctFinancialTransaction").correctFinancialTransaction;

exports.manageWalletTransfer =
  require("./manageWalletTransfer").manageWalletTransfer;

// Manages assessment configurations and preserves revision history.
exports.saveAssessmentConfiguration =
  require("./saveAssessmentConfiguration").saveAssessmentConfiguration;

// Automated assessment calculations and obligation generation.
const assessmentJobs = require("./generateAssessments");

exports.synchronizeAssessments =
  assessmentJobs.synchronizeAssessments;

exports.generateScheduledAssessments =
  assessmentJobs.generateScheduledAssessments;

// Recalculate assessments when income records change.
exports.markAssessmentIncomeChanged =
  require("./generateAssessments").markAssessmentIncomeChanged;

// Synchronize assessments when reporting periods change.
exports.markAssessmentReportingChanged =
  require("./generateAssessments").markAssessmentReportingChanged;

// Corrections to closed attendance require an immutable audit event.
exports.correctAttendance =
  require("./correctAttendance").correctAttendance;

// Historical balances affect comparative reports only.
exports.saveToDateBalances =
  require("./saveToDateBalances").saveToDateBalances;

// Configurable attendance breakdowns and session validation.
exports.manageAttendanceStructure =
  require("./manageAttendanceStructure").manageAttendanceStructure;
