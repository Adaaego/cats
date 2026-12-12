import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase/firebase";

const createInvitationCallable = httpsCallable(
  functions,
  "createInvitation"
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