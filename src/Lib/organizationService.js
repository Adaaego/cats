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

import { db, functions } from "../firebase/firebase";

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

// Normalize Firestore organisation records

const mapOrganization = (snapshot) => ({
  ...snapshot.data(),
  id: snapshot.id,
});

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
) =>
  organizations.filter(
    (organization) => organization.parentId === parentId
  );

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

// Retrieve registered churches within an organisation

export const getRegisteredChurches = (
  organizations = [],
  organizationId
) => {
  const churchTypes = ["parish", "church", "branch"];

  return getDescendantOrganizations(
    organizations,
    organizationId
  ).filter(
    (organization) =>
      churchTypes.includes(organization.type) &&
      organization.status !== ORGANIZATION_STATUS.ARCHIVED
  );
};

// Calculate registered church count

export const getRegisteredChurchCount = (
  organizations = [],
  organizationId
) =>
  getRegisteredChurches(
    organizations,
    organizationId
  ).length;

// Calculate platform adoption across affiliated churches

export const getOrganizationAdoption = (
  organization,
  organizations = []
) => {
  const declaredChurchCount = Number(
    organization?.declaredChurchCount ?? 0
  );

  const registeredChurchCount = getRegisteredChurchCount(
    organizations,
    organization?.id
  );

  const adoptionRate =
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