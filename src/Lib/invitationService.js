import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase/firebase";

const createInvitationCallable = httpsCallable(functions, "createInvitation");
const getInvitationLinkCallable = httpsCallable(functions, "getInvitationLink");
const listInvitationsCallable = httpsCallable(functions, "listInvitations");
const revokeInvitationCallable = httpsCallable(functions, "revokeInvitation");
const replaceInvitationCallable = httpsCallable(functions, "replaceInvitation");

const validateInvitationTokenCallable = httpsCallable(functions, "validateInvitationToken");

export function buildInvitationUrl(token, registrationPath = "/invite") {
  if (typeof token !== "string" || !token.trim()) {
    throw new Error("A valid invitation token is required.");
  }
  return new URL(`${registrationPath}/${encodeURIComponent(token)}`, window.location.origin).toString();
}

function withLink(data) {
  const { token, registrationPath, ...invitation } = data;
  return { ...invitation, invitationUrl: buildInvitationUrl(token, registrationPath) };
}

export async function createInvitation(values) {
  const { email, organizationId, role, accessLevel } = values;
  const result = await createInvitationCallable({ email: email.trim().toLowerCase(), organizationId, role, accessLevel });
  return withLink(result.data);
}

export async function getInvitationLink(invitationId) {
  if (!invitationId) throw new Error("An invitation ID is required.");
  return withLink((await getInvitationLinkCallable({ invitationId })).data);
}

export async function getInvitations() {
  return (await listInvitationsCallable({})).data.invitations ?? [];
}

export async function getOrganizationInvitations(organizationId) {
  if (!organizationId) throw new Error("An organisation ID is required.");
  return (await listInvitationsCallable({ organizationId })).data.invitations ?? [];
}

export function getInvitationStatus(invitation) {
  switch (invitation.status) {
    case "accepted": return "used";
    case "revoked": return "revoked";
    case "expired": return "expired";
    case "pending": {
      const expiresAt = invitation.expiresAt;
      if (!Number.isFinite(expiresAt)) return "unknown";
      return expiresAt <= Date.now() ? "expired" : "active";
    }
    default: return "unknown";
  }
}

export function getInvitationStatusLabel(invitation) {
  const labels = { active: "Active", used: "Used", expired: "Expired", revoked: "Revoked", unknown: "Unknown" };
  return labels[getInvitationStatus(invitation)];
}

export function canRetrieveInvitationLink(invitation) {
  return getInvitationStatus(invitation) === "active" && invitation.linkRecoverable === true;
}

export function canRevokeInvitation(invitation) {
  return invitation.isLatest === true && !invitation.replacedByInvitationId && getInvitationStatus(invitation) === "active";
}

export function canReplaceInvitation(invitation) {
  return invitation.isLatest === true && !invitation.replacedByInvitationId && ["active", "expired", "revoked"].includes(getInvitationStatus(invitation));
}

export async function revokeInvitation(invitationId) {
  if (!invitationId) throw new Error("An invitation ID is required.");
  return (await revokeInvitationCallable({ invitationId })).data;
}

export async function replaceInvitation(invitationId) {
  if (!invitationId) throw new Error("An invitation ID is required.");
  return withLink((await replaceInvitationCallable({ invitationId })).data);
}

export async function validateInvitationToken(token) {
  if (typeof token !== "string" || !token.trim()) {
    throw new Error("A valid invitation token is required.");
  }
  return (await validateInvitationTokenCallable({ token })).data;
}

const acceptInvitationCallable = httpsCallable(functions, "acceptInvitation");
export async function acceptInvitation(token, displayName) {
  return (await acceptInvitationCallable({ token, displayName })).data;
}
