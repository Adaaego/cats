const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, Timestamp, FieldValue} =
  require("firebase-admin/firestore");
const {randomBytes, createHash} = require("node:crypto");

const {
  INVITATION_CONFIG,
  INVITATION_STATUS,
  INVITABLE_ROLES,
  ALLOWED_ACCESS_LEVELS,
} = require("./config/invitationConfig.json");

const SUPER_ADMIN_UID = "pQM2hIy6yHg6Uok7jmE7It8hqAi1";

/**
 * Verifies the platform owner's identity and permissions.
 * @param {Object} request Firebase callable request.
 * @return {Promise<string>} Authorized platform owner UID.
 */
async function requirePlatformOwner(request) {
  const auth = request.auth;

  if (
    !auth ||
    auth.uid !== SUPER_ADMIN_UID ||
    auth.token.email_verified !== true
  ) {
    throw new HttpsError(
        "permission-denied",
        "Only the platform owner can create invitations.",
    );
  }

  const db = getFirestore();
  const snapshot = await db.collection("users").doc(auth.uid).get();
  const profile = snapshot.data();

  if (
    !snapshot.exists ||
    profile.role !== "platform_owner" ||
    profile.access !== true ||
    profile.status !== "active"
  ) {
    throw new HttpsError(
        "permission-denied",
        "Your account does not have permission to create invitations.",
    );
  }

  return auth.uid;
}

/**
 * Normalizes and validates invitation input.
 * @param {Object} data Invitation input data.
 * @return {Object} Validated invitation values.
 */
function validateInvitation(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new HttpsError(
        "invalid-argument",
        "Invalid invitation data.",
    );
  }

  const email = typeof data.email === "string" ?
    data.email.trim().toLowerCase() : "";

  const organizationId = typeof data.organizationId === "string" ?
    data.organizationId.trim() : "";

  const role = data.role;
  const accessLevel = data.accessLevel;

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new HttpsError(
        "invalid-argument",
        "Enter a valid email address.",
    );
  }

  if (
    !organizationId ||
    organizationId.includes("/") ||
    organizationId === "." ||
    organizationId === ".." ||
    Buffer.byteLength(organizationId, "utf8") > 1500
  ) {
    throw new HttpsError(
        "invalid-argument",
        "Select a valid organisation.",
    );
  }

  if (!INVITABLE_ROLES.includes(role)) {
    throw new HttpsError(
        "invalid-argument",
        "Select a valid organisation role.",
    );
  }

  if (!ALLOWED_ACCESS_LEVELS.includes(accessLevel)) {
    throw new HttpsError(
        "invalid-argument",
        "Select a valid access level.",
    );
  }

  return {
    email,
    organizationId,
    role,
    accessLevel,
  };
}

/**
 * Generates a cryptographically secure invitation token.
 * @return {string} Secure invitation token.
 */
function generateToken() {
  return randomBytes(
      INVITATION_CONFIG.tokenBytes,
  ).toString("base64url");
}

/**
 * Generates a SHA-256 hash of an invitation token.
 * @param {string} token Raw invitation token.
 * @return {string} Hashed invitation token.
 */
function hashToken(token) {
  return createHash("sha256")
      .update(token)
      .digest("hex");
}

/**
 * Calculates the invitation expiry date.
 * @return {Timestamp} Invitation expiry timestamp.
 */
function getExpiryDate() {
  const duration =
    INVITATION_CONFIG.expiryDays * 24 * 60 * 60 * 1000;

  return Timestamp.fromMillis(Date.now() + duration);
}

/**
 * Generates a deterministic invitation key. for the same organization
 * @param {string} email Recipient email address.
 * @param {string} organizationId Assigned organisation ID.
 * @return {string} Unique email and organisation key.
 */
function getInvitationKey(email, organizationId) {
  return createHash("sha256")
      .update(JSON.stringify([email, organizationId]))
      .digest("hex");
}

// Create a new organisation invitation.

const createInvitation = onCall(async (request) => {
  const createdBy = await requirePlatformOwner(request);
  const values = validateInvitation(request.data);

  const db = getFirestore();

  const token = generateToken();
  const tokenHash = hashToken(token);
  const expiresAt = getExpiryDate();

  const invitationKey = getInvitationKey(
      values.email,
      values.organizationId,
  );

  const invitationRef = db.collection("invitations").doc();

  const lockRef = db.collection("invitation_locks")
      .doc(invitationKey);

  const organizationRef = db.collection("organizations")
      .doc(values.organizationId);

  const ownerRef = db.collection("users").doc(createdBy);

  const result = await db.runTransaction(async (transaction) => {
    // Retrieve trusted organisation and account metadata.

    const ownerSnapshot = await transaction.get(ownerRef);
    const organizationSnapshot = await transaction.get(organizationRef);
    const lockSnapshot = await transaction.get(lockRef);

    const owner = ownerSnapshot.data();

    if (
      !ownerSnapshot.exists ||
      owner.role !== "platform_owner" ||
      owner.access !== true ||
      owner.status !== "active"
    ) {
      throw new HttpsError(
          "permission-denied",
          "Your account no longer has permission.",
      );
    }

    if (!organizationSnapshot.exists) {
      throw new HttpsError(
          "not-found",
          "The selected organisation does not exist.",
      );
    }

    const organization = organizationSnapshot.data();

    if (organization.status !== "active") {
      throw new HttpsError(
          "failed-precondition",
          "Invitations can only be created for active organisations.",
      );
    }

    if (
      typeof organization.tenantId !== "string" ||
      !organization.tenantId ||
      organization.tenantId.includes("/") ||
      organization.tenantId === "." ||
      organization.tenantId === ".." ||
      !Array.isArray(organization.ancestorIds)
    ) {
      throw new HttpsError(
          "failed-precondition",
          "The organisation hierarchy is incomplete.",
      );
    }

    const tenantRef = db.collection("tenants")
        .doc(organization.tenantId);

    const tenantSnapshot = await transaction.get(tenantRef);

    if (
      !tenantSnapshot.exists ||
      tenantSnapshot.data().status !== "active"
    ) {
      throw new HttpsError(
          "failed-precondition",
          "The organisation's tenant is unavailable or inactive.",
      );
    }

    // Check whether a pending invitation already exists.

    let previousInvitationRef = null;
    let previousInvitation = null;

    if (lockSnapshot.exists) {
      const lock = lockSnapshot.data();

      if (lock.invitationId) {
        previousInvitationRef = db.collection("invitations")
            .doc(lock.invitationId);

        const previousSnapshot = await transaction.get(
            previousInvitationRef,
        );

        if (previousSnapshot.exists) {
          previousInvitation = previousSnapshot.data();
        }
      }
    }

    if (
      previousInvitation &&
      previousInvitation.status === INVITATION_STATUS.PENDING
    ) {
      const previousExpiry =
        previousInvitation.expiresAt?.toMillis?.() ?? 0;

      if (previousExpiry > Date.now()) {
        throw new HttpsError(
            "already-exists",
            "A pending invitation already exists for this user.",
        );
      }

      // Mark the previous invitation as expired.

      transaction.update(previousInvitationRef, {
        status: INVITATION_STATUS.EXPIRED,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    // Create the invitation using server-side metadata.

    transaction.create(invitationRef, {
      email: values.email,

      tenantId: organization.tenantId,
      organizationId: values.organizationId,
      organizationName: organization.name,
      ancestorIds: organization.ancestorIds,

      role: values.role,
      accessLevel: values.accessLevel,
      accessScope: INVITATION_CONFIG.defaultAccessScope,

      status: INVITATION_STATUS.PENDING,

      tokenHash,
      invitationKey,

      createdBy,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      expiresAt,

      acceptedAt: null,
      acceptedBy: null,
      revokedAt: null,
      revokedBy: null,
    });

    // Maintain a unique pending invitation per email
    // and organisation.

    transaction.set(lockRef, {
      invitationId: invitationRef.id,
      email: values.email,
      organizationId: values.organizationId,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      invitationId: invitationRef.id,
      email: values.email,
      organizationId: values.organizationId,
      organizationName: organization.name,
      role: values.role,
      accessLevel: values.accessLevel,
      status: INVITATION_STATUS.PENDING,
    };
  });

  // Return the raw token only when the invitation is created.
  // The frontend will construct the registration link.

  return {
    ...result,
    token,
    registrationPath: INVITATION_CONFIG.registrationPath,
    expiresAt: expiresAt.toMillis(),
  };
});

module.exports = {
  createInvitation,
};
