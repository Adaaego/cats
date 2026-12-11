import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Pencil,
  Globe2,
  Network,
  Mail,
  Phone,
  Church,
  Users,
  CalendarDays,
  Loader2,
  AlertCircle,
  ChevronRight,
} from "lucide-react";

import OrganizationForm from "./OrganizationForm";

import {
  ORGANIZATION_STATUS,
  getCountryLabel,
  getAdministrativeAreaLabel,
  getAdministrativeAreaName,
  getDenominationLabel,
  getEcclesiasticalAreaLabel,
  getOrganizationTypeLabel,
  getOrganizationTypeConfig,
  getOrganizationSizeLabel,
  getOrganizationStatusLabel,
} from "../../Lib/organizationConfig";

import {
  subscribeToOrganizations,
  getChildOrganizations,
  getOrganizationAdoption,
} from "../../Lib/organizationService";

const STATUS_STYLES = {
  active: "bg-emerald-50 text-emerald-700",
  inactive: "bg-amber-50 text-amber-700",
  archived: "bg-gray-100 text-gray-600",
};

// Format Firestore timestamps

const formatDate = (value) => {
  if (!value) return "—";

  const date =
    typeof value.toDate === "function"
      ? value.toDate()
      : new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-GH", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
};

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

// Reusable information card

const DetailCard = ({
  title,
  description,
  icon: Icon,
  children,
}) => (
  <section className="surface-card overflow-hidden">
    <div className="flex items-start gap-3 border-b border-gray-100 p-5">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon size={19} />
      </div>

      <div>
        <h2 className="section-heading">{title}</h2>

        {description && (
          <p className="mt-1 text-sm text-gray-500">
            {description}
          </p>
        )}
      </div>
    </div>

    <div className="p-5">{children}</div>
  </section>
);

// Individual information field

const DetailField = ({ label, value }) => (
  <div className="min-w-0 space-y-1">
    <dt className="text-xs font-medium text-gray-500">
      {label}
    </dt>

    <dd className="break-words text-sm font-medium text-gray-800">
      {value ?? "—"}
    </dd>
  </div>
);

// Organisation adoption metric

const Metric = ({ label, value }) => (
  <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-4">
    <p className="text-xs font-medium text-gray-500">
      {label}
    </p>

    <p className="mt-2 text-2xl font-semibold tabular-nums text-gray-900">
      {value ?? "—"}
    </p>
  </div>
);

// Organisation relationship row

const OrganizationLink = ({
  organization,
  onSelect,
}) => (
  <button
    type="button"
    disabled={!onSelect}
    onClick={() => onSelect?.(organization.id)}
    className="flex w-full items-center justify-between gap-3 rounded-xl border border-gray-100 p-3 text-left transition enabled:hover:border-primary/30 enabled:hover:bg-primary/5"
  >
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Building2 size={17} />
      </div>

      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-gray-800">
          {organization.name}
        </p>

        <p className="mt-1 text-xs text-gray-500">
          {getOrganizationTypeLabel(organization.type)}
        </p>
      </div>
    </div>

    <div className="flex shrink-0 items-center gap-2">
      <StatusBadge status={organization.status} />

      {onSelect && (
        <ChevronRight size={16} className="text-gray-400" />
      )}
    </div>
  </button>
);

const OrganizationDetails = ({
  organizationId,
  onBack,
  onViewOrganization,
}) => {
  const [organizations, setOrganizations] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [subscriptionVersion, setSubscriptionVersion] =
    useState(0);

  // Subscribe to organisation records

  useEffect(() => {
    const unsubscribe = subscribeToOrganizations(
      (records) => {
        setOrganizations(records);
        setLoadError("");
        setIsLoading(false);
      },
      (error) => {
        console.error("Error loading organisation:", error);

        setLoadError(
          "Unable to load organisation details."
        );

        setIsLoading(false);
      }
    );

    return unsubscribe;
  }, [subscriptionVersion]);

  // Dismiss success notifications

  useEffect(() => {
    if (!successMessage) return;

    const timeout = setTimeout(() => {
      setSuccessMessage("");
    }, 5000);

    return () => clearTimeout(timeout);
  }, [successMessage]);

  // Resolve the selected organisation and its relationships

  const organizationMap = useMemo(
    () =>
      new Map(
        organizations.map((item) => [item.id, item])
      ),
    [organizations]
  );

  const organization =
    organizationMap.get(organizationId) ?? null;

  const parent = organization?.parentId
    ? organizationMap.get(organization.parentId)
    : null;

  const ancestors = useMemo(
    () =>
      (organization?.ancestorIds ?? [])
        .map((id) => organizationMap.get(id))
        .filter(Boolean),
    [organization, organizationMap]
  );

  const children = useMemo(
    () =>
      organization
        ? getChildOrganizations(
            organizations,
            organization.id
          )
        : [],
    [organizations, organization]
  );

  const adoption = useMemo(
    () =>
      organization
        ? getOrganizationAdoption(
            organization,
            organizations
          )
        : null,
    [organizations, organization]
  );

  const typeConfig = getOrganizationTypeConfig(
    organization?.type,
    organization?.denomination
  );

  const ecclesiasticalAreaLabel =
    typeConfig.ecclesiasticalAreaType
      ? getOrganizationTypeLabel(
          typeConfig.ecclesiasticalAreaType
        )
      : "Ecclesiastical Area";

  // Retry failed subscriptions

  const handleRetry = () => {
    setIsLoading(true);
    setLoadError("");
    setSubscriptionVersion((previous) => previous + 1);
  };

  // Handle successful organisation updates

  const handleEditSuccess = () => {
    setIsEditing(false);
    setSuccessMessage(
      "Organisation updated successfully."
    );
  };

  // Navigate to another organisation

  const handleViewOrganization = (id) => {
    setIsEditing(false);
    setSuccessMessage("");
    onViewOrganization?.(id);
  };

  // Loading state

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24">
        <Loader2
          size={26}
          className="animate-spin text-primary"
        />

        <p className="text-sm text-gray-500">
          Loading organisation details...
        </p>
      </div>
    );
  }

  // Error or missing organisation state

  if (loadError || !organization) {
    return (
      <div className="surface-card flex flex-col items-center justify-center gap-4 p-10 text-center">
        <AlertCircle size={30} className="text-gray-400" />

        <h2 className="section-heading">
          {loadError
            ? "Unable to load organisation"
            : "Organisation not found"}
        </h2>

        <p className="text-sm text-gray-500">
          {loadError ||
            "This organisation could not be found."}
        </p>

        <div className="flex flex-wrap justify-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700"
            >
              Go Back
            </button>
          )}

          {loadError && (
            <button
              type="button"
              onClick={handleRetry}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white"
            >
              Try Again
            </button>
          )}
        </div>
      </div>
    );
  }

  // Organisation editing form

  if (isEditing) {
    return (
      <OrganizationForm
        key={organization.id}
        organization={organization}
        organizations={organizations}
        onClose={() => setIsEditing(false)}
        onSuccess={handleEditSuccess}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Back navigation */}

      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 transition hover:text-primary"
        >
          <ArrowLeft size={17} />
          Back to Organisations
        </button>
      )}

      {/* Organisation header */}

      <div className="surface-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Building2 size={27} />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="page-heading">
                  {organization.name}
                </h1>

                <StatusBadge status={organization.status} />
              </div>

              <p className="mt-2 text-sm text-gray-500">
                {[
                  getDenominationLabel(
                    organization.denomination
                  ),
                  getOrganizationTypeLabel(
                    organization.type
                  ),
                  getCountryLabel(
                    organization.countryCode
                  ),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>

          {organization.status !==
            ORGANIZATION_STATUS.ARCHIVED && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:border-primary/30 hover:text-primary"
            >
              <Pencil size={16} />
              Edit Organisation
            </button>
          )}
        </div>

        {/* Organisation hierarchy breadcrumb */}

        {ancestors.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4 text-xs text-gray-500">
            {ancestors.map((ancestor) => (
              <div
                key={ancestor.id}
                className="flex items-center gap-2"
              >
                <button
                  type="button"
                  disabled={!onViewOrganization}
                  onClick={() =>
                    handleViewOrganization(ancestor.id)
                  }
                  className="enabled:hover:text-primary"
                >
                  {ancestor.name}
                </button>

                <ChevronRight size={13} />
              </div>
            ))}

            <span className="font-medium text-gray-800">
              {organization.name}
            </span>
          </div>
        )}
      </div>

      {/* Success notification */}

      {successMessage && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700"
        >
          {successMessage}
        </div>
      )}

      {/* Affiliated church adoption */}

      {typeConfig.requiresChurchCount && adoption && (
        <DetailCard
          title="Platform Adoption"
          description="Track affiliated churches registered on the platform."
          icon={Church}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Metric
              label="Affiliated Churches"
              value={organization.declaredChurchCount}
            />

            <Metric
              label="Registered Churches"
              value={adoption.registeredChurchCount}
            />

            <Metric
              label="Platform Adoption"
              value={
                adoption.adoptionPercentage != null
                  ? `${adoption.adoptionPercentage}%`
                  : "—"
              }
            />
          </div>
        </DetailCard>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        {/* Organisation profile */}

        <DetailCard
          title="Organisation Information"
          description="Identity and operational classification."
          icon={Building2}
        >
          <dl className="grid grid-cols-2 gap-x-4 gap-y-6">
            <DetailField
              label="Organisation Name"
              value={organization.name}
            />

            <DetailField
              label="Organisation Type"
              value={getOrganizationTypeLabel(
                organization.type
              )}
            />

            <DetailField
              label="Denomination"
              value={getDenominationLabel(
                organization.denomination
              )}
            />

            <DetailField
              label="Status"
              value={getOrganizationStatusLabel(
                organization.status
              )}
            />

            {typeConfig.requiresSize && (
              <DetailField
                label="Organisation Size"
                value={
                  getOrganizationSizeLabel(
                    organization.size
                  ) || "—"
                }
              />
            )}

            {typeConfig.requiresChurchCount && (
              <DetailField
                label="Affiliated Churches"
                value={organization.declaredChurchCount}
              />
            )}
          </dl>
        </DetailCard>

        {/* Geographical information */}

        <DetailCard
          title="Location"
          description="Geographical and ecclesiastical information."
          icon={Globe2}
        >
          <dl className="grid grid-cols-2 gap-x-4 gap-y-6">
            <DetailField
              label="Country"
              value={
                getCountryLabel(
                  organization.countryCode
                ) || "—"
              }
            />

            <DetailField
              label={getAdministrativeAreaLabel(
                organization.countryCode
              )}
              value={
                getAdministrativeAreaName(
                  organization.countryCode,
                  organization.administrativeArea
                ) || "—"
              }
            />

            {(typeConfig.requiresEcclesiasticalArea ||
              organization.ecclesiasticalArea) && (
              <DetailField
                label={ecclesiasticalAreaLabel}
                value={
                  getEcclesiasticalAreaLabel(
                    organization.countryCode,
                    organization.denomination,
                    organization.ecclesiasticalArea
                  ) || "—"
                }
              />
            )}
          </dl>
        </DetailCard>

        {/* Contact information */}

        <DetailCard
          title="Contact Information"
          description="Official organisation contact details."
          icon={Phone}
        >
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <Mail
                size={17}
                className="mt-1 shrink-0 text-gray-400"
              />

              <div className="min-w-0">
                <p className="text-xs text-gray-500">
                  Email Address
                </p>

                <p className="mt-1 break-words text-sm font-medium text-gray-800">
                  {organization.contactEmail ||
                    "Not provided"}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Phone
                size={17}
                className="mt-1 shrink-0 text-gray-400"
              />

              <div>
                <p className="text-xs text-gray-500">
                  Phone Number
                </p>

                <p className="mt-1 text-sm font-medium text-gray-800">
                  {organization.contactPhone ||
                    "Not provided"}
                </p>
              </div>
            </div>
          </div>
        </DetailCard>

        {/* Record information */}

        <DetailCard
          title="Record Information"
          description="Organisation registration and update dates."
          icon={CalendarDays}
        >
          <dl className="grid grid-cols-2 gap-x-4 gap-y-6">
            <DetailField
              label="Date Registered"
              value={formatDate(organization.createdAt)}
            />

            <DetailField
              label="Last Updated"
              value={formatDate(organization.updatedAt)}
            />

            <DetailField
              label="Organisation Structure"
              value={
                organization.parentId
                  ? "Affiliated"
                  : "Independent"
              }
            />
          </dl>
        </DetailCard>
      </div>

      {/* Organisation relationships */}

      <DetailCard
        title="Organisation Hierarchy"
        description="Parent and directly affiliated organisations."
        icon={Network}
      >
        <div className="space-y-6">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-gray-800">
              Parent Organisation
            </h3>

            {parent ? (
              <OrganizationLink
                organization={parent}
                onSelect={
                  onViewOrganization
                    ? handleViewOrganization
                    : undefined
                }
              />
            ) : (
              <p className="rounded-lg bg-gray-50 p-4 text-sm text-gray-500">
                {organization.parentId
                  ? "Parent organisation unavailable."
                  : "This is an independent organisation."}
              </p>
            )}
          </div>

          <div className="space-y-3 border-t border-gray-100 pt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-gray-800">
                Directly Affiliated Organisations
              </h3>

              <span className="text-xs font-medium text-gray-500">
                {children.length} registered
              </span>
            </div>

            {children.length > 0 ? (
              <div className="space-y-2">
                {children.map((child) => (
                  <OrganizationLink
                    key={child.id}
                    organization={child}
                    onSelect={
                      onViewOrganization
                        ? handleViewOrganization
                        : undefined
                    }
                  />
                ))}
              </div>
            ) : (
              <p className="rounded-lg bg-gray-50 p-4 text-sm text-gray-500">
                No directly affiliated organisations
                registered.
              </p>
            )}
          </div>
        </div>
      </DetailCard>

      {/* User management placeholder */}

      <DetailCard
        title="Organisation Users"
        description="Administrators and attendance officers assigned to this organisation."
        icon={Users}
      >
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-200 px-5 py-8 text-center">
          <Users size={25} className="mb-3 text-gray-400" />

          <p className="text-sm font-medium text-gray-700">
            User management coming soon
          </p>

          <p className="mt-1 text-xs text-gray-500">
            Assigned users will appear here once user
            management is connected.
          </p>
        </div>
      </DetailCard>
    </div>
  );
};

export default OrganizationDetails;