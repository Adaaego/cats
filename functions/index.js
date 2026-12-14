const {setGlobalOptions} = require("firebase-functions");
const {initializeApp} = require("firebase-admin/app");
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore} = require("firebase-admin/firestore");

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

// Resolve inherited branding without exposing parent organization documents.
exports.resolveWorkspaceLogo = onCall(async (request) => {
  if (!request.auth || request.auth.token.email_verified !== true) {
    throw new HttpsError("unauthenticated", "Verified account required.");
  }

  const db = getFirestore();
  const uid = request.auth.uid;
  const profile = (await db.collection("users").doc(uid).get()).data();

  // Confirm that the user has access to an active parish workspace.
  if (!profile || profile.status !== "active" || profile.access !== true ||
      profile.role !== "admin" || profile.accessScope !== "own" ||
      !["viewer", "contributor"].includes(profile.accessLevel) ||
      !profile.membershipId || !profile.organizationId || !profile.tenantId) {
    throw new HttpsError("permission-denied", "Workspace access required.");
  }

  // Verify that the membership matches the user's workspace assignment.
  const membership = (await db.collection("memberships")
      .doc(profile.membershipId).get()).data();

  const membershipKeys = [
    "organizationId",
    "tenantId",
    "role",
    "accessLevel",
    "accessScope",
  ];

  if (!membership || membership.status !== "active" ||
      membership.userId !== uid ||
      membershipKeys.some((key) => membership[key] !== profile[key])) {
    throw new HttpsError("permission-denied", "Invalid membership.");
  }

  const tenant = (await db.collection("tenants")
      .doc(profile.tenantId).get()).data();

  let id = profile.organizationId;

  // Prevent circular references when traversing the organization hierarchy.
  const visited = new Set();

  while (id && !visited.has(id) && visited.size < 20) {
    visited.add(id);

    const org = (await db.collection("organizations")
        .doc(id).get()).data();

    // Prevent logo inheritance across tenant boundaries.
    if (!org || org.tenantId !== profile.tenantId ||
        org.status !== "active") {
      break;
    }

    // Validate the starting organization before checking its parents.
    if (visited.size === 1 &&
        (!tenant || tenant.status !== "active" ||
        !["parish", "church", "branch"].includes(org.type))) {
      break;
    }

    // Return the nearest available logo in the organization hierarchy.
    if (typeof org.logoUrl === "string" && org.logoUrl.trim()) {
      return {
        logoUrl: org.logoUrl,
        sourceName: org.name || "",
        sourceId: id,
      };
    }

    id = org.parentId;
  }

  // Allow the frontend to display its default icon when no logo exists.
  return {
    logoUrl: null,
    sourceName: null,
    sourceId: null,
  };
});
