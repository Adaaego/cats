import { ROLES, ACCESS_LEVELS, ACCESS_SCOPE } from "./accessConfig";

// Workspace types are independent of the user's role.
export const WORKSPACE_TYPES = Object.freeze({
  PLATFORM: "platform",
  OPERATIONAL: "operational",
  MONITORING: "monitoring",
});

const operationalTypes = ["parish", "church", "branch"];
const monitoringTypes = ["global", "continental", "regional", "national", "province", "diocese", "district"];

export function getWorkspaceType(organizationType) {
  if (operationalTypes.includes(organizationType)) return WORKSPACE_TYPES.OPERATIONAL;
  if (monitoringTypes.includes(organizationType)) return WORKSPACE_TYPES.MONITORING;
  return null;
}

export const PERMISSIONS = Object.freeze({
  FINANCE_READ: "finance.read",
  FINANCE_CREATE: "finance.create",
  FINANCE_EDIT: "finance.edit",
  FINANCE_DELETE: "finance.delete",
  OWN_SUBMISSIONS_READ: "submissions.own.read",
  ACCOUNTS_READ: "accounts.read",
  ACCOUNTS_MANAGE: "accounts.manage",
  BUDGET_MANAGE: "budget.manage",
  OBLIGATIONS_MANAGE: "obligations.manage",
  MEMBERS_READ: "members.read",
  MEMBERS_CREATE: "members.create",
  MEMBERS_EDIT: "members.edit",
  MEMBERS_DELETE: "members.delete",
  ATTENDANCE_READ: "attendance.read",
  ATTENDANCE_CREATE: "attendance.create",
  ATTENDANCE_EDIT: "attendance.edit",
  ATTENDANCE_DELETE: "attendance.delete",
  STATISTICS_READ: "statistics.read",
  MONITORING_READ: "monitoring.read",
});

const P = PERMISSIONS;
const adminRead = [P.FINANCE_READ, P.OWN_SUBMISSIONS_READ, P.ACCOUNTS_READ, P.MEMBERS_READ, P.ATTENDANCE_READ, P.STATISTICS_READ];
const attendanceRead = [P.MEMBERS_READ, P.ATTENDANCE_READ, P.STATISTICS_READ];
const attendanceWrite = [P.MEMBERS_CREATE, P.MEMBERS_EDIT, P.ATTENDANCE_CREATE, P.ATTENDANCE_EDIT];
const readPermissions = {
  [ROLES.ADMIN]: adminRead,
  [ROLES.DATA_ENTRY]: [P.OWN_SUBMISSIONS_READ],
  [ROLES.ATTENDANCE]: attendanceRead,
};
const writePermissions = {
  [ROLES.ADMIN]: [P.FINANCE_CREATE, P.FINANCE_EDIT, P.FINANCE_DELETE, P.MEMBERS_DELETE, P.ATTENDANCE_DELETE, P.ACCOUNTS_MANAGE, P.BUDGET_MANAGE, P.OBLIGATIONS_MANAGE, ...attendanceWrite],
  [ROLES.DATA_ENTRY]: [P.FINANCE_CREATE, P.ACCOUNTS_READ],
  [ROLES.ATTENDANCE]: [P.MEMBERS_CREATE, P.ATTENDANCE_CREATE, P.ATTENDANCE_EDIT],
};

// UI permissions only. Firestore rules and callable functions must enforce access independently.
export function getPermissions({ role, accessLevel, workspaceType, accessScope } = {}) {
  if (!Object.values(ACCESS_LEVELS).includes(accessLevel)) return [];
  if (workspaceType === WORKSPACE_TYPES.MONITORING) {
    return role === ROLES.ADMIN && accessScope === ACCESS_SCOPE.SUBTREE
      ? [P.MONITORING_READ, P.FINANCE_READ, P.STATISTICS_READ] : [];
  }
  if (workspaceType !== WORKSPACE_TYPES.OPERATIONAL || accessScope !== ACCESS_SCOPE.OWN) return [];
  return [...(readPermissions[role] ?? []), ...(accessLevel === ACCESS_LEVELS.CONTRIBUTOR ? writePermissions[role] ?? [] : [])];
}

export function can(context, permission) {
  return getPermissions(context).includes(permission);
}
