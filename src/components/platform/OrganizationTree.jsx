import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Church,
  ChevronRight,
  ChevronDown,
  Network,
  Search,
  ChevronsDown,
  ChevronsUp,
} from "lucide-react";

import {
  getOrganizationTypeLabel,
  getDenominationLabel,
  getOrganizationStatusLabel,
  ORGANIZATION_STATUS,
} from "../../Lib/organizationConfig";

const STATUS_STYLES = {
  active: "bg-emerald-50 text-emerald-700",
  inactive: "bg-amber-50 text-amber-700",
  archived: "bg-gray-100 text-gray-600",
};

const CHURCH_TYPES = ["parish", "church", "branch"];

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

// Sort organisations alphabetically

const sortOrganizations = (organizations) =>
  [...organizations].sort((first, second) =>
    first.name.localeCompare(second.name)
  );

// Build a lookup of organisations grouped by parent

const buildChildrenMap = (organizations) => {
  const childrenMap = new Map();

  organizations.forEach((organization) => {
    const parentId = organization.parentId || null;

    if (!childrenMap.has(parentId)) {
      childrenMap.set(parentId, []);
    }

    childrenMap.get(parentId).push(organization);
  });

  childrenMap.forEach((children, parentId) => {
    childrenMap.set(
      parentId,
      sortOrganizations(children)
    );
  });

  return childrenMap;
};

// Individual organisation tree node

const OrganizationNode = ({
  organization,
  childrenMap,
  expandedIds,
  visibleIds,
  onToggle,
  onSelect,
  ancestors = [],
}) => {
  const children = (
    childrenMap.get(organization.id) || []
  ).filter((child) => visibleIds.has(child.id));

  const hasChildren = children.length > 0;

  const isExpanded = expandedIds.has(organization.id);

  const Icon = CHURCH_TYPES.includes(organization.type)
    ? Church
    : Building2;

  // Prevent circular hierarchy references

  if (ancestors.includes(organization.id)) {
    return (
      <p className="p-3 text-xs text-red-600">
        Circular organisation relationship detected.
      </p>
    );
  }

  return (
    <div>
      <div className="group flex items-center gap-2 rounded-xl border border-gray-100 bg-white p-3 transition hover:border-primary/20 hover:bg-primary/5">
        {/* Expand or collapse child organisations */}

        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggle(organization.id)}
            aria-expanded={isExpanded}
            aria-label={`${
              isExpanded ? "Collapse" : "Expand"
            } ${organization.name}`}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-500 transition hover:bg-gray-100 hover:text-primary"
          >
            {isExpanded ? (
              <ChevronDown size={17} />
            ) : (
              <ChevronRight size={17} />
            )}
          </button>
        ) : (
          <div className="h-7 w-7 shrink-0" />
        )}

        {/* Organisation icon */}

        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon size={19} />
        </div>

        {/* Organisation information */}

        <button
          type="button"
          disabled={!onSelect}
          onClick={() => onSelect?.(organization.id)}
          className="min-w-0 flex-1 text-left"
        >
          <p className="break-words text-sm font-semibold text-gray-800 transition enabled:hover:text-primary">
            {organization.name}
          </p>

          <p className="mt-1 text-xs text-gray-500">
            {[
              getOrganizationTypeLabel(
                organization.type
              ),
              getDenominationLabel(
                organization.denomination
              ),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </button>

        {/* Organisation status and child count */}

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {hasChildren && (
            <span className="hidden rounded-md bg-gray-100 px-2 py-1 text-xs text-gray-500 sm:inline-flex">
              {children.length}{" "}
              {children.length === 1
                ? "organisation"
                : "organisations"}
            </span>
          )}

          <StatusBadge status={organization.status} />
        </div>
      </div>

      {/* Recursively render child organisations */}

      {hasChildren && isExpanded && (
        <div className="ml-4 mt-2 space-y-2 border-l border-gray-200 pl-3 sm:ml-7 sm:pl-5">
          {children.map((child) => (
            <OrganizationNode
              key={child.id}
              organization={child}
              childrenMap={childrenMap}
              expandedIds={expandedIds}
              visibleIds={visibleIds}
              onToggle={onToggle}
              onSelect={onSelect}
              ancestors={[
                ...ancestors,
                organization.id,
              ]}
            />
          ))}
        </div>
      )}
    </div>
  );
};

const OrganizationTree = ({
  organizations = [],
  onBack,
  onViewOrganization,
}) => {
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  // Build an organisation lookup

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

  const childrenMap = useMemo(
    () => buildChildrenMap(organizations),
    [organizations]
  );

  // Identify independent organisations and missing parents

  const roots = useMemo(
    () =>
      sortOrganizations(
        organizations.filter(
          (organization) =>
            !organization.parentId ||
            !organizationMap.has(organization.parentId)
        )
      ),
    [organizations, organizationMap]
  );

  // Expand root organisations by default

  const [expandedIds, setExpandedIds] = useState(
    () => new Set(roots.map((root) => root.id))
  );

  // Filter organisations and retain their hierarchy paths

  const visibleIds = useMemo(() => {
    const query = search.trim().toLowerCase();
    const visible = new Set();

    organizations.forEach((organization) => {
      if (
        !showArchived &&
        organization.status === ORGANIZATION_STATUS.ARCHIVED
      ) {
        return;
      }

      const searchableText = [
        organization.name,
        getOrganizationTypeLabel(organization.type),
        getDenominationLabel(organization.denomination),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      if (
        query &&
        !searchableText.includes(query)
      ) {
        return;
      }

      visible.add(organization.id);

      // Preserve ancestors so matching organisations
      // remain visible within their hierarchy

      const visited = new Set([organization.id]);
      let parentId = organization.parentId;

      while (parentId && !visited.has(parentId)) {
        visited.add(parentId);

        const parent = organizationMap.get(parentId);

        if (!parent) break;

        visible.add(parent.id);
        parentId = parent.parentId;
      }
    });

    return visible;
  }, [
    organizations,
    organizationMap,
    search,
    showArchived,
  ]);

  const visibleRoots = roots.filter((root) =>
    visibleIds.has(root.id)
  );

  // Automatically expand hierarchy paths during search

  const effectiveExpandedIds = useMemo(
    () =>
      search.trim()
        ? new Set(visibleIds)
        : expandedIds,
    [search, visibleIds, expandedIds]
  );

  // Toggle an individual organisation branch

  const handleToggle = (organizationId) => {
    setExpandedIds((previous) => {
      const next = new Set(previous);

      if (next.has(organizationId)) {
        next.delete(organizationId);
      } else {
        next.add(organizationId);
      }

      return next;
    });
  };

  // Expand all organisation branches

  const handleExpandAll = () => {
    setExpandedIds(
      new Set(
        organizations
          .filter((organization) =>
            childrenMap.has(organization.id)
          )
          .map((organization) => organization.id)
      )
    );
  };

  // Collapse all organisation branches

  const handleCollapseAll = () => {
    setExpandedIds(new Set());
  };

  const isSearching = Boolean(search.trim());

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

      {/* Page header */}

      <div>
        <h1 className="page-heading">
          Organisation Hierarchy
        </h1>

        <p className="page-description">
          Explore organisational structures and
          relationships across the platform.
        </p>
      </div>

      {/* Hierarchy summary */}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="surface-card flex items-center justify-between p-5">
          <div>
            <p className="text-sm font-medium text-gray-500">
              Independent Organisations
            </p>

            <p className="mt-2 text-2xl font-semibold text-gray-900">
              {
                organizations.filter(
                  (organization) =>
                    !organization.parentId
                ).length
              }
            </p>
          </div>

          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Network size={21} />
          </div>
        </div>

        <div className="surface-card flex items-center justify-between p-5">
          <div>
            <p className="text-sm font-medium text-gray-500">
              Affiliated Organisations
            </p>

            <p className="mt-2 text-2xl font-semibold text-gray-900">
              {
                organizations.filter(
                  (organization) =>
                    Boolean(organization.parentId)
                ).length
              }
            </p>
          </div>

          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Building2 size={21} />
          </div>
        </div>
      </div>

      {/* Organisation tree */}

      <section className="surface-card overflow-hidden">
        <div className="space-y-4 border-b border-gray-100 p-5">
          <div>
            <h2 className="section-heading">
              Organisation Structure
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              Expand an organisation to view its
              affiliated organisations.
            </p>
          </div>

          {/* Search */}

          <div className="relative">
            <Search
              size={17}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />

            <input
              type="search"
              aria-label="Search organisation hierarchy"
              placeholder="Search organisations..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              className="w-full rounded-lg border border-gray-200 bg-white py-2.5 pl-10 pr-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10"
            />
          </div>

          {/* Tree controls */}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSearching}
                onClick={handleExpandAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-600 transition hover:bg-gray-50 disabled:opacity-40"
              >
                <ChevronsDown size={15} />
                Expand All
              </button>

              <button
                type="button"
                disabled={isSearching}
                onClick={handleCollapseAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-600 transition hover:bg-gray-50 disabled:opacity-40"
              >
                <ChevronsUp size={15} />
                Collapse All
              </button>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-gray-600">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(event) =>
                  setShowArchived(event.target.checked)
                }
                className="h-4 w-4 accent-primary"
              />

              Show archived organisations
            </label>
          </div>
        </div>

        {/* Hierarchy content */}

        {visibleRoots.length > 0 ? (
          <div className="overflow-x-auto p-4 sm:p-5">
            <div className="min-w-[340px] space-y-3">
              {visibleRoots.map((root) => (
                <OrganizationNode
                  key={root.id}
                  organization={root}
                  childrenMap={childrenMap}
                  expandedIds={effectiveExpandedIds}
                  visibleIds={visibleIds}
                  onToggle={
                    isSearching
                      ? () => {}
                      : handleToggle
                  }
                  onSelect={onViewOrganization}
                />
              ))}
            </div>
          </div>
        ) : (
          /* Empty hierarchy state */

          <div className="flex flex-col items-center justify-center px-5 py-16 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Network size={26} />
            </div>

            <h3 className="font-semibold text-gray-900">
              {isSearching
                ? "No matching organisations"
                : "No organisations to display"}
            </h3>

            <p className="mt-2 max-w-sm text-sm text-gray-500">
              {isSearching
                ? "Try searching for another organisation."
                : "Registered organisations and their relationships will appear here."}
            </p>

            {isSearching && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="mt-4 text-sm font-medium text-primary hover:underline"
              >
                Clear Search
              </button>
            )}
          </div>
        )}

        {/* Hierarchy record count */}

        <div className="border-t border-gray-100 px-5 py-4 text-sm text-gray-500">
          Showing {visibleIds.size} of{" "}
          {organizations.length} organisations
        </div>
      </section>
    </div>
  );
};

export default OrganizationTree;