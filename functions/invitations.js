const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {defineSecret} = require("firebase-functions/params");
const {getFirestore, Timestamp, FieldValue} =
  require("firebase-admin/firestore");
const {
  randomBytes,
  createHash,
  createCipheriv,
  createDecipheriv,
} = require("node:crypto");

const {
  INVITATION_CONFIG,
  INVITATION_STATUS,
  INVITABLE_ROLES,
  ALLOWED_ACCESS_LEVELS,
} = require("./config/invitationConfig.json");

const SUPER_ADMIN_UID = "pQM2hIy6yHg6Uok7jmE7It8hqAi1";

const INVITATION_ENCRYPTION_KEY =
  defineSecret("INVITATION_ENCRYPTION_KEY");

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
        "Only the platform owner can manage invitations.",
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
        "Your account cannot manage invitations.",
    );
  }

  return auth.uid;
}

/**
 * Validates a Firestore document ID.
 * @param {string} id Document ID.
 * @return {boolean} Whether the ID is valid.
 */
function isValidDocumentId(id) {
  return (
    typeof id === "string" &&
    id.length > 0 &&
    !id.includes("/") &&
    id !== "." &&
    id !== ".." &&
    Buffer.byteLength(id, "utf8") <= 1500
  );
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

  if (!isValidDocumentId(organizationId)) {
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
 * Retrieves the invitation encryption key.
 * @return {Buffer} A 256-bit encryption key.
 */
function getEncryptionKey() {
  const secret = INVITATION_ENCRYPTION_KEY.value();
  const key = Buffer.from(secret.trim(), "base64");

  if (key.length !== 32) {
    throw new HttpsError(
        "internal",
        "Invalid invitation encryption configuration.",
    );
  }

  return key;
}

/**
 * Encrypts an invitation token.
 * @param {string} token Raw invitation token.
 * @param {string} invitationId Invitation document ID.
 * @return {Object} Encrypted token metadata.
 */
function encryptToken(token, invitationId) {
  const key = getEncryptionKey();
  const iv = randomBytes(12);

  const cipher = createCipheriv("aes-256-gcm", key, iv);

  cipher.setAAD(Buffer.from(invitationId, "utf8"));

  const ciphertext = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);

  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    version: 1,
  };
}

/**
 * Decrypts a stored invitation token.
 * @param {Object} encryptedToken Encrypted token metadata.
 * @param {string} invitationId Invitation document ID.
 * @return {string} Original invitation token.
 */
function decryptToken(encryptedToken, invitationId) {
  if (!encryptedToken || encryptedToken.version !== 1) {
    throw new HttpsError(
        "failed-precondition",
        "This invitation link cannot be recovered.",
    );
  }

  const key = getEncryptionKey();

  try {
    const iv = Buffer.from(encryptedToken.iv, "base64");
    const tag = Buffer.from(encryptedToken.authTag, "base64");
    const ciphertext = Buffer.from(
        encryptedToken.ciphertext,
        "base64",
    );

    const decipher = createDecipheriv("aes-256-gcm", key, iv);

    decipher.setAAD(Buffer.from(invitationId, "utf8"));
    decipher.setAuthTag(tag);

    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new HttpsError(
        "internal",
        "Unable to recover the invitation link.",
    );
  }
}

/**
 * Calculates the invitation expiry date.
 * @return {Timestamp} Invitation expiry timestamp.
 */
function getExpiryDate() {
  const days = INVITATION_CONFIG.expiryDays;
  const duration = days * 24 * 60 * 60 * 1000;

  return Timestamp.fromMillis(Date.now() + duration);
}

/**
 * Generates a deterministic invitation key.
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

const createInvitation = onCall(
    {
      secrets: [INVITATION_ENCRYPTION_KEY],
    },
    async (request) => {
      const createdBy = await requirePlatformOwner(request);
      const values = validateInvitation(request.data);

      const {email, organizationId, role, accessLevel} = values;

      const db = getFirestore();

      const token = generateToken();
      const tokenHash = hashToken(token);
      const expiresAt = getExpiryDate();

      const invitationKey = getInvitationKey(email, organizationId);

      const invitations = db.collection("invitations");
      const invitationRef = invitations.doc();

      const encryptedToken = encryptToken(token, invitationRef.id);

      const lockRef = db.collection("invitation_locks")
          .doc(invitationKey);

      const organizationRef = db.collection("organizations")
          .doc(organizationId);

      const ownerRef = db.collection("users").doc(createdBy);

      const result = await db.runTransaction(async (transaction) => {
        // Retrieve trusted organisation and account metadata.

        const ownerSnapshot = await transaction.get(ownerRef);
        const orgSnapshot = await transaction.get(organizationRef);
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

        if (!orgSnapshot.exists) {
          throw new HttpsError(
              "not-found",
              "The selected organisation does not exist.",
          );
        }

        const organization = orgSnapshot.data();

        if (organization.status !== "active") {
          throw new HttpsError(
              "failed-precondition",
              "Select an active organisation.",
          );
        }

        const {tenantId, ancestorIds} = organization;

        if (
          !isValidDocumentId(tenantId) ||
          !Array.isArray(ancestorIds)
        ) {
          throw new HttpsError(
              "failed-precondition",
              "The organisation hierarchy is incomplete.",
          );
        }

        const tenantRef = db.collection("tenants").doc(tenantId);
        const tenantSnapshot = await transaction.get(tenantRef);
        const tenant = tenantSnapshot.data();

        if (!tenantSnapshot.exists || tenant.status !== "active") {
          throw new HttpsError(
              "failed-precondition",
              "The organisation's tenant is unavailable or inactive.",
          );
        }

        // Check for an existing pending invitation.

        let previousRef = null;
        let previousInvitation = null;

        if (lockSnapshot.exists) {
          const lock = lockSnapshot.data();

          if (lock.invitationId) {
            previousRef = invitations.doc(lock.invitationId);

            const previousSnapshot = await transaction.get(previousRef);

            if (previousSnapshot.exists) {
              previousInvitation = previousSnapshot.data();
            }
          }
        }

        const pendingStatus = INVITATION_STATUS.PENDING;

        if (
          previousInvitation &&
          previousInvitation.status === pendingStatus
        ) {
          const expiry = previousInvitation.expiresAt;
          const previousExpiry = expiry?.toMillis?.() ?? 0;

          if (previousExpiry > Date.now()) {
            throw new HttpsError(
                "already-exists",
                "A pending invitation already exists for this user.",
            );
          }

          // Mark the previous invitation as expired.

          transaction.update(previousRef, {
            status: INVITATION_STATUS.EXPIRED,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        // Create the invitation using server-side metadata.

        transaction.create(invitationRef, {
          email,

          tenantId,
          organizationId,
          organizationName: organization.name,
          ancestorIds,

          role,
          accessLevel,
          accessScope: INVITATION_CONFIG.defaultAccessScope,

          status: pendingStatus,

          tokenHash,
          encryptedToken,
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

        // Maintain one pending invitation per email and organisation.

        transaction.set(lockRef, {
          invitationId: invitationRef.id,
          email,
          organizationId,
          updatedAt: FieldValue.serverTimestamp(),
        });

        return {
          invitationId: invitationRef.id,
          email,
          organizationId,
          organizationName: organization.name,
          role,
          accessLevel,
          status: pendingStatus,
        };
      });

      // Return the generated token to the platform owner.

      return {
        ...result,
        token,
        registrationPath: INVITATION_CONFIG.registrationPath,
        expiresAt: expiresAt.toMillis(),
      };
    },
);

// Retrieve an active invitation token.

const getInvitationLink = onCall(
    {
      secrets: [INVITATION_ENCRYPTION_KEY],
    },
    async (request) => {
      await requirePlatformOwner(request);

      const input = request.data?.invitationId;

      const invitationId = typeof input === "string" ?
        input.trim() : "";

      if (!isValidDocumentId(invitationId)) {
        throw new HttpsError(
            "invalid-argument",
            "A valid invitation ID is required.",
        );
      }

      const db = getFirestore();

      const snapshot = await db.collection("invitations")
          .doc(invitationId)
          .get();

      if (!snapshot.exists) {
        throw new HttpsError(
            "not-found",
            "The invitation does not exist.",
        );
      }

      const invitation = snapshot.data();

      if (invitation.status !== INVITATION_STATUS.PENDING) {
        throw new HttpsError(
            "failed-precondition",
            "This invitation is no longer active.",
        );
      }

      const expiry = invitation.expiresAt;
      const expiresAt = expiry?.toMillis?.() ?? 0;

      if (expiresAt <= Date.now()) {
        throw new HttpsError(
            "failed-precondition",
            "This invitation has expired.",
        );
      }

      if (!invitation.encryptedToken) {
        throw new HttpsError(
            "failed-precondition",
            "Link recovery is unavailable for this invitation.",
        );
      }

      const token = decryptToken(
          invitation.encryptedToken,
          invitationId,
      );

      if (hashToken(token) !== invitation.tokenHash) {
        throw new HttpsError(
            "internal",
            "Invitation token validation failed.",
        );
      }

      return {
        invitationId,
        token,
        registrationPath: INVITATION_CONFIG.registrationPath,
        expiresAt,
      };
    },
);


// Retrieve invitation metadata for the platform owner.

const listInvitations = onCall(async (request) => {
  await requirePlatformOwner(request);

  const data = request.data ?? {};
  const organizationId = data.organizationId;

  if (
    organizationId !== undefined &&
    !isValidDocumentId(organizationId)
  ) {
    throw new HttpsError(
        "invalid-argument",
        "A valid organisation ID is required.",
    );
  }

  const db = getFirestore();

  let query = db.collection("invitations");

  // Restrict results to the directly assigned organisation.

  if (organizationId !== undefined) {
    query = query.where("organizationId", "==", organizationId);
  }

  const snapshot = await query.get();

  const lockRefs = [...new Set(snapshot.docs.map((doc) => {
    const {email, organizationId} = doc.data();
    return getInvitationKey(email, organizationId);
  }))].map((key) => db.collection("invitation_locks").doc(key));
  const latest = new Set();
  for (let i = 0; i < lockRefs.length; i += 100) {
    const locks = await db.getAll(...lockRefs.slice(i, i + 100));
    locks.forEach((lock) => {
      if (lock.exists) latest.add(lock.data().invitationId);
    });
  }
  const invitations = snapshot.docs.map((doc) => {
    const invitation = doc.data();

    const createdAt = invitation.createdAt;
    const updatedAt = invitation.updatedAt;
    const expiresAt = invitation.expiresAt;
    const acceptedAt = invitation.acceptedAt;
    const revokedAt = invitation.revokedAt;

    return {
      invitationId: doc.id,

      email: invitation.email,
      tenantId: invitation.tenantId,
      organizationId: invitation.organizationId,
      organizationName: invitation.organizationName,

      role: invitation.role,
      accessLevel: invitation.accessLevel,
      accessScope: invitation.accessScope,

      status: invitation.status,

      linkRecoverable: invitation.encryptedToken?.version === 1,
      isLatest: latest.has(doc.id),

      createdBy: invitation.createdBy,
      createdAt: createdAt?.toMillis?.() ?? null,
      updatedAt: updatedAt?.toMillis?.() ?? null,
      expiresAt: expiresAt?.toMillis?.() ?? null,

      acceptedAt: acceptedAt?.toMillis?.() ?? null,
      acceptedBy: invitation.acceptedBy ?? null,

      revokedAt: revokedAt?.toMillis?.() ?? null,
      revokedBy: invitation.revokedBy ?? null,
      revocationReason: invitation.revocationReason ?? null,
      replacedByInvitationId: invitation.replacedByInvitationId ?? null,
      replacesInvitationId: invitation.replacesInvitationId ?? null,
    };
  });

  // Display the most recently created invitations first.

  invitations.sort((a, b) => {
    return (b.createdAt ?? 0) - (a.createdAt ?? 0);
  });

  return {
    invitations,
  };
});

// Revoke or replace an invitation atomically.
const changeInvitation = async (request, replace) => {
  const uid = await requirePlatformOwner(request);
  const invitationId = request.data?.invitationId;
  if (!isValidDocumentId(invitationId)) {
    throw new HttpsError("invalid-argument", "Invalid invitation ID.");
  }
  const db = getFirestore();
  const invitations = db.collection("invitations");
  const oldRef = invitations.doc(invitationId);
  const newRef = replace ? invitations.doc() : null;
  const token = replace ? generateToken() : null;
  const encryptedToken = replace ? encryptToken(token, newRef.id) : null;
  return db.runTransaction(async (transaction) => {
    const ownerRef = db.collection("users").doc(uid);
    const ownerSnapshot = await transaction.get(ownerRef);
    const owner = ownerSnapshot.data();
    if (!ownerSnapshot.exists || owner.role !== "platform_owner" ||
        owner.access !== true || owner.status !== "active") {
      throw new HttpsError("permission-denied", "Permission denied.");
    }
    const snapshot = await transaction.get(oldRef);
    if (!snapshot.exists) {
      throw new HttpsError("not-found", "Invitation not found.");
    }
    const old = snapshot.data();
    const pending = old.status === INVITATION_STATUS.PENDING;
    const active = pending && (old.expiresAt?.toMillis?.() ?? 0) > Date.now();
    const replaceable = pending || old.status === INVITATION_STATUS.EXPIRED ||
      old.status === INVITATION_STATUS.REVOKED;
    if ((!replace && !active) || (replace && !replaceable)) {
      throw new HttpsError("failed-precondition", "Invalid invitation status.");
    }
    const {email, organizationId, role, accessLevel} = validateInvitation(old);
    const invitationKey = getInvitationKey(email, organizationId);
    const lockRef = db.collection("invitation_locks").doc(invitationKey);
    const lock = await transaction.get(lockRef);
    // Only the latest invitation may be replaced or revoked.
    if (!lock.exists || lock.data().invitationId !== invitationId ||
        old.replacedByInvitationId) {
      throw new HttpsError("failed-precondition", "A newer invitation exists.");
    }
    const stamp = FieldValue.serverTimestamp();
    if (!replace) {
      transaction.update(oldRef, {
        status: INVITATION_STATUS.REVOKED,
        revokedAt: stamp,
        revokedBy: uid,
        revocationReason: "manual",
        updatedAt: stamp,
        encryptedToken: FieldValue.delete(),
      });
      return {invitationId, status: INVITATION_STATUS.REVOKED};
    }
    const orgRef = db.collection("organizations").doc(organizationId);
    const orgSnapshot = await transaction.get(orgRef);
    const organization = orgSnapshot.data();
    if (!orgSnapshot.exists || organization.status !== "active" ||
        !isValidDocumentId(organization.tenantId) ||
        !Array.isArray(organization.ancestorIds)) {
      throw new HttpsError("failed-precondition", "Organisation unavailable.");
    }
    const {tenantId, ancestorIds} = organization;
    const tenantRef = db.collection("tenants").doc(tenantId);
    const tenant = await transaction.get(tenantRef);
    if (!tenant.exists || tenant.data().status !== "active" ||
        tenantId !== old.tenantId) {
      throw new HttpsError("failed-precondition", "Tenant unavailable.");
    }
    const expiresAt = getExpiryDate();
    const status = INVITATION_STATUS.PENDING;
    const oldChanges = {
      replacedByInvitationId: newRef.id,
      updatedAt: stamp,
      encryptedToken: FieldValue.delete(),
    };
    if (active) {
      Object.assign(oldChanges, {
        status: INVITATION_STATUS.REVOKED,
        revokedAt: stamp,
        revokedBy: uid,
        revocationReason: "replacement",
      });
    } else if (pending) {
      oldChanges.status = INVITATION_STATUS.EXPIRED;
    }
    transaction.update(oldRef, oldChanges);
    transaction.create(newRef, {
      email, tenantId, organizationId,
      organizationName: organization.name,
      ancestorIds, role, accessLevel,
      accessScope: old.accessScope ?? INVITATION_CONFIG.defaultAccessScope,
      status, tokenHash: hashToken(token), encryptedToken, invitationKey,
      createdBy: uid, createdAt: stamp, updatedAt: stamp, expiresAt,
      acceptedAt: null, acceptedBy: null, revokedAt: null, revokedBy: null,
      replacesInvitationId: invitationId,
    });
    transaction.set(lockRef, {
      invitationId: newRef.id, email, organizationId, updatedAt: stamp,
    });
    return {
      invitationId: newRef.id, email, organizationId,
      organizationName: organization.name, role, accessLevel, status,
      token, registrationPath: INVITATION_CONFIG.registrationPath,
      expiresAt: expiresAt.toMillis(),
    };
  });
};

const revokeInvitation = onCall((request) => changeInvitation(request, false));
const replaceInvitation = onCall(
    {secrets: [INVITATION_ENCRYPTION_KEY]},
    (request) => changeInvitation(request, true),
);

// Validate a registration link without consuming the invitation.
const validateInvitationToken = onCall(async (request) => {
  const token = request.data?.token;
  const length = Math.ceil(INVITATION_CONFIG.tokenBytes * 4 / 3);
  if (typeof token !== "string" || token.length !== length ||
      !/^[A-Za-z0-9_-]+$/.test(token)) {
    throw new HttpsError("not-found", "Invalid invitation link.");
  }

  const db = getFirestore();
  const query = db.collection("invitations")
      .where("tokenHash", "==", hashToken(token)).limit(2);

  return db.runTransaction(async (transaction) => {
    const matches = await transaction.get(query);
    if (matches.size !== 1) {
      throw new HttpsError("not-found", "Invalid invitation link.");
    }
    const snapshot = matches.docs[0];
    const invitation = snapshot.data();
    const reject = (reason, message) => {
      throw new HttpsError("failed-precondition", message, {reason});
    };

    if (invitation.replacedByInvitationId) {
      reject("replaced", "This invitation has been replaced.");
    }
    if (invitation.status === INVITATION_STATUS.REVOKED) {
      reject("revoked", "This invitation has been revoked.");
    }
    if (invitation.status === INVITATION_STATUS.ACCEPTED) {
      reject("used", "This invitation has already been used.");
    }
    const expiresAt = invitation.expiresAt?.toMillis?.() ?? 0;
    if (invitation.status === INVITATION_STATUS.EXPIRED ||
        expiresAt <= Date.now()) {
      reject("expired", "This invitation has expired.");
    }
    if (invitation.status !== INVITATION_STATUS.PENDING) {
      reject("unavailable", "This invitation is unavailable.");
    }

    const {email, organizationId, role, accessLevel} =
      validateInvitation(invitation);
    const key = getInvitationKey(email, organizationId);
    const lockRef = db.collection("invitation_locks").doc(key);
    const orgRef = db.collection("organizations").doc(organizationId);
    const lock = await transaction.get(lockRef);
    const org = await transaction.get(orgRef);
    const organization = org.data();
    if (!lock.exists || lock.data().invitationId !== snapshot.id) {
      reject("unavailable", "This invitation is no longer current.");
    }
    if (!org.exists || organization.status !== "active" ||
        !isValidDocumentId(organization.tenantId) ||
        organization.tenantId !== invitation.tenantId ||
        !Array.isArray(organization.ancestorIds)) {
      reject("unavailable", "Registration is currently unavailable.");
    }
    const tenantRef = db.collection("tenants").doc(organization.tenantId);
    const tenant = await transaction.get(tenantRef);
    if (!tenant.exists || tenant.data().status !== "active") {
      reject("unavailable", "Registration is currently unavailable.");
    }
    if (expiresAt <= Date.now()) {
      reject("expired", "This invitation has expired.");
    }
    return {
      email,
      organizationName: organization.name,
      organizationLogoUrl: organization.logoUrl ?? null,
      role,
      accessLevel,
      expiresAt,
    };
  }, {readOnly: true});
});

// Activate a verified recipient atomically.
const acceptInvitation = onCall(async (request) => {
  const auth = request.auth;
  if (!auth || auth.token.email_verified !== true ||
      auth.uid === SUPER_ADMIN_UID) {
    throw new HttpsError("permission-denied", "Verify your email first.");
  }
  const displayName = typeof request.data?.displayName === "string" ?
    request.data.displayName.trim() : "";
  const token = request.data?.token;
  const length = Math.ceil(INVITATION_CONFIG.tokenBytes * 4 / 3);
  if (typeof token !== "string" || token.length !== length ||
      !/^[A-Za-z0-9_-]+$/.test(token)) {
    throw new HttpsError("not-found", "Invalid invitation link.");
  }

  const db = getFirestore();
  const query = db.collection("invitations")
      .where("tokenHash", "==", hashToken(token)).limit(2);

  return db.runTransaction(async (transaction) => {
    const matches = await transaction.get(query);
    if (matches.size !== 1) {
      throw new HttpsError("not-found", "Invalid invitation link.");
    }
    const snapshot = matches.docs[0];
    const invitation = snapshot.data();
    const reject = (reason, message) => {
      throw new HttpsError("failed-precondition", message, {reason});
    };

    const {email, organizationId, role, accessLevel} =
      validateInvitation(invitation);
    if (auth.token.email?.toLowerCase() !== email) {
      throw new HttpsError("permission-denied", "Email does not match.");
    }
    const userRef = db.collection("users").doc(auth.uid);
    const profile = await transaction.get(userRef);
    const membershipId = hashToken(JSON.stringify([auth.uid, organizationId]));
    const membershipRef = db.collection("memberships").doc(membershipId);
    const membership = await transaction.get(membershipRef);
    if (invitation.status === INVITATION_STATUS.ACCEPTED &&
        invitation.acceptedBy === auth.uid && profile.exists &&
        membership.exists && profile.data().organizationId === organizationId &&
        profile.data().status === "active" && profile.data().access === true &&
        profile.data().role === role && membership.data().status === "active") {
      return {role, organizationId};
    }
    if (profile.exists || membership.exists) {
      reject("unavailable", "An account profile already exists.");
    }
    if (!displayName || displayName.length > 150) {
      throw new HttpsError("invalid-argument", "Enter your full name.");
    }
    if (invitation.replacedByInvitationId) {
      reject("replaced", "This invitation has been replaced.");
    }
    if (invitation.status === INVITATION_STATUS.REVOKED) {
      reject("revoked", "This invitation has been revoked.");
    }
    if (invitation.status === INVITATION_STATUS.ACCEPTED) {
      reject("used", "This invitation has already been used.");
    }
    const expiresAt = invitation.expiresAt?.toMillis?.() ?? 0;
    if (invitation.status === INVITATION_STATUS.EXPIRED ||
        expiresAt <= Date.now()) {
      reject("expired", "This invitation has expired.");
    }
    if (invitation.status !== INVITATION_STATUS.PENDING) {
      reject("unavailable", "This invitation is unavailable.");
    }

    const key = getInvitationKey(email, organizationId);
    const lockRef = db.collection("invitation_locks").doc(key);
    const orgRef = db.collection("organizations").doc(organizationId);
    const lock = await transaction.get(lockRef);
    const org = await transaction.get(orgRef);
    const organization = org.data();
    if (!lock.exists || lock.data().invitationId !== snapshot.id) {
      reject("unavailable", "This invitation is no longer current.");
    }
    if (!org.exists || organization.status !== "active" ||
        !isValidDocumentId(organization.tenantId) ||
        organization.tenantId !== invitation.tenantId ||
        !Array.isArray(organization.ancestorIds)) {
      reject("unavailable", "Registration is currently unavailable.");
    }
    const tenantRef = db.collection("tenants").doc(organization.tenantId);
    const tenant = await transaction.get(tenantRef);
    if (!tenant.exists || tenant.data().status !== "active") {
      reject("unavailable", "Registration is currently unavailable.");
    }
    if (expiresAt <= Date.now()) {
      reject("expired", "This invitation has expired.");
    }
    const common = {
      tenantId: organization.tenantId,
      organizationId,
      ancestorIds: organization.ancestorIds,
      role,
      accessLevel,
      accessScope: INVITATION_CONFIG.defaultAccessScope,
      status: "active",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    // Store the membership reference alongside the organisation assignment.
    // If workspace authorization fails, verify that this ID points to the
    // membership document for the same user, tenant and organisation.
    transaction.create(userRef, {
      ...common,
      membershipId,
      email,
      displayName,
      access: true,
      legacyAccess: false,
    });
    transaction.create(membershipRef, {...common, userId: auth.uid});
    transaction.update(snapshot.ref, {
      status: INVITATION_STATUS.ACCEPTED,
      acceptedBy: auth.uid,
      acceptedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      encryptedToken: FieldValue.delete(),
    });
    return {role, organizationId};
  });
});

module.exports = {
  createInvitation,
  getInvitationLink,
  listInvitations,
  revokeInvitation,
  replaceInvitation,
  validateInvitationToken,
  acceptInvitation,
};
