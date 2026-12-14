import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  Plus,
  Building2,
  Pencil,
  Globe2,
  Network,
  Mail,
  Phone,
  Church,
  CalendarDays,
  Loader2,
  AlertCircle,
  ChevronRight,
} from "lucide-react";

import OrganizationForm from "./OrganizationForm";
import UsersTab from "./UsersTab";
import InvitationsTab from "./InvitationsTab";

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
  getOrganizationHierarchyStats,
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
    <div className="flex items-start gap-3 border-b border-border p-5 sm:p-6">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon size={19} />
      </div>

      <div>
        <h2 className="section-heading">{title}</h2>

        {description && (
          <p className="mt-1 text-sm text-muted-foreground">
            {description}
          </p>
        )}
      </div>
    </div>

    <div className="p-5 sm:p-6">{children}</div>
  </section>
);

// Individual information field

const DetailField = ({ label, value }) => (
  <div className="min-w-0 space-y-1">
    <dt className="text-xs font-medium text-muted-foreground">
      {label}
    </dt>

    <dd className="break-words text-sm font-medium text-foreground">
      {value ?? "—"}
    </dd>
  </div>
);

// Organisation adoption metric

const Metric = ({ label, value }) => (
  <div className="rounded-xl border border-border bg-card p-4">
    <p className="text-xs font-medium text-muted-foreground">
      {label}
    </p>

    <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
      {value ?? "—"}
    </p>
  </div>
);

// Display the organisation logo with a fallback for missing or invalid images.
const OrganizationLogo = ({ organization, large = false }) => {
  const [failedUrl, setFailedUrl] = useState(null);
  const url = organization.logoUrl;
  const Icon = ["parish", "church", "branch"].includes(organization.type)
    ? Church : Building2;
  return (
    <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-primary/5 text-primary ${large ? "h-20 w-20" : "h-11 w-11"}`}>
      {url && failedUrl !== url ? (
        <img src={url} alt="" className="h-full w-full object-contain p-1" onError={() => setFailedUrl(url)} />
      ) : <Icon size={large ? 34 : 20} />}
    </div>
  );
};

// Organisation relationship row

const OrganizationLink = ({
  organization,
  onSelect,
}) => (
  <button
    type="button"
    disabled={!onSelect}
    onClick={() => onSelect?.(organization.id)}
    className="flex w-full items-center justify-between gap-3 rounded-xl border border-border p-3 text-left transition enabled:hover:border-primary/30 enabled:hover:bg-primary/5"
  >
    <div className="flex min-w-0 items-center gap-3">
      <OrganizationLogo organization={organization} />

      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-foreground">
          {organization.name}
        </p>

        <p className="mt-1 text-xs text-muted-foreground">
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
  const reduceMotion = useReducedMotion();
  const [organizations, setOrganizations] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [isCreatingChild, setIsCreatingChild] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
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

  // Walk the already authorised platform organisation list, nearest parent first.
  let logoSource = organization;
  const visitedLogoIds = new Set();
  while (logoSource && !logoSource.logoUrl && !visitedLogoIds.has(logoSource.id)) {
    visitedLogoIds.add(logoSource.id);
    const candidate = organizationMap.get(logoSource.parentId);
    logoSource = candidate?.tenantId === organization?.tenantId && candidate?.status === "active" ? candidate : null;
  }
  const inheritedLogo = logoSource?.logoUrl && logoSource.id !== organization?.id ? logoSource : null;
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

  const stats = useMemo(
    () => getOrganizationHierarchyStats(organizations, organizationId),
    [organizations, organizationId]
  );

  const canAddChild = organization?.status === ORGANIZATION_STATUS.ACTIVE;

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
    setIsCreatingChild(false);
    setActiveTab("overview");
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

        <p className="text-sm text-muted-foreground">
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

        <p className="text-sm text-muted-foreground">
          {loadError ||
            "This organisation could not be found."}
        </p>

        <div className="flex flex-wrap justify-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground"
            >
              Go Back
            </button>
          )}

          {loadError && (
            <button
              type="button"
              onClick={handleRetry}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              Try Again
            </button>
          )}
        </div>
      </div>
    );
  }

  // Child organisation creation form

  if (isCreatingChild && canAddChild) {
    return (
      <OrganizationForm
        key={`child-${organization.id}`}
        parentOrganization={organization}
        organizations={organizations}
        onClose={() => setIsCreatingChild(false)}
        onSuccess={() => {
          setIsCreatingChild(false);
          setActiveTab("organizations");
          setSuccessMessage("Affiliated organisation created successfully.");
        }}
      />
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
    <div className="w-full min-w-0 space-y-6">
      {/* Back navigation */}

      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition hover:text-primary"
        >
          <ArrowLeft size={17} />
          Back to Organisations
        </button>
      )}

      {/* Organisation header */}

      <div className="surface-card p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex items-center gap-5">
            <OrganizationLogo organization={{...organization, logoUrl: organization.logoUrl || inheritedLogo?.logoUrl}} large />

            <div>
              <div className="flex flex-wrap items-center gap-3">
                {inheritedLogo && <span className="text-xs text-muted-foreground">Logo inherited from {inheritedLogo.name}</span>}
                <h1 className="page-heading">
                  {organization.name}
                </h1>

                <StatusBadge status={organization.status} />
              </div>

              <p className="mt-2 text-sm text-muted-foreground">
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

          <div className="flex flex-wrap gap-2">
          {organization.status !==
            ORGANIZATION_STATUS.ARCHIVED && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition hover:border-primary/30 hover:text-primary"
            >
              <Pencil size={16} />
              Edit Organisation
            </button>
          )}
          </div>
        </div>

        {/* Organisation hierarchy breadcrumb */}

        {ancestors.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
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

            <span className="font-medium text-foreground">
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

      <nav aria-label="Organisation workspace" className="flex gap-2 overflow-x-auto border-b border-border">
        {[
          ["overview", "Overview"],
          ["organizations", "Organisations"],
          ["users", "Users"],
          ["invitations", "Invitations"],
          ["subscription", "Subscription"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-current={activeTab === id ? "page" : undefined}
            onClick={() => setActiveTab(id)}
            className={`relative shrink-0 px-5 py-4 text-sm font-medium transition-colors ${activeTab === id ? "text-primary" : "text-muted-foreground hover:text-primary"}`}
          >
            {label}
            {activeTab === id && (
              <motion.span layoutId={`organization-tab-${organization.id}`} className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-primary" transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 35 }} />
            )}
          </button>
        ))}
      </nav>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={activeTab} initial={reduceMotion ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={reduceMotion ? { opacity: 1 } : { opacity: 0 }} transition={{ duration: reduceMotion ? 0 : 0.16 }}>
      {activeTab === "overview" && (
        <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="Direct Affiliates" value={stats.directChildCount} />
        <Metric label="All Affiliated Organisations" value={stats.descendantCount} />
        <Metric label="Registered Churches" value={stats.registeredChurchCount} />
      </div>

      {/* Affiliated church adoption */}

      {typeConfig.allowsChurchCount && adoption && (
        <DetailCard
          title="Platform Adoption"
          description="Track affiliated churches registered on the platform."
          icon={Church}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Metric
              label="Declared Affiliated Churches"
              value={adoption?.declaredChurchCount ?? "Not provided"}
            />

            <Metric
              label="Registered Churches"
              value={adoption.registeredChurchCount}
            />

            <Metric
              label="Platform Adoption"
              value={
                adoption.adoptionRate != null
                  ? `${adoption.adoptionRate}%`
                  : "—"
              }
            />
          </div>
        </DetailCard>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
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

            {typeConfig.allowsChurchCount && (
              <DetailField
                label="Declared Affiliated Churches"
                value={adoption?.declaredChurchCount ?? "Not provided"}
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

            <div className="col-span-2">
              <DetailField label="Physical Address" value={organization.address || "Not provided"} />
            </div>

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
                <p className="text-xs text-muted-foreground">
                  Email Address
                </p>

                <p className="mt-1 break-words text-sm font-medium text-foreground">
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
                <p className="text-xs text-muted-foreground">
                  Phone Number
                </p>

                <p className="mt-1 text-sm font-medium text-foreground">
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

        </div>
      )}

      {activeTab === "organizations" && (
        <div className="space-y-6">
          <DetailCard title="Affiliation Breakdown" icon={Network} description="Registered descendants by organisation type, excluding archived records.">
            {Object.keys(stats.descendantsByType).length ? (
              <div className="grid gap-3 sm:grid-cols-3">
                {Object.entries(stats.descendantsByType).map(([type, count]) => (
                  <Metric key={type} label={getOrganizationTypeLabel(type)} value={count} />
                ))}
              </div>
            ) : <p className="text-sm text-muted-foreground">No registered descendants yet.</p>}
          </DetailCard>
      {/* Organisation relationships */}

      <DetailCard
        title="Organisation Hierarchy"
        description="Parent and directly affiliated organisations."
        icon={Network}
      >
        <div className="space-y-6">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-foreground">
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
              <p className="rounded-lg bg-muted/40 p-4 text-sm text-muted-foreground">
                {organization.parentId
                  ? "Parent organisation unavailable."
                  : "This is an independent organisation."}
              </p>
            )}
          </div>

          <div className="space-y-3 border-t border-border pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                Directly Affiliated Organisations
              </h3>

              <span className="text-xs font-medium text-muted-foreground">
                {stats.directChildCount} registered
              </span>
              {canAddChild && <button type="button" onClick={() => setIsCreatingChild(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"><Plus size={15} /> Add organisation</button>}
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
              <p className="rounded-lg bg-muted/40 p-4 text-sm text-muted-foreground">
                No directly affiliated organisations yet.
              </p>
            )}
          </div>
        </div>
      </DetailCard>


        </div>
      )}

      {activeTab === "users" && (
        <UsersTab
          organization={organization}
          organizations={organizations}
        />
      )}
      {activeTab === "invitations" && (
        <InvitationsTab
          key={organization.id}
          organization={organization}
          organizations={organizations}
        />
      )}
      {activeTab === "subscription" && (
        <DetailCard title="Subscription" icon={CalendarDays} description="Manage subscription plans and billing arrangements.">
          <div className="rounded-xl border border-dashed border-border p-8 text-center">
            <p className="font-medium text-foreground">Subscription management coming soon</p>
            <p className="mt-2 text-sm text-muted-foreground">Plan and billing information will appear here once subscription management is connected.</p>
          </div>
        </DetailCard>
      )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

export default OrganizationDetails;