const {setGlobalOptions} = require("firebase-functions");
const {initializeApp} = require("firebase-admin/app");

// Initialize Firebase Admin SDK

initializeApp();

// Global Cloud Function settings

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
} = require("./invitations");

// Export organization management functions

exports.createOrganization = createOrganization;
exports.updateOrganization = updateOrganization;
exports.updateOrganizationStatus = updateOrganizationStatus;
exports.updateOrganizationLogo = updateOrganizationLogo;


// Export invitation management functions
exports.createInvitation = createInvitation;
exports.getInvitationLink = getInvitationLink;
exports.listInvitations = listInvitations;
