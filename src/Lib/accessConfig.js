// Platform owner identity

export const SUPER_ADMIN_UID = "pQM2hIy6yHg6Uok7jmE7It8hqAi1";

// Supported platform roles

export const ROLES = Object.freeze({
  PLATFORM_OWNER: "platform_owner",
  ADMIN: "admin",
  DATA_ENTRY: "data_entry",
  ATTENDANCE: "attendance",
});

// Human-readable role labels

export const ROLE_LABELS = Object.freeze({
  [ROLES.PLATFORM_OWNER]: "Super Admin",
  [ROLES.ADMIN]: "Administrator",
  [ROLES.DATA_ENTRY]: "Data Entry Officer",
  [ROLES.ATTENDANCE]: "Attendance Officer",
});

// Role descriptions

export const ROLE_DESCRIPTIONS = Object.freeze({
  [ROLES.PLATFORM_OWNER]:
    "Manage the platform, organisations and users.",

  [ROLES.ADMIN]:
    "Manage church administration, financial oversight and reporting.",

  [ROLES.DATA_ENTRY]:
    "Record service collections, income and expenditure.",

  [ROLES.ATTENDANCE]:
    "Manage attendance and permitted congregation records.",
});

// Roles available when adding organisation users

export const ORGANIZATION_ROLES = Object.freeze([
  ROLES.ADMIN,
  ROLES.DATA_ENTRY,
  ROLES.ATTENDANCE,
]);

// Organisation role options for forms

export const ORGANIZATION_ROLE_OPTIONS = ORGANIZATION_ROLES.map(
  (role) => ({
    value: role,
    label: ROLE_LABELS[role],
    description: ROLE_DESCRIPTIONS[role],
  })
);

// Default dashboard routes

export const ROLE_ROUTES = Object.freeze({
  [ROLES.PLATFORM_OWNER]: "/platform",
  [ROLES.ADMIN]: "/dashboard",
  [ROLES.DATA_ENTRY]: "/data-entry",
  [ROLES.ATTENDANCE]: "/attendance",
});

// Supported access levels

export const ACCESS_LEVELS = Object.freeze({
  CONTRIBUTOR: "contributor",
  VIEWER: "viewer",
});

// Human-readable access level labels

export const ACCESS_LEVEL_LABELS = Object.freeze({
  [ACCESS_LEVELS.CONTRIBUTOR]: "Contributor",
  [ACCESS_LEVELS.VIEWER]: "Viewer",
});

// Access level descriptions

export const ACCESS_LEVEL_DESCRIPTIONS = Object.freeze({
  [ACCESS_LEVELS.CONTRIBUTOR]:
    "View, create, update and delete records permitted by the assigned role.",

  [ACCESS_LEVELS.VIEWER]:
    "View records permitted by the assigned role without making changes.",
});

// Access level options for forms

export const ACCESS_LEVEL_OPTIONS = Object.values(
  ACCESS_LEVELS
).map((level) => ({
  value: level,
  label: ACCESS_LEVEL_LABELS[level],
  description: ACCESS_LEVEL_DESCRIPTIONS[level],
}));

// Suggested organisation types.
// These describe organisations rather than determine hierarchy.

export { ORGANIZATION_TYPES } from "./organizationConfig";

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

// Return a human-readable role label

export const getRoleLabel = (role) =>
  ROLE_LABELS[role] ?? "Unknown role";

// Return a human-readable access level label

export const getAccessLevelLabel = (level) =>
  ACCESS_LEVEL_LABELS[level] ?? "Not assigned";

// Check whether a role is supported

export const isValidRole = (role) =>
  Object.values(ROLES).includes(role);

// Check whether a role can be assigned to an organisation user

export const isValidOrganizationRole = (role) =>
  ORGANIZATION_ROLES.includes(role);

// Check whether an access level is supported

export const isValidAccessLevel = (level) =>
  Object.values(ACCESS_LEVELS).includes(level);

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