// Platform owner identity

export const SUPER_ADMIN_UID = "pQM2hIy6yHg6Uok7jmE7It8hqAi1";

// Supported platform roles

export const ROLES = Object.freeze({
  PLATFORM_OWNER: "platform_owner",
  ADMIN: "admin",
  ATTENDANCE: "attendance",
});

// Human-readable role labels

export const ROLE_LABELS = {
  [ROLES.PLATFORM_OWNER]: "Super Admin",
  [ROLES.ADMIN]: "Administrator",
  [ROLES.ATTENDANCE]: "Attendance Officer",
};

// Roles available when inviting organisation users

export const ORGANIZATION_ROLES = [
  ROLES.ADMIN,
  ROLES.ATTENDANCE,
];

// Default dashboard routes

export const ROLE_ROUTES = {
  [ROLES.PLATFORM_OWNER]: "/platform",
  [ROLES.ADMIN]: "/dashboard",
  [ROLES.ATTENDANCE]: "/attendance",
};

// Suggested organisation types.
// These describe organisations rather than determine hierarchy.

export const ORGANIZATION_TYPES = [
  { value: "global", label: "Global" },
  { value: "continental", label: "Continental" },
  { value: "regional", label: "Regional" },
  { value: "national", label: "National" },
  { value: "province", label: "Province" },
  { value: "diocese", label: "Diocese" },
  { value: "district", label: "District" },
  { value: "parish", label: "Parish" },
  { value: "church", label: "Church" },
  { value: "branch", label: "Branch" },
  { value: "other", label: "Other" },
];

// Account statuses

export const ACCOUNT_STATUS = Object.freeze({
  ACTIVE: "active",
  PENDING: "pending",
  SUSPENDED: "suspended",
});

// Organisational access coverage

export const ACCESS_SCOPE = Object.freeze({
  OWN: "own",
  SUBTREE: "subtree",
});

// Invitation lifecycle

export const INVITATION_STATUS = Object.freeze({
  PENDING: "pending",
  ACCEPTED: "accepted",
  REVOKED: "revoked",
  EXPIRED: "expired",
});

// Return the appropriate dashboard for a role

export const getRoleRoute = (role) => {
  return Object.hasOwn(ROLE_ROUTES, role)
    ? ROLE_ROUTES[role]
    : "/access-pending";
};

// Check whether a role is supported

export const isValidRole = (role) => {
  return Object.values(ROLES).includes(role);
};

// Verify the platform owner's identity and account permissions

export const isPlatformOwner = (user, profile) => {
  return (
    user?.uid === SUPER_ADMIN_UID &&
    user?.emailVerified === true &&
    profile?.role === ROLES.PLATFORM_OWNER &&
    profile?.access === true &&
    profile?.status === ACCOUNT_STATUS.ACTIVE
  );
};