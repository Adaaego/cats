import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";

import { httpsCallable } from "firebase/functions";

import {
  ref,
  uploadBytes,
  getDownloadURL,
  deleteObject,
} from "firebase/storage";

import {
  db,
  functions,
  storage,
} from "../firebase/firebase";
import { ORGANIZATION_STATUS } from "./organizationConfig";

// Firestore collection references

const organizationsRef = collection(db, "organizations");

// Cloud Function references

const createOrganizationCallable = httpsCallable(
  functions,
  "createOrganization"
);

const updateOrganizationCallable = httpsCallable(
  functions,
  "updateOrganization"
);

const updateOrganizationStatusCallable = httpsCallable(
  functions,
  "updateOrganizationStatus"
);

const updateOrganizationLogoCallable = httpsCallable(
  functions,
  "updateOrganizationLogo"
);

// Organisation classifications

const CHURCH_TYPES = ["parish", "church", "branch"];

// Normalize Firestore organisation records

const mapOrganization = (snapshot) => ({
  ...snapshot.data(),
  id: snapshot.id,
});

// Determine whether an organisation is currently registered

const isRegisteredOrganization = (organization) =>
  organization.status !== ORGANIZATION_STATUS.ARCHIVED;

// Subscribe to all organisations

export const subscribeToOrganizations = (
  onSuccess,
  onError
) => {
  const organizationsQuery = query(
    organizationsRef,
    orderBy("name", "asc")
  );

  return onSnapshot(
    organizationsQuery,
    (snapshot) => {
      onSuccess(snapshot.docs.map(mapOrganization));
    },
    onError
  );
};

// Retrieve an individual organisation

export const getOrganization = async (organizationId) => {
  if (!organizationId) {
    throw new Error("Organisation ID is required.");
  }

  const organizationRef = doc(
    organizationsRef,
    organizationId
  );

  const snapshot = await getDoc(organizationRef);

  return snapshot.exists()
    ? mapOrganization(snapshot)
    : null;
};

// Subscribe to an individual organisation

export const subscribeToOrganization = (
  organizationId,
  onSuccess,
  onError
) => {
  if (!organizationId) {
    throw new Error("Organisation ID is required.");
  }

  const organizationRef = doc(
    organizationsRef,
    organizationId
  );

  return onSnapshot(
    organizationRef,
    (snapshot) => {
      onSuccess(
        snapshot.exists()
          ? mapOrganization(snapshot)
          : null
      );
    },
    onError
  );
};

// Subscribe to direct child organisations

export const subscribeToChildOrganizations = (
  parentId,
  onSuccess,
  onError
) => {
  if (!parentId) {
    throw new Error("Parent organisation ID is required.");
  }

  const childrenQuery = query(
    organizationsRef,
    where("parentId", "==", parentId)
  );

  return onSnapshot(
    childrenQuery,
    (snapshot) => {
      const organizations = snapshot.docs
        .map(mapOrganization)
        .sort((a, b) =>
          (a.name ?? "").localeCompare(b.name ?? "")
        );

      onSuccess(organizations);
    },
    onError
  );
};

// Create an organisation through Cloud Functions

export const createOrganization = async (values) => {
  const result = await createOrganizationCallable(values);

  return result.data;
};

// Update an existing organisation

export const updateOrganization = async (
  organizationId,
  values
) => {
  if (!organizationId) {
    throw new Error("Organisation ID is required.");
  }

  const result = await updateOrganizationCallable({
    organizationId,
    values,
  });

  return result.data;
};

// Update an organisation's lifecycle status

export const updateOrganizationStatus = async (
  organizationId,
  status
) => {
  if (!organizationId) {
    throw new Error("Organisation ID is required.");
  }

  if (!Object.values(ORGANIZATION_STATUS).includes(status)) {
    throw new Error("Invalid organisation status.");
  }

  const result = await updateOrganizationStatusCallable({
    organizationId,
    status,
  });

  return result.data;
};

// Archive an organisation without deleting its records

export const archiveOrganization = (organizationId) =>
  updateOrganizationStatus(
    organizationId,
    ORGANIZATION_STATUS.ARCHIVED
  );

// Restore an archived or inactive organisation

export const restoreOrganization = (organizationId) =>
  updateOrganizationStatus(
    organizationId,
    ORGANIZATION_STATUS.ACTIVE
  );

// Retrieve direct children from loaded organisation records

export const getChildOrganizations = (
  organizations = [],
  parentId
) => {
  if (!parentId) return [];

  return organizations.filter(
    (organization) => organization.parentId === parentId
  );
};

// Retrieve organisations without a parent

export const getRootOrganizations = (
  organizations = []
) =>
  organizations.filter(
    (organization) => !organization.parentId
  );

// Retrieve all descendants of an organisation

export const getDescendantOrganizations = (
  organizations = [],
  organizationId
) => {
  if (!organizationId) return [];

  return organizations.filter(
    (organization) =>
      organization.id !== organizationId &&
      Array.isArray(organization.ancestorIds) &&
      organization.ancestorIds.includes(organizationId)
  );
};

// Retrieve registered direct child organisations

export const getRegisteredChildOrganizations = (
  organizations = [],
  organizationId
) =>
  getChildOrganizations(
    organizations,
    organizationId
  ).filter(isRegisteredOrganization);

// Retrieve all registered descendants

export const getRegisteredDescendants = (
  organizations = [],
  organizationId
) =>
  getDescendantOrganizations(
    organizations,
    organizationId
  ).filter(isRegisteredOrganization);

// Retrieve registered churches within an organisation

export const getRegisteredChurches = (
  organizations = [],
  organizationId
) =>
  getRegisteredDescendants(
    organizations,
    organizationId
  ).filter(
    (organization) =>
      CHURCH_TYPES.includes(organization.type)
  );

// Calculate registered church count

export const getRegisteredChurchCount = (
  organizations = [],
  organizationId
) =>
  getRegisteredChurches(
    organizations,
    organizationId
  ).length;

// Group organisation counts by type

export const getOrganizationCountsByType = (
  organizations = []
) => {
  const counts = new Map();

  organizations
    .filter(isRegisteredOrganization)
    .forEach((organization) => {
      const type = organization.type || "other";

      counts.set(type, (counts.get(type) ?? 0) + 1);
    });

  return Object.fromEntries(counts);
};

// Calculate hierarchy statistics for an organisation

export const getOrganizationHierarchyStats = (
  organizations = [],
  organizationId
) => {
  const children = getRegisteredChildOrganizations(
    organizations,
    organizationId
  );

  const descendants = getRegisteredDescendants(
    organizations,
    organizationId
  );

  const registeredChurchCount = descendants.filter(
    (organization) =>
      CHURCH_TYPES.includes(organization.type)
  ).length;

  return {
    directChildCount: children.length,

    descendantCount: descendants.length,

    registeredChurchCount,

    activeDescendantCount: descendants.filter(
      (organization) =>
        organization.status === ORGANIZATION_STATUS.ACTIVE
    ).length,

    inactiveDescendantCount: descendants.filter(
      (organization) =>
        organization.status === ORGANIZATION_STATUS.INACTIVE
    ).length,

    directChildrenByType:
      getOrganizationCountsByType(children),

    descendantsByType:
      getOrganizationCountsByType(descendants),
  };
};

// Normalize an optional declared church count

const normalizeDeclaredChurchCount = (value) => {
  if (
    value === null ||
    value === undefined ||
    (typeof value === "string" && !value.trim())
  ) {
    return null;
  }

  if (
    typeof value !== "number" &&
    typeof value !== "string"
  ) {
    return null;
  }

  const count = Number(value);

  return Number.isSafeInteger(count) && count >= 0
    ? count
    : null;
};

// Calculate platform adoption across affiliated churches

export const getOrganizationAdoption = (
  organization,
  organizations = []
) => {
  const declaredChurchCount = normalizeDeclaredChurchCount(
    organization?.declaredChurchCount
  );

  const registeredChurchCount = getRegisteredChurchCount(
    organizations,
    organization?.id
  );

  const adoptionRate =
    declaredChurchCount !== null &&
    declaredChurchCount > 0
      ? Math.round(
          (registeredChurchCount / declaredChurchCount) *
            100
        )
      : null;

  return {
    declaredChurchCount,
    registeredChurchCount,
    adoptionRate,
  };
};

// Organisation logo configuration

export const ORGANIZATION_LOGO_CONFIG = Object.freeze({
  maxSize: 2 * 1024 * 1024,
  acceptedTypes: Object.freeze([
    "image/jpeg",
    "image/png",
    "image/webp",
  ]),
});

// Validate the selected logo

export const validateOrganizationLogo = (file) => {
  if (!(file instanceof File)) {
    throw new Error("Select a valid image file.");
  }

  if (
    !ORGANIZATION_LOGO_CONFIG.acceptedTypes.includes(
      file.type
    )
  ) {
    throw new Error("Select a PNG, JPEG or WebP image.");
  }

  if (
    file.size <= 0 ||
    file.size > ORGANIZATION_LOGO_CONFIG.maxSize
  ) {
    throw new Error("The logo must be no larger than 2 MB.");
  }

  return true;
};

// Generate a unique storage path for each logo

const getOrganizationLogoPath = (
  organizationId,
  file
) => {
  const extensions = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };

  const extension = extensions[file.type];
  const fileId = crypto.randomUUID();

  return `organizations/${organizationId}/logos/${fileId}.${extension}`;
};

// Safely remove an unused logo

const deleteLogoFile = async (
  organizationId,
  path
) => {
  if (
    typeof path !== "string" ||
    !path.startsWith(
      `organizations/${organizationId}/logos/`
    ) ||
    path.split("/").length !== 4 ||
    !/^[a-zA-Z0-9-]+\.(jpg|png|webp)$/.test(
      path.split("/").pop()
    )
  ) {
    return;
  }

  try {
    await deleteObject(ref(storage, path));
  } catch (error) {
    if (error.code !== "storage/object-not-found") {
      console.warn(
        "Unable to clean up organisation logo:",
        error
      );
    }
  }
};

// Upload or replace an organisation logo

export const uploadOrganizationLogo = async (
  organizationId,
  file
) => {
  if (!organizationId) {
    throw new Error("Organisation ID is required.");
  }

  validateOrganizationLogo(file);

  const organization = await getOrganization(
    organizationId
  );

  if (!organization) {
    throw new Error("Organisation not found.");
  }

  if (
    organization.status === ORGANIZATION_STATUS.ARCHIVED
  ) {
    throw new Error(
      "Archived organisations cannot be updated."
    );
  }

  const logoPath = getOrganizationLogoPath(
    organizationId,
    file
  );

  const logoRef = ref(storage, logoPath);

  let logoUrl;

  try {
    await uploadBytes(logoRef, file, {
      contentType: file.type,
      cacheControl: "public,max-age=3600",
    });

    logoUrl = await getDownloadURL(logoRef);
  } catch (error) {
    await deleteLogoFile(organizationId, logoPath);
    throw error;
  }

  // Save logo metadata through the Cloud Function

  const result = await updateOrganizationLogoCallable({
    organizationId,
    logoPath,
    expectedLogoPath: organization.logoPath ?? null,
  });

  // Remove the previous logo after a successful update

  if (
    organization.logoPath &&
    organization.logoPath !== logoPath
  ) {
    await deleteLogoFile(
      organizationId,
      organization.logoPath
    );
  }

  return {
    ...result.data,
    logoUrl,
    logoPath,
  };
};

// Remove an organisation's current logo

export const removeOrganizationLogo = async (
  organizationId
) => {
  if (!organizationId) {
    throw new Error("Organisation ID is required.");
  }

  const organization = await getOrganization(
    organizationId
  );

  if (!organization) {
    throw new Error("Organisation not found.");
  }

  if (
    organization.status === ORGANIZATION_STATUS.ARCHIVED
  ) {
    throw new Error(
      "Archived organisations cannot be updated."
    );
  }

  const result = await updateOrganizationLogoCallable({
    organizationId,
    logoPath: null,
    expectedLogoPath: organization.logoPath ?? null,
  });

  if (organization.logoPath) {
    await deleteLogoFile(
      organizationId,
      organization.logoPath
    );
  }

  return result.data;
};