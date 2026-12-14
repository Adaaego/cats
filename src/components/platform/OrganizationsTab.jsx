import { resolveOrganizationLogo } from "../../Lib/organizationLogo";
import { useEffect, useMemo, useState } from "react";
import {
  Building2,
  Plus,
  Search,
  CheckCircle2,
  CircleMinus,
  Archive,
  Pencil,
  ChevronDown,
  Church,
  RotateCcw,
  Loader2,
  AlertCircle,
  Network,
} from "lucide-react";

import OrganizationForm from "./OrganizationForm";

import {
  COUNTRIES,
  DENOMINATIONS,
  ORGANIZATION_TYPES,
  ORGANIZATION_STATUS,
  ORGANIZATION_STATUS_OPTIONS,
  getCountryLabel,
  getDenominationLabel,
  getOrganizationTypeLabel,
  getOrganizationSizeLabel,
  getOrganizationStatusLabel,
  getAdministrativeAreaName,
} from "../../Lib/organizationConfig";

import {
  subscribeToOrganizations,
  updateOrganizationStatus,
} from "../../Lib/organizationService";

const FILTER_CLASS =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15";

const DEFAULT_FILTERS = {
  search: "",
  type: "",
  denomination: "",
  countryCode: "",
  status: "",
};

const STATUS_STYLES = {
  active: "bg-emerald-50 text-emerald-700",
  inactive: "bg-amber-50 text-amber-700",
  archived: "bg-gray-100 text-muted-foreground",
};

// Organisation summary card

const SummaryCard = ({ label, value, icon: Icon }) => (
  <div className="surface-card flex items-center justify-between gap-4 p-5">
    <div>
      <p className="text-sm font-medium text-muted-foreground">
        {label}
      </p>

      <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
        {value}
      </p>
    </div>

    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
      <Icon size={21} />
    </div>
  </div>
);

// Organisation status indicator

const StatusBadge = ({ status }) => (
  <span
    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
      STATUS_STYLES[status] || STATUS_STYLES.archived
    }`}
  >
    {getOrganizationStatusLabel(status)}
  </span>
);

// Reusable filter selection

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
    onChange={(event) => onChange(event.target.value)}
    className={`${FILTER_CLASS} appearance-none pr-9`}
  >
    <option value="">{label}</option>

    {options.map((option) => (
      <option key={option.value} value={option.value}>
        {option.label}
      </option>
    ))}
  </select>
  <ChevronDown size={15} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
  </div>
);

// Display organisation branding when available, with a safe visual fallback.
const OrganizationAvatar = ({ organization }) => {
  const [failedUrl, setFailedUrl] = useState(null);
  const url = organization.logoUrl;
  const Icon = ["parish", "church", "branch"].includes(organization.type)
    ? Church : Building2;
  return (
    <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-secondary text-primary">
      {typeof url === "string" && url.startsWith("https://") && failedUrl !== url ? (
        <img src={url} alt="" className="size-full object-contain p-1" onError={() => setFailedUrl(url)} />
      ) : <Icon size={20} />}
    </span>
  );
};

// Organisation table action

const ActionButton = ({
  icon: Icon,
  label,
  onClick,
  disabled = false,
  destructive = false,
}) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    onClick={onClick}
    disabled={disabled}
    className={`rounded-lg p-2 transition disabled:cursor-not-allowed disabled:opacity-40 ${
      destructive
        ? "text-muted-foreground hover:bg-red-50 hover:text-red-600"
        : "text-muted-foreground hover:bg-primary/10 hover:text-primary"
    }`}
  >
    <Icon size={17} />
  </button>
);

// Organisation status confirmation

const StatusConfirmation = ({
  organization,
  status,
  isSubmitting,
  error,
  onCancel,
  onConfirm,
}) => {
  const actions = {
    active: "Activate",
    inactive: "Deactivate",
    archived: "Archive",
  };

  const descriptions = {
    active:
      "This organisation will be marked as active.",
    inactive:
      "This organisation will be marked as inactive. Active child organisations must be deactivated first.",
    archived:
      "This organisation will be archived. Its existing records will be retained.",
  };

  const action = actions[status];

  return (
    <div className="surface-card space-y-5 border border-border p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
          <AlertCircle size={21} />
        </div>

        <div>
          <h3 className="font-semibold text-foreground">
            {action} Organisation
          </h3>

          <p className="mt-1 text-sm text-muted-foreground">
            Are you sure you want to {action.toLowerCase()}{" "}
            <strong>{organization.name}</strong>?
          </p>

          <p className="mt-2 text-sm text-muted-foreground">
            {descriptions[status]}
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      <div className="flex justify-end gap-3">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={onCancel}
          className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
        >
          Cancel
        </button>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={onConfirm}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50 ${
            status === ORGANIZATION_STATUS.ARCHIVED
              ? "bg-destructive text-destructive-foreground hover:opacity-90"
              : "bg-primary hover:opacity-90"
          }`}
        >
          {isSubmitting && (
            <Loader2 size={15} className="animate-spin" />
          )}

          {isSubmitting ? "Updating..." : action}
        </button>
      </div>
    </div>
  );
};

const OrganizationsTab = ({
  onViewOrganization,
  onViewTree,
}) => {
  const [organizations, setOrganizations] = useState([]);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [subscriptionVersion, setSubscriptionVersion] =
    useState(0);

  const [form, setForm] = useState(null);
  const [statusChange, setStatusChange] = useState(null);
  const [isUpdatingStatus, setIsUpdatingStatus] =
    useState(false);

  const [statusError, setStatusError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Subscribe to organisation records

  useEffect(() => {
    const unsubscribe = subscribeToOrganizations(
      (records) => {
        setOrganizations(records);
        setLoadError("");
        setIsLoading(false);
      },
      (error) => {
        console.error("Error loading organisations:", error);

        setLoadError(
          "Unable to load organisations. Please try again."
        );

        setIsLoading(false);
      }
    );

    return unsubscribe;
  }, [subscriptionVersion]);

  // Automatically dismiss success notifications

  useEffect(() => {
    if (!successMessage) return;

    const timeout = setTimeout(() => {
      setSuccessMessage("");
    }, 5000);

    return () => clearTimeout(timeout);
  }, [successMessage]);

  // Calculate organisation summary metrics

  const summary = useMemo(
    () => ({
      total: organizations.length,

      active: organizations.filter(
        (item) => item.status === ORGANIZATION_STATUS.ACTIVE
      ).length,

      inactive: organizations.filter(
        (item) =>
          item.status === ORGANIZATION_STATUS.INACTIVE
      ).length,

      archived: organizations.filter(
        (item) =>
          item.status === ORGANIZATION_STATUS.ARCHIVED
      ).length,
    }),
    [organizations]
  );

  // Resolve parent organisation names

  const organizationMap = useMemo(
    () =>
      new Map(
        organizations.map((organization) => [
          organization.id,
          organization,
        ])
      ),
    [organizations]
  );

  // Apply search and organisation filters

  const filteredOrganizations = useMemo(() => {
    const search = filters.search.trim().toLowerCase();

    return organizations.filter((organization) => {
      const parentName =
        organizationMap.get(organization.parentId)?.name ||
        "";

      const searchableText = [
        organization.name,
        parentName,
        getOrganizationTypeLabel(organization.type),
        getDenominationLabel(organization.denomination),
        getCountryLabel(organization.countryCode),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return (
        (!search || searchableText.includes(search)) &&
        (!filters.type ||
          organization.type === filters.type) &&
        (!filters.denomination ||
          organization.denomination ===
            filters.denomination) &&
        (!filters.countryCode ||
          organization.countryCode === filters.countryCode) &&
        (!filters.status ||
          organization.status === filters.status)
      );
    });
  }, [organizations, organizationMap, filters]);

  const typeCounts = useMemo(() => {
    const counts = new Map();
    organizations.forEach(({ type }) => counts.set(type, (counts.get(type) || 0) + 1));
    return counts;
  }, [organizations]);

  const hasFilters = Object.values(filters).some(Boolean);

  // Update individual filters

  const handleFilterChange = (field, value) => {
    setFilters((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  // Retry failed subscriptions

  const handleRetry = () => {
    setIsLoading(true);
    setLoadError("");
    setSubscriptionVersion((previous) => previous + 1);
  };

  // Open the organisation creation form

  const handleCreate = () => {
    setStatusChange(null);
    setSuccessMessage("");
    setForm({ organization: null });
  };

  // Open the organisation editing form

  const handleEdit = (organization) => {
    setStatusChange(null);
    setSuccessMessage("");
    setForm({ organization });
  };

  // Handle successful form submissions

  const handleFormSuccess = () => {
    setSuccessMessage(
      form?.organization
        ? "Organisation updated successfully."
        : "Organisation created successfully."
    );

    setForm(null);
  };

  // Request an organisation status change

  const handleStatusRequest = (organization, status) => {
    setForm(null);
    setStatusError("");
    setSuccessMessage("");
    setStatusChange({ organization, status });
  };

  // Confirm and submit the status change

  const handleStatusConfirm = async () => {
    if (!statusChange || isUpdatingStatus) return;

    setIsUpdatingStatus(true);
    setStatusError("");

    try {
      await updateOrganizationStatus(
        statusChange.organization.id,
        statusChange.status
      );

      setSuccessMessage(
        "Organisation status updated successfully."
      );

      setStatusChange(null);
    } catch (error) {
      console.error("Error updating organisation status:", error);

      setStatusError(
        error.message ||
          "Unable to update organisation status."
      );
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Render the organisation form

  if (form) {
    return (
      <OrganizationForm
        key={form.organization?.id || "create"}
        organization={form.organization}
        organizations={organizations}
        onClose={() => setForm(null)}
        onSuccess={handleFormSuccess}
      />
    );
  }

  return (
    <div className="w-full space-y-6">
      {/* Page header */}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="page-heading">Organisations</h1>

          <p className="page-description">
            Manage registered organisations and their
            relationships across the platform.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {onViewTree && (
            <button
              type="button"
              onClick={() => onViewTree(organizations)}
              disabled={isLoading || Boolean(loadError)}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
            >
              <Network size={17} />
              Hierarchy
            </button>
          )}

          <button
            type="button"
            onClick={handleCreate}
            disabled={
              isLoading ||
              Boolean(loadError) ||
              isUpdatingStatus
            }
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
          >
            <Plus size={18} />
            Create Organisation
          </button>
        </div>
      </div>

      {/* Success notification */}

      {successMessage && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700"
        >
          <CheckCircle2 size={18} />
          {successMessage}
        </div>
      )}

      {/* Status confirmation */}

      {statusChange && (
        <StatusConfirmation
          organization={statusChange.organization}
          status={statusChange.status}
          isSubmitting={isUpdatingStatus}
          error={statusError}
          onCancel={() => setStatusChange(null)}
          onConfirm={handleStatusConfirm}
        />
      )}

      {/* Organisation summary */}

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <SummaryCard
          label="Total Organisations"
          value={
            isLoading || loadError ? "—" : summary.total
          }
          icon={Building2}
        />

        <SummaryCard
          label="Active"
          value={
            isLoading || loadError ? "—" : summary.active
          }
          icon={CheckCircle2}
        />

        <SummaryCard
          label="Inactive"
          value={
            isLoading || loadError ? "—" : summary.inactive
          }
          icon={CircleMinus}
        />

        <SummaryCard
          label="Archived"
          value={
            isLoading || loadError ? "—" : summary.archived
          }
          icon={Archive}
        />
      </div>

      {/* Organisation directory */}

      <div className="surface-card overflow-hidden">
        <div className="space-y-4 border-b border-border p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="section-heading">
                Organisation Directory
              </h2>

              <p className="mt-1 text-sm text-muted-foreground">
                View and manage registered organisations.
              </p>
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={() => setFilters(DEFAULT_FILTERS)}
                className="text-sm font-medium text-primary hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>

          {/* Type navigation and directory filters */}
          <div className="flex gap-1 overflow-x-auto border-b border-border" aria-label="Organisation types" role="group">
            {[{ value: "", label: "All organisations" }, ...ORGANIZATION_TYPES.filter(option => typeCounts.has(option.value) || filters.type === option.value)].map(option => (
              <button key={option.value} type="button" aria-pressed={filters.type === option.value}
                onClick={() => handleFilterChange("type", option.value)}
                className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium transition ${filters.type === option.value ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
                {option.label}
                <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs tabular-nums">{option.value ? typeCounts.get(option.value) || 0 : organizations.length}</span>
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(240px,2fr)_repeat(3,minmax(0,1fr))]">
            <div className="relative">
              <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input type="search" aria-label="Search organisations" placeholder="Search organisations..." value={filters.search} onChange={event => handleFilterChange("search", event.target.value)} className={`${FILTER_CLASS} pl-10`} />
            </div>
            <FilterSelect label="All denominations" options={DENOMINATIONS} value={filters.denomination} onChange={value => handleFilterChange("denomination", value)} />
            <FilterSelect label="All countries" options={COUNTRIES} value={filters.countryCode} onChange={value => handleFilterChange("countryCode", value)} />
            <FilterSelect label="All statuses" options={ORGANIZATION_STATUS_OPTIONS} value={filters.status} onChange={value => handleFilterChange("status", value)} />
          </div>
        </div>

        {/* Loading state */}

        {isLoading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-20">
            <Loader2
              size={25}
              className="animate-spin text-primary"
            />

            <p className="text-sm text-muted-foreground">
              Loading organisations...
            </p>
          </div>
        ) : loadError ? (
          /* Error state */

          <div className="flex flex-col items-center justify-center gap-3 px-5 py-16 text-center">
            <AlertCircle
              size={28}
              className="text-red-500"
            />

            <p className="text-sm text-muted-foreground">
              {loadError}
            </p>

            <button
              type="button"
              onClick={handleRetry}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              Try Again
            </button>
          </div>
        ) : filteredOrganizations.length === 0 ? (
          /* Empty state */

          <div className="flex flex-col items-center justify-center px-5 py-16 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Building2 size={26} />
            </div>

            <h3 className="font-semibold text-foreground">
              {hasFilters
                ? "No matching organisations"
                : "No organisations yet"}
            </h3>

            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              {hasFilters
                ? "Try adjusting your search or filters."
                : "Create your first organisation to begin managing the platform."}
            </p>

            <button
              type="button"
              disabled={isUpdatingStatus}
              onClick={
                hasFilters
                  ? () => setFilters(DEFAULT_FILTERS)
                  : handleCreate
              }
              className="mt-5 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {hasFilters
                ? "Clear Filters"
                : "Create Organisation"}
            </button>
          </div>
        ) : (
          /* Organisation table */

          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs font-medium text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-5 py-3">
                      Organisation
                    </th>

                    <th scope="col" className="px-4 py-3">
                      Type
                    </th>

                    <th scope="col" className="px-4 py-3">
                      Location
                    </th>

                    <th scope="col" className="px-4 py-3">
                      Parent Organisation
                    </th>

                    <th scope="col" className="px-4 py-3">
                      Size
                    </th>

                    <th scope="col" className="px-4 py-3">
                      Status
                    </th>

                    <th
                      scope="col"
                      className="px-5 py-3 text-right"
                    >
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-border">
                  {filteredOrganizations.map(
                    (organization) => {
                      const parent = organizationMap.get(
                        organization.parentId
                      );

                      const isActive =
                        organization.status ===
                        ORGANIZATION_STATUS.ACTIVE;

                      const isArchived =
                        organization.status ===
                        ORGANIZATION_STATUS.ARCHIVED;

                      return (
                        <tr
                          key={organization.id}
                          className="transition hover:bg-muted/40"
                        >
                          <td className="px-5 py-4">
                            <div className="flex items-center gap-3">
                              {onViewOrganization ? (
                                <button type="button" disabled={isUpdatingStatus} onClick={() => onViewOrganization(organization.id)} className="group flex items-center gap-3 text-left disabled:opacity-50">
                                  <OrganizationAvatar organization={{...organization, logoUrl: resolveOrganizationLogo(organization, organizationMap)?.logoUrl}} />
                                  <span className="min-w-0">
                                    <span className="block font-semibold text-primary group-hover:underline">{organization.name}</span>
                                    <span className="mt-1 block text-xs text-muted-foreground">{getDenominationLabel(organization.denomination)}{organization.contactEmail ? ` · ${organization.contactEmail}` : ""}</span>
                                  </span>
                                </button>
                              ) : (
                                <><OrganizationAvatar organization={{...organization, logoUrl: resolveOrganizationLogo(organization, organizationMap)?.logoUrl}} /><span className="font-semibold">{organization.name}</span></>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-4 text-muted-foreground">
                            {getOrganizationTypeLabel(
                              organization.type
                            )}
                          </td>

                          <td className="px-4 py-4">
                            <p className="text-foreground">
                              {getCountryLabel(
                                organization.countryCode
                              ) || "—"}
                            </p>

                            {organization.administrativeArea && (
                              <p className="mt-1 text-xs text-muted-foreground">
                                {getAdministrativeAreaName(
                                  organization.countryCode,
                                  organization.administrativeArea
                                )}
                              </p>
                            )}
                          </td>

                          <td className="px-4 py-4 text-muted-foreground">
                            {parent?.name ||
                              (organization.parentId
                                ? "Unavailable"
                                : "Independent")}
                          </td>

                          <td className="px-4 py-4 text-muted-foreground">
                            {getOrganizationSizeLabel(
                              organization.size
                            ) || "—"}
                          </td>

                          <td className="px-4 py-4">
                            <StatusBadge
                              status={organization.status}
                            />
                          </td>

                          <td className="px-5 py-4">
                            <div className="flex items-center justify-end gap-1">
                              {!isArchived && (
                                <ActionButton
                                  icon={Pencil}
                                  label="Edit organisation"
                                  disabled={isUpdatingStatus}
                                  onClick={() =>
                                    handleEdit(organization)
                                  }
                                />
                              )}

                              {isActive ? (
                                <ActionButton
                                  icon={CircleMinus}
                                  label="Deactivate organisation"
                                  disabled={isUpdatingStatus}
                                  onClick={() =>
                                    handleStatusRequest(
                                      organization,
                                      ORGANIZATION_STATUS.INACTIVE
                                    )
                                  }
                                />
                              ) : (
                                <ActionButton
                                  icon={RotateCcw}
                                  label={
                                    isArchived
                                      ? "Restore organisation"
                                      : "Activate organisation"
                                  }
                                  disabled={isUpdatingStatus}
                                  onClick={() =>
                                    handleStatusRequest(
                                      organization,
                                      ORGANIZATION_STATUS.ACTIVE
                                    )
                                  }
                                />
                              )}

                              {!isArchived && (
                                <ActionButton
                                  icon={Archive}
                                  label="Archive organisation"
                                  destructive
                                  disabled={isUpdatingStatus}
                                  onClick={() =>
                                    handleStatusRequest(
                                      organization,
                                      ORGANIZATION_STATUS.ARCHIVED
                                    )
                                  }
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    }
                  )}
                </tbody>
              </table>
            </div>

            {/* Directory record count */}

            <div className="border-t border-border px-5 py-4 text-sm text-muted-foreground">
              Showing {filteredOrganizations.length} of{" "}
              {organizations.length} organisations
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default OrganizationsTab;