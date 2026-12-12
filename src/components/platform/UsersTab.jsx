import { useMemo, useState } from "react";
import {
  Users,
  UserPlus,
  Search,
  ChevronDown,
  UserRound,
  ShieldCheck,
  Eye,
  Building2,
  X,
} from "lucide-react";

import UserForm from "./UserForm";
import { createInvitation } from "../../Lib/invitationService";

import {
  ORGANIZATION_ROLE_OPTIONS,
  ACCESS_LEVEL_OPTIONS,
  ACCOUNT_STATUS,
  getRoleLabel,
  getAccessLevelLabel,
} from "../../Lib/accessConfig";

import {
  ORGANIZATION_STATUS,
} from "../../Lib/organizationConfig";

const FILTER_CLASS =
  "h-11 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15";

// User account status styles

const STATUS_STYLES = {
  [ACCOUNT_STATUS.ACTIVE]:
    "bg-success-soft text-success",

  [ACCOUNT_STATUS.PENDING]:
    "bg-warning-soft text-warning",

  [ACCOUNT_STATUS.SUSPENDED]:
    "bg-destructive-soft text-destructive",
};

const STATUS_OPTIONS = [
  { value: ACCOUNT_STATUS.ACTIVE, label: "Active" },
  { value: ACCOUNT_STATUS.PENDING, label: "Pending" },
  { value: ACCOUNT_STATUS.SUSPENDED, label: "Suspended" },
];

// Reusable filter dropdown

const FilterSelect = ({
  label,
  value,
  options,
  onChange,
}) => (
  <div className="relative min-w-0">
    <select
      aria-label={label}
      value={value}
      onChange={(event) =>
        onChange(event.target.value)
      }
      className={`${FILTER_CLASS} appearance-none pr-9`}
    >
      <option value="all">{label}</option>

      {options.map((option) => (
        <option
          key={option.value}
          value={option.value}
        >
          {option.label}
        </option>
      ))}
    </select>

    <ChevronDown
      size={15}
      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
    />
  </div>
);

// User avatar

const UserAvatar = ({ user }) => {
  const [failedImage, setFailedImage] = useState(null);

  const initials = (user.displayName || user.email || "")
    .trim()
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary text-sm font-semibold text-primary">
      {user.photoURL &&
      user.photoURL !== failedImage ? (
        <img
          src={user.photoURL}
          alt=""
          onError={() =>
            setFailedImage(user.photoURL)
          }
          className="h-full w-full object-cover"
        />
      ) : initials ? (
        initials
      ) : (
        <UserRound size={18} />
      )}
    </div>
  );
};

// User account status badge

const StatusBadge = ({ status }) => {
  const label =
    STATUS_OPTIONS.find(
      (option) => option.value === status
    )?.label ?? "Unknown";

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${
        STATUS_STYLES[status] ||
        "bg-muted text-muted-foreground"
      }`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
};

// User access level

const AccessLabel = ({ accessLevel }) => {
  const Icon =
    accessLevel === "contributor"
      ? ShieldCheck
      : accessLevel === "viewer"
        ? Eye
        : null;

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-sm text-muted-foreground">
      {Icon && <Icon size={15} />}
      {getAccessLevelLabel(accessLevel)}
    </span>
  );
};

// User summary metric

const Metric = ({ label, value, icon: Icon }) => (
  <div className="surface-card flex items-center gap-4 p-5">
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
      <Icon size={21} />
    </div>

    <div className="min-w-0">
      <p className="text-sm text-muted-foreground">
        {label}
      </p>

      <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
        {value}
      </p>
    </div>
  </div>
);

// Empty directory state

const EmptyUsers = ({
  filtered,
  canAddUser,
  onAddUser,
  onClearFilters,
}) => (
  <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
    <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-secondary text-primary">
      {filtered ? (
        <Search size={28} />
      ) : (
        <Users size={28} />
      )}
    </div>

    <h3 className="text-base font-semibold text-foreground">
      {filtered
        ? "No matching users"
        : "No users added yet"}
    </h3>

    <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
      {filtered
        ? "Try adjusting your search or filters."
        : "Add users and configure their roles and access permissions."}
    </p>

    {filtered ? (
      <button
        type="button"
        onClick={onClearFilters}
        className="mt-5 rounded-xl border border-input px-4 py-2.5 text-sm font-medium transition hover:bg-muted"
      >
        Clear filters
      </button>
    ) : canAddUser ? (
      <button
        type="button"
        onClick={onAddUser}
        className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
      >
        <UserPlus size={16} />
        Add user
      </button>
    ) : null}
  </div>
);

// Reusable organisation and platform users directory

const UsersTab = ({
  organization = null,
  organizations = [],
  users = [],
}) => {
  const scoped = Boolean(organization?.id);

  const [creating, setCreating] = useState(false);
  const [invitation, setInvitation] = useState(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [accessFilter, setAccessFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [organizationFilter, setOrganizationFilter] =
    useState("all");

  const organizationMap = useMemo(() => {
    const records = new Map(
      organizations.map((item) => [item.id, item])
    );

    if (organization?.id) {
      records.set(organization.id, organization);
    }

    return records;
  }, [organizations, organization]);

  const scopedUsers = useMemo(
    () =>
      scoped
        ? users.filter(
            (user) =>
              user.organizationId === organization.id
          )
        : users,
    [users, scoped, organization]
  );

  const stats = useMemo(
    () => ({
      total: scopedUsers.length,

      active: scopedUsers.filter(
        (user) =>
          user.status === ACCOUNT_STATUS.ACTIVE
      ).length,

      pending: scopedUsers.filter(
        (user) =>
          user.status === ACCOUNT_STATUS.PENDING
      ).length,

      suspended: scopedUsers.filter(
        (user) =>
          user.status === ACCOUNT_STATUS.SUSPENDED
      ).length,
    }),
    [scopedUsers]
  );

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();

    return scopedUsers
      .filter((user) => {
        const assignedOrganization =
          organizationMap.get(user.organizationId);

        const searchable = [
          user.displayName,
          user.email,
          getRoleLabel(user.role),
          getAccessLevelLabel(user.accessLevel),
          assignedOrganization?.name,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        return (
          (!term || searchable.includes(term)) &&
          (roleFilter === "all" ||
            user.role === roleFilter) &&
          (accessFilter === "all" ||
            user.accessLevel === accessFilter) &&
          (statusFilter === "all" ||
            user.status === statusFilter) &&
          (scoped ||
            organizationFilter === "all" ||
            user.organizationId === organizationFilter)
        );
      })
      .sort((a, b) =>
        (a.displayName || a.email || "").localeCompare(
          b.displayName || b.email || ""
        )
      );
  }, [
    scopedUsers,
    search,
    roleFilter,
    accessFilter,
    statusFilter,
    organizationFilter,
    organizationMap,
    scoped,
  ]);

  const hasFilters =
    Boolean(search.trim()) ||
    roleFilter !== "all" ||
    accessFilter !== "all" ||
    statusFilter !== "all" ||
    (!scoped && organizationFilter !== "all");

  const clearFilters = () => {
    setSearch("");
    setRoleFilter("all");
    setAccessFilter("all");
    setStatusFilter("all");
    setOrganizationFilter("all");
  };

  const canAddUser = scoped
    ? organization.status === ORGANIZATION_STATUS.ACTIVE
    : organizations.some(
        (item) =>
          item.status === ORGANIZATION_STATUS.ACTIVE
      );

  const organizationOptions = organizations
    .map((item) => ({
      value: item.id,
      label: item.name,
    }))
    .sort((a, b) =>
      a.label.localeCompare(b.label)
    );

  // Generate an invitation without creating a user account.
  const handleAddUser = async (values) => {
    const result = await createInvitation(values);
    setInvitation(result);
    setCreating(false);
  };

  // Keep the one-time link visible until explicitly dismissed.
  if (invitation) {
    return (
      <section className="surface-card space-y-5 p-6">
        <h2 className="text-xl font-semibold">Invitation generated</h2>
        <p className="text-sm text-muted-foreground">
          Share this link with {invitation.email}. No user account has been created yet.
        </p>
        <label className="grid gap-2 text-sm font-medium">
          Registration link
          <input
            readOnly
            value={invitation.invitationUrl}
            onFocus={(event) => event.target.select()}
            className={FILTER_CLASS}
          />
        </label>
        <p className="text-sm text-muted-foreground">
          Copy the link before leaving this page. It cannot be retrieved later.
        </p>
        <button
          type="button"
          onClick={() => setInvitation(null)}
          className="rounded-xl border border-input px-5 py-3 text-sm font-medium hover:bg-muted"
        >
          Back to users
        </button>
      </section>
    );
  }

  // Display the full-width user creation form.

  if (creating) {
    return (
      <UserForm
        organization={organization}
        organizations={organizations}
        onClose={() => setCreating(false)}
        onSubmit={handleAddUser}
      />
    );
  }

  return (
    <div className="w-full min-w-0 space-y-6">
      {/* Directory heading */}

      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1
            className={
              scoped
                ? "text-xl font-semibold text-foreground"
                : "page-heading"
            }
          >
            {scoped ? "Organisation users" : "Users"}
          </h1>

          <p className="mt-1 text-sm text-muted-foreground">
            {scoped
              ? `Manage users and access permissions for ${organization.name}.`
              : "Manage users, organisation assignments and access permissions across the platform."}
          </p>
        </div>

        <button
          type="button"
          disabled={!canAddUser}
          onClick={() => setCreating(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <UserPlus size={17} />
          Add user
        </button>
      </header>

      {/* User summary */}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Total users"
          value={stats.total}
          icon={Users}
        />

        <Metric
          label="Active users"
          value={stats.active}
          icon={ShieldCheck}
        />

        <Metric
          label="Pending users"
          value={stats.pending}
          icon={UserPlus}
        />

        <Metric
          label="Suspended users"
          value={stats.suspended}
          icon={UserRound}
        />
      </div>

      {/* Users directory */}

      <section className="surface-card overflow-hidden">
        <div className="border-b border-border p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
              <Users size={20} />
            </div>

            <div>
              <h2 className="font-semibold text-foreground">
                User directory
              </h2>

              <p className="mt-1 text-sm text-muted-foreground">
                {scoped
                  ? "Users assigned to this organisation."
                  : "All organisation user assignments."}
              </p>
            </div>
          </div>

          {/* Search and filters */}

          <div
            className={`mt-6 grid gap-3 sm:grid-cols-2 ${
              scoped
                ? "xl:grid-cols-[minmax(220px,2fr)_1fr_1fr_1fr]"
                : "xl:grid-cols-[minmax(220px,2fr)_1fr_1fr_1fr_1fr]"
            }`}
          >
            <div className="relative min-w-0">
              <Search
                size={17}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />

              <input
                type="search"
                aria-label="Search users"
                placeholder="Search users..."
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
                className={`${FILTER_CLASS} pl-10`}
              />
            </div>

            {!scoped && (
              <FilterSelect
                label="All organisations"
                value={organizationFilter}
                options={organizationOptions}
                onChange={setOrganizationFilter}
              />
            )}

            <FilterSelect
              label="All roles"
              value={roleFilter}
              options={ORGANIZATION_ROLE_OPTIONS}
              onChange={setRoleFilter}
            />

            <FilterSelect
              label="All access levels"
              value={accessFilter}
              options={ACCESS_LEVEL_OPTIONS}
              onChange={setAccessFilter}
            />

            <FilterSelect
              label="All statuses"
              value={statusFilter}
              options={STATUS_OPTIONS}
              onChange={setStatusFilter}
            />
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              <X size={14} />
              Clear filters
            </button>
          )}
        </div>

        {/* Directory table */}

        {filteredUsers.length === 0 ? (
          <EmptyUsers
            filtered={hasFilters}
            canAddUser={canAddUser}
            onAddUser={() => setCreating(true)}
            onClearFilters={clearFilters}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-6 py-4 font-medium">
                    User
                  </th>

                  {!scoped && (
                    <th className="px-6 py-4 font-medium">
                      Organisation
                    </th>
                  )}

                  <th className="px-6 py-4 font-medium">
                    Role
                  </th>

                  <th className="px-6 py-4 font-medium">
                    Access level
                  </th>

                  <th className="px-6 py-4 font-medium">
                    Status
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-border">
                {filteredUsers.map((user) => {
                  const assignedOrganization =
                    organizationMap.get(
                      user.organizationId
                    );

                  return (
                    <tr
                      key={
                        user.membershipId ||
                        user.id ||
                        `${user.organizationId}:${user.email}`
                      }
                      className="transition-colors hover:bg-muted/30"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <UserAvatar user={user} />

                          <div className="min-w-0">
                            <p className="font-medium text-foreground">
                              {user.displayName ||
                                user.email ||
                                "Unnamed user"}
                            </p>

                            {user.displayName &&
                              user.email && (
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {user.email}
                                </p>
                              )}
                          </div>
                        </div>
                      </td>

                      {!scoped && (
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <Building2 size={16} />

                            {assignedOrganization?.name ||
                              "Unknown organisation"}
                          </div>
                        </td>
                      )}

                      <td className="whitespace-nowrap px-6 py-4 font-medium">
                        {getRoleLabel(user.role)}
                      </td>

                      <td className="px-6 py-4">
                        <AccessLabel
                          accessLevel={user.accessLevel}
                        />
                      </td>

                      <td className="px-6 py-4">
                        <StatusBadge
                          status={user.status}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Directory footer */}

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4 sm:px-6">
          <p className="text-sm text-muted-foreground">
            Showing {filteredUsers.length} of{" "}
            {scopedUsers.length} users
          </p>
        </footer>
      </section>
    </div>
  );
};

export default UsersTab;