const {onCall, HttpsError} = require(
    "firebase-functions/v2/https",
);

const {
  getFirestore,
  FieldValue,
} = require("firebase-admin/firestore");

// Platform owner identity

const SUPER_ADMIN_UID = "pQM2hIy6yHg6Uok7jmE7It8hqAi1";

// Supported organisation classifications

const ORGANIZATION_TYPES = [
  "global",
  "continental",
  "regional",
  "national",
  "province",
  "diocese",
  "district",
  "parish",
  "church",
  "branch",
  "other",
];

const ORGANIZATION_SIZES = [
  "small",
  "medium",
  "large",
];

const ORGANIZATION_STATUSES = [
  "active",
  "inactive",
  "archived",
];

const SIZED_TYPES = [
  "parish",
  "church",
  "branch",
];

const CHURCH_COUNT_TYPES = [
  "diocese",
  "district",
];

const ADMINISTRATIVE_AREA_TYPES = [
  "diocese",
  "district",
  "parish",
  "church",
  "branch",
];

const INTERNATIONAL_TYPES = [
  "global",
  "continental",
];

// Supported geographical and ecclesiastical values

const COUNTRIES = ["GH"];

const DENOMINATIONS = ["anglican"];

const ADMINISTRATIVE_AREAS = {
  GH: ["greater-accra"],
};

const ECCLESIASTICAL_AREAS = {
  GH: {
    anglican: ["tema"],
  },
};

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

  if (!ORGANIZATION_TYPES.includes(type)) {
    throw new HttpsError(
        "invalid-argument",
        "Invalid organisation type.",
    );
  }

  if (!DENOMINATIONS.includes(denomination)) {
    throw new HttpsError(
        "invalid-argument",
        "Invalid denomination.",
    );
  }

  // Validate country and administrative area

  const countryCode = clean(values.countryCode);

  const requiresCountry =
    !INTERNATIONAL_TYPES.includes(type);

  if (requiresCountry && !countryCode) {
    throw new HttpsError(
        "invalid-argument",
        "Country is required.",
    );
  }

  if (countryCode && !COUNTRIES.includes(countryCode)) {
    throw new HttpsError(
        "invalid-argument",
        "Unsupported country.",
    );
  }

  const administrativeArea = clean(
      values.administrativeArea,
  );

  if (
    ADMINISTRATIVE_AREA_TYPES.includes(type) &&
    !administrativeArea
  ) {
    throw new HttpsError(
        "invalid-argument",
        "Administrative area is required.",
    );
  }

  if (
    administrativeArea &&
    !(
      ADMINISTRATIVE_AREAS[countryCode] || []
    ).includes(administrativeArea)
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
    !supportedAreas.includes(ecclesiasticalArea)
  ) {
    throw new HttpsError(
        "invalid-argument",
        "Invalid ecclesiastical area.",
    );
  }

  if (
    denomination === "anglican" &&
    ["diocese", "parish"].includes(type) &&
    !ecclesiasticalArea
  ) {
    throw new HttpsError(
        "invalid-argument",
        "Diocese is required.",
    );
  }

  // Validate organisation size

  let size = null;

  if (SIZED_TYPES.includes(type)) {
    size = required(values.size, "Organisation size");

    if (!ORGANIZATION_SIZES.includes(size)) {
      throw new HttpsError(
          "invalid-argument",
          "Invalid organisation size.",
      );
    }
  }

  // Validate declared church count

  let declaredChurchCount = null;

  if (CHURCH_COUNT_TYPES.includes(type)) {
    const rawCount = values.declaredChurchCount;

    if (
      rawCount === "" ||
      rawCount === null ||
      rawCount === undefined ||
      typeof rawCount === "boolean"
    ) {
      throw new HttpsError(
          "invalid-argument",
          "Number of affiliated churches is required.",
      );
    }

    declaredChurchCount = Number(rawCount);

    if (
      !Number.isSafeInteger(declaredChurchCount) ||
      declaredChurchCount < 0
    ) {
      throw new HttpsError(
          "invalid-argument",
          "Church count must be a non-negative whole number.",
      );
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
    contactEmail: contactEmail || null,
    contactPhone: contactPhone || null,
    status,
  };
};

// Create a new organisation

exports.createOrganization = onCall(async (request) => {
  const uid = await requirePlatformOwner(request);

  const values = request.data || {};
  const organization = validateOrganization(values);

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

      if (parent.denomination !== organization.denomination) {
        throw new HttpsError(
            "invalid-argument",
            "Parent organisation denomination must match.",
        );
      }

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

    const organization = validateOrganization({
      ...existing,
      ...values,
      status: existing.status,
    });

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
