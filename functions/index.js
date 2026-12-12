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
