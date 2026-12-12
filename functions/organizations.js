const {onCall, HttpsError} = require(
    "firebase-functions/v2/https",
);

const {
  getFirestore,
  FieldValue,
} = require("firebase-admin/firestore");

const {getStorage, getDownloadURL} = require("firebase-admin/storage");

// Platform owner identity

const SUPER_ADMIN_UID = "pQM2hIy6yHg6Uok7jmE7It8hqAi1";

// Shared organisation configuration

const {
  COUNTRIES,
  DENOMINATIONS,
  ADMINISTRATIVE_AREAS,
  ECCLESIASTICAL_AREAS,
  ORGANIZATION_TYPES,
  ORGANIZATION_SIZES,
  ORGANIZATION_STATUS,
  DEFAULT_TYPE_CONFIG,
  ORGANIZATION_TYPE_CONFIG,
  DENOMINATION_CONFIG,
  ORGANIZATION_HIERARCHY,
  DENOMINATION_HIERARCHY,
} = require("./config/organizationConfig.json");

const ORGANIZATION_STATUSES = Object.values(ORGANIZATION_STATUS);
const hasOption = (options, value) =>
  options.some((option) => option.value === value);

// Normalize text values

const clean = (value) =>
  typeof value === "string" ? value.trim() : "";

// Validate a required field

const required = (value, label) => {
  const result = clean(value);

  if (!result) {
    throw new HttpsError(
        "invalid-argument",
        `${label} is required.`,
    );
  }

  return result;
};

// Validate Firestore document identifiers

const validateId = (value, label) => {
  const id = required(value, label);

  if (id.includes("/") || id === "." || id === "..") {
    throw new HttpsError(
        "invalid-argument",
        `Invalid ${label.toLowerCase()}.`,
    );
  }

  return id;
};

// Verify platform owner permissions

const requirePlatformOwner = async (request) => {
  if (!request.auth) {
    throw new HttpsError(
        "unauthenticated",
        "You must be signed in.",
    );
  }

  if (
    request.auth.uid !== SUPER_ADMIN_UID ||
    request.auth.token.email_verified !== true
  ) {
    throw new HttpsError(
        "permission-denied",
        "Platform owner access is required.",
    );
  }

  const db = getFirestore();

  const snapshot = await db
      .collection("users")
      .doc(request.auth.uid)
      .get();

  const profile = snapshot.data();

  if (
    !snapshot.exists ||
    profile.role !== "platform_owner" ||
    profile.access !== true ||
    profile.status !== "active"
  ) {
    throw new HttpsError(
        "permission-denied",
        "Your account does not have platform access.",
    );
  }

  return request.auth.uid;
};

// Validate and normalize organisation data

const validateOrganization = (values = {}) => {
  if (
    !values ||
    typeof values !== "object" ||
    Array.isArray(values)
  ) {
    throw new HttpsError(
        "invalid-argument",
        "Invalid organisation data.",
    );
  }

  const name = required(values.name, "Organisation name");
  const type = required(values.type, "Organisation type");

  const denomination = required(
      values.denomination,
      "Denomination",
  );

  if (!hasOption(ORGANIZATION_TYPES, type)) {
    throw new HttpsError(
        "invalid-argument",
        "Invalid organisation type.",
    );
  }

  if (!hasOption(DENOMINATIONS, denomination)) {
    throw new HttpsError(
        "invalid-argument",
        "Invalid denomination.",
    );
  }

  // Validate country and administrative area

  const countryCode = clean(values.countryCode);

  const typeConfig = {
    ...DEFAULT_TYPE_CONFIG,
    ...ORGANIZATION_TYPE_CONFIG[type],
    ...DENOMINATION_CONFIG[denomination]?.[type],
  };

  if (typeConfig.requiresCountry && !countryCode) {
    throw new HttpsError(
        "invalid-argument",
        "Country is required.",
    );
  }

  if (countryCode && !hasOption(COUNTRIES, countryCode)) {
    throw new HttpsError(
        "invalid-argument",
        "Unsupported country.",
    );
  }

  const administrativeArea = clean(
      values.administrativeArea,
  );

  if (
    typeConfig.requiresAdministrativeArea &&
    !administrativeArea
  ) {
    throw new HttpsError(
        "invalid-argument",
        "Administrative area is required.",
    );
  }

  if (
    administrativeArea &&
    !hasOption(ADMINISTRATIVE_AREAS[countryCode] || [], administrativeArea)
  ) {
    throw new HttpsError(
        "invalid-argument",
        "Invalid administrative area.",
    );
  }

  // Validate ecclesiastical area

  const ecclesiasticalArea = clean(
      values.ecclesiasticalArea,
  );

  const supportedAreas =
    ECCLESIASTICAL_AREAS[countryCode]?.[denomination] || [];

  if (
    ecclesiasticalArea &&
    !supportedAreas.some((area) =>
      area.value === ecclesiasticalArea &&
      (!typeConfig.ecclesiasticalAreaType ||
        area.type === typeConfig.ecclesiasticalAreaType))
  ) {
    throw new HttpsError(
        "invalid-argument",
        "Invalid ecclesiastical area.",
    );
  }

  if (
    typeConfig.requiresEcclesiasticalArea &&
    !ecclesiasticalArea
  ) {
    throw new HttpsError(
        "invalid-argument",
        "Ecclesiastical area is required.",
    );
  }

  // Validate organisation size

  let size = null;

  if (typeConfig.requiresSize) {
    size = required(values.size, "Organisation size");

    if (!hasOption(ORGANIZATION_SIZES, size)) {
      throw new HttpsError(
          "invalid-argument",
          "Invalid organisation size.",
      );
    }
  }

  // Validate optional declared church count

  let declaredChurchCount = null;

  if (typeConfig.allowsChurchCount) {
    const rawCount = values.declaredChurchCount;
    const isBlank = rawCount === null ||
      rawCount === undefined ||
      (typeof rawCount === "string" && rawCount.trim() === "");

    if (!isBlank) {
      if (typeof rawCount !== "number" &&
        (typeof rawCount !== "string" ||
          !/^\d+$/.test(rawCount.trim()))) {
        throw new HttpsError(
            "invalid-argument",
            "Church count must be a non-negative whole number.",
        );
      }

      declaredChurchCount = Number(rawCount);

      if (!Number.isSafeInteger(declaredChurchCount) ||
        declaredChurchCount < 0) {
        throw new HttpsError(
            "invalid-argument",
            "Church count must be a non-negative whole number.",
        );
      }
    }
  }

  // Validate organisation status

  const status = clean(values.status) || "active";

  if (!ORGANIZATION_STATUSES.includes(status)) {
    throw new HttpsError(
        "invalid-argument",
        "Invalid organisation status.",
    );
  }

  // Validate optional physical address

  if (values.address != null && typeof values.address !== "string") {
    throw new HttpsError("invalid-argument", "Address must be text.");
  }

  const address = clean(values.address);
  if (address.length > 500) {
    throw new HttpsError("invalid-argument", "Address is too long.");
  }

  // Validate contact information

  const contactEmail = clean(
      values.contactEmail,
  ).toLowerCase();

  const contactPhone = clean(values.contactPhone);

  if (
    contactEmail &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)
  ) {
    throw new HttpsError(
        "invalid-argument",
        "Invalid contact email.",
    );
  }

  return {
    name,
    type,
    denomination,
    countryCode: countryCode || null,
    administrativeArea: administrativeArea || null,
    ecclesiasticalArea: ecclesiasticalArea || null,
    size,
    declaredChurchCount,
    address: address || null,
    contactEmail: contactEmail || null,
    contactPhone: contactPhone || null,
    status,
  };
};

// Apply authoritative parent fields before validating a child.

const inheritParentFields = (values, parent) => {
  const result = {...values};
  for (const field of ["denomination", "countryCode",
    "administrativeArea", "ecclesiasticalArea"]) {
    if (clean(parent[field])) {
      result[field] = parent[field];
    }
  }
  return result;
};

const validateChildType = (parent, type) => {
  const allowed =
  DENOMINATION_HIERARCHY?.[parent.denomination]?.[parent.type] ??
  ORGANIZATION_HIERARCHY?.[parent.type] ?? [];
  if (!allowed.includes(type)) {
    throw new HttpsError(
        "invalid-argument",
        "Organisation type is not permitted under this parent.",
    );
  }
};

// Create a new organisation

exports.createOrganization = onCall(async (request) => {
  const uid = await requirePlatformOwner(request);

  const values = request.data || {};
  if (typeof values !== "object" || Array.isArray(values)) {
    throw new HttpsError("invalid-argument", "Invalid organisation data.");
  }
  if (values.parentId != null && values.parentId !== "") {
    validateId(values.parentId, "Parent organisation ID");
  }

  const db = getFirestore();

  const organizationRef = db
      .collection("organizations")
      .doc();

  const newTenantRef = db
      .collection("tenants")
      .doc();

  const parentId = clean(values.parentId) ?
    validateId(values.parentId, "Parent organisation ID") :
    null;

  await db.runTransaction(async (transaction) => {
    let organization;
    let tenantId;
    let ancestorIds = [];

    if (parentId) {
      const parentRef = db
          .collection("organizations")
          .doc(parentId);

      const parentSnapshot = await transaction.get(
          parentRef,
      );

      if (!parentSnapshot.exists) {
        throw new HttpsError(
            "not-found",
            "Parent organisation does not exist.",
        );
      }

      const parent = parentSnapshot.data();

      if (parent.status !== "active") {
        throw new HttpsError(
            "failed-precondition",
            "Parent organisation must be active.",
        );
      }

      organization = validateOrganization(inheritParentFields(values, parent));
      validateChildType(parent, organization.type);

      if (
        !parent.tenantId ||
        !Array.isArray(parent.ancestorIds)
      ) {
        throw new HttpsError(
            "failed-precondition",
            "Parent organisation has an invalid hierarchy.",
        );
      }

      tenantId = parent.tenantId;

      const tenantSnapshot = await transaction.get(
          db.collection("tenants").doc(tenantId),
      );

      if (!tenantSnapshot.exists) {
        throw new HttpsError(
            "failed-precondition",
            "Parent organisation tenant does not exist.",
        );
      }

      ancestorIds = [
        ...parent.ancestorIds,
        parentId,
      ];
    } else {
      // Create a tenant for an independent organisation

      organization = validateOrganization(values);
      tenantId = newTenantRef.id;

      transaction.create(newTenantRef, {
        name: organization.name,
        denomination: organization.denomination,
        rootOrganizationId: organizationRef.id,
        status: "active",
        createdBy: uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    // Create the organisation record

    transaction.create(organizationRef, {
      ...organization,
      logoPath: null,
      logoUrl: null,
      tenantId,
      parentId,
      ancestorIds,
      createdBy: uid,
      updatedBy: uid,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return {
    success: true,
    organizationId: organizationRef.id,
  };
});

// Update organisation details

exports.updateOrganization = onCall(async (request) => {
  const uid = await requirePlatformOwner(request);

  const organizationId = validateId(
      request.data?.organizationId,
      "Organisation ID",
  );

  const values = request.data?.values;

  if (
    !values ||
    typeof values !== "object" ||
    Array.isArray(values)
  ) {
    throw new HttpsError(
        "invalid-argument",
        "Organisation details are required.",
    );
  }

  const db = getFirestore();

  const organizationRef = db
      .collection("organizations")
      .doc(organizationId);

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(
        organizationRef,
    );

    if (!snapshot.exists) {
      throw new HttpsError(
          "not-found",
          "Organisation does not exist.",
      );
    }

    const existing = snapshot.data();

    // Hierarchy changes require a separate operation

    if (
      Object.prototype.hasOwnProperty.call(
          values,
          "parentId",
      ) &&
      (values.parentId || null) !==
        (existing.parentId || null)
    ) {
      throw new HttpsError(
          "failed-precondition",
          "Changing parent organisations is not supported yet.",
      );
    }

    // Preserve structural classifications

    if (
      (values.type !== undefined &&
        values.type !== existing.type) ||
      (values.denomination !== undefined &&
        values.denomination !== existing.denomination)
    ) {
      throw new HttpsError(
          "failed-precondition",
          "Organisation type and denomination cannot be changed yet.",
      );
    }

    let merged = {...existing, ...values, status: existing.status};
    if (existing.parentId) {
      const parentSnapshot = await transaction.get(
          db.collection("organizations").doc(existing.parentId),
      );
      if (!parentSnapshot.exists) {
        throw new HttpsError("failed-precondition", "Parent not found.");
      }
      // Existing relationships remain editable even if rules change later.
      merged = inheritParentFields(merged, parentSnapshot.data());
    }
    const organization = validateOrganization(merged);

    transaction.update(organizationRef, {
      ...organization,
      updatedBy: uid,
      updatedAt: FieldValue.serverTimestamp(),
    });

    // Keep the root tenant name synchronized

    if (!existing.parentId && existing.tenantId) {
      const tenantRef = db
          .collection("tenants")
          .doc(existing.tenantId);

      transaction.update(tenantRef, {
        name: organization.name,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  });

  return {
    success: true,
    organizationId,
  };
});

// Update organisation lifecycle status

exports.updateOrganizationStatus = onCall(
    async (request) => {
      const uid = await requirePlatformOwner(request);

      const organizationId = validateId(
          request.data?.organizationId,
          "Organisation ID",
      );

      const status = required(
          request.data?.status,
          "Organisation status",
      );

      if (!ORGANIZATION_STATUSES.includes(status)) {
        throw new HttpsError(
            "invalid-argument",
            "Invalid organisation status.",
        );
      }

      const db = getFirestore();

      const organizationRef = db
          .collection("organizations")
          .doc(organizationId);

      await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(
            organizationRef,
        );

        if (!snapshot.exists) {
          throw new HttpsError(
              "not-found",
              "Organisation does not exist.",
          );
        }

        const organization = snapshot.data();

        if (status === "active" && organization.parentId) {
          const parentRef = db
              .collection("organizations")
              .doc(organization.parentId);

          const parentSnapshot = await transaction.get(
              parentRef,
          );

          if (
            !parentSnapshot.exists ||
          parentSnapshot.data().status !== "active"
          ) {
            throw new HttpsError(
                "failed-precondition",
                "Parent organisation must be active.",
            );
          }
        }

        if (status !== "active") {
          const childrenQuery = db
              .collection("organizations")
              .where("parentId", "==", organizationId);

          const childrenSnapshot = await transaction.get(
              childrenQuery,
          );

          const hasActiveChildren =
          childrenSnapshot.docs.some(
              (child) => child.data().status === "active",
          );

          if (hasActiveChildren) {
            throw new HttpsError(
                "failed-precondition",
                "Deactivate active child organisations first.",
            );
          }
        }

        transaction.update(organizationRef, {
          status,
          updatedBy: uid,
          updatedAt: FieldValue.serverTimestamp(),
        });
      });

      return {
        success: true,
        organizationId,
        status,
      };
    },
);

// Update logo metadata using an object from the organisation's own directory.

exports.updateOrganizationLogo = onCall(async (request) => {
  const uid = await requirePlatformOwner(request);
  const organizationId = validateId(
      request.data?.organizationId, "Organisation ID",
  );
  const {logoPath, expectedLogoPath} = request.data;
  const validPath = (path) => typeof path === "string" &&
    path.startsWith(`organizations/${organizationId}/logos/`) &&
    path.split("/").length === 4 &&
    /^[a-zA-Z0-9-]+\.(jpg|png|webp)$/.test(path.split("/").pop());
  if ((logoPath !== null && !validPath(logoPath)) ||
      (expectedLogoPath !== null && !validPath(expectedLogoPath))) {
    throw new HttpsError("invalid-argument", "Invalid logo path.");
  }

  let logoUrl = null;
  if (logoPath !== null) {
    const file = getStorage().bucket().file(logoPath);
    const [exists] = await file.exists();
    if (!exists) {
      throw new HttpsError("not-found", "Logo file not found.");
    }
    const [metadata] = await file.getMetadata();
    const types = {jpg: "image/jpeg", png: "image/png", webp: "image/webp"};
    const extension = logoPath.split(".").pop();
    const size = Number(metadata.size);
    if (metadata.contentType !== types[extension] ||
        !Number.isFinite(size) || size <= 0 || size > 2 * 1024 * 1024) {
      throw new HttpsError("invalid-argument", "Invalid logo file.");
    }
    logoUrl = await getDownloadURL(file);
  }

  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(organizationId);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(organizationRef);
    if (!snapshot.exists) {
      throw new HttpsError("not-found", "Organisation does not exist.");
    }
    const existing = snapshot.data();
    if (existing.status === ORGANIZATION_STATUS.ARCHIVED) {
      throw new HttpsError("failed-precondition", "Organisation is archived.");
    }
    if ((existing.logoPath ?? null) !== expectedLogoPath) {
      throw new HttpsError("aborted", "Logo changed. Refresh and try again.");
    }
    transaction.update(organizationRef, {
      logoPath,
      logoUrl,
      updatedBy: uid,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  return {success: true, organizationId, logoPath, logoUrl};
});
