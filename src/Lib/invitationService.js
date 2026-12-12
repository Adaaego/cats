import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase/firebase";

const createInvitationCallable = httpsCallable(
  functions,
  "createInvitation"
);

const getInvitationLinkCallable = httpsCallable(
  functions,
  "getInvitationLink"
);

const listInvitationsCallable = httpsCallable(
  functions,
  "listInvitations"
);

// Construct the registration URL using the current application domain.

export function buildInvitationUrl(token, registrationPath = "/invite") {
  if (typeof token !== "string" || !token.trim()) {
    throw new Error("A valid invitation token is required.");
  }

  const url = new URL(
    `${registrationPath}/${encodeURIComponent(token)}`,
    window.location.origin
  );

  return url.toString();
}

// Generate an invitation for an organisation user.

export async function createInvitation(values) {
  const { email, organizationId, role, accessLevel } = values;

  const result = await createInvitationCallable({
    email: email.trim().toLowerCase(),
    organizationId,
    role,
    accessLevel,
  });

  const { token, registrationPath, ...invitation } = result.data;

  return {
    ...invitation,
    invitationUrl: buildInvitationUrl(token, registrationPath),
  };
}

// Retrieve the original registration link for an active invitation.

export async function getInvitationLink(invitationId) {
  if (!invitationId) {
    throw new Error("An invitation ID is required.");
  }

  const result = await getInvitationLinkCallable({
    invitationId,
  });

  const { token, registrationPath, ...invitation } = result.data;

  return {
    ...invitation,
    invitationUrl: buildInvitationUrl(token, registrationPath),
  };
}

// Retrieve invitations across all organisations.

export async function getInvitations() {
  const result = await listInvitationsCallable({});

  return result.data.invitations ?? [];
}

// Retrieve invitations assigned directly to an organisation.

export async function getOrganizationInvitations(organizationId) {
  if (!organizationId) {
    throw new Error("An organisation ID is required.");
  }

  const result = await listInvitationsCallable({
    organizationId,
  });

  return result.data.invitations ?? [];
}

// Determine the effective status of an invitation.

export function getInvitationStatus(invitation) {
  switch (invitation.status) {
    case "accepted":
      return "used";

    case "revoked":
      return "revoked";

    case "expired":
      return "expired";

    case "pending": {
      const expiresAt = invitation.expiresAt;

      if (!Number.isFinite(expiresAt)) {
        return "unknown";
      }

      return expiresAt <= Date.now() ? "expired" : "active";
    }

    default:
      return "unknown";
  }
}

// Return a human-readable invitation status.

export function getInvitationStatusLabel(invitation) {
  const labels = {
    active: "Active",
    used: "Used",
    expired: "Expired",
    revoked: "Revoked",
    unknown: "Unknown",
  };

  return labels[getInvitationStatus(invitation)];
}

// Determine whether an invitation link can be recovered.

export function canRetrieveInvitationLink(invitation) {
  return (
    getInvitationStatus(invitation) === "active" &&
    invitation.linkRecoverable === true
  );
}