import { resolveOrganizationLogo } from "../../Lib/organizationLogo";
import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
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
  active: "bg-success-soft text-success",
  inactive: "bg-warning-soft text-warning",
  archived: "bg-muted text-muted-foreground",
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
  isSearching = false,
}) => {
  const reduceMotion = useReducedMotion();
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
      <p className="p-3 text-xs text-destructive">
        Circular organisation relationship detected.
      </p>
    );
  }

  return (
    <div>
      <div className="group flex items-center gap-2 rounded-lg border border-border bg-card p-3.5 transition hover:border-primary/30 hover:bg-secondary/40">
        {/* Expand or collapse child organisations */}

        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggle(organization.id)}
            disabled={isSearching}
            aria-expanded={isExpanded}
            aria-label={`${
              isExpanded ? "Collapse" : "Expand"
            } ${organization.name}`}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-primary"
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

        {/* Organisation identity opens its workspace */}
        <button
          type="button"
          disabled={!onSelect}
          onClick={() => onSelect?.(organization.id)}
          className="group/identity flex min-w-0 flex-1 items-center gap-3 rounded-md text-left focus-visible:outline-2 focus-visible:outline-primary"
        >
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-secondary text-primary">
            <Icon size={21} />
            {organization.logoUrl && (
              <img key={organization.logoUrl} src={organization.logoUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full bg-card object-contain p-1" onError={(event) => { event.currentTarget.hidden = true; }} />
            )}
          </div>
          <div className="min-w-0">
          <p className="break-words text-sm font-semibold text-foreground transition group-hover/identity:text-primary">
            {organization.name}
          </p>

          <p className="mt-1 text-xs text-muted-foreground">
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
          </div>
        </button>

        {/* Organisation status and child count */}

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {hasChildren && (
            <span className="hidden rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground sm:inline-flex">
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

      <AnimatePresence initial={false}>
      {hasChildren && isExpanded && (
        <motion.div key="children" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: reduceMotion ? 0 : 0.18 }} className="overflow-hidden">
        <div className="ml-4 mt-2 space-y-2 border-l-2 border-border pl-3 sm:ml-7 sm:pl-5">
          {children.map((child) => (
            <OrganizationNode
              key={child.id}
              organization={child}
              childrenMap={childrenMap}
              expandedIds={expandedIds}
              visibleIds={visibleIds}
              onToggle={onToggle}
              onSelect={onSelect}
              isSearching={isSearching}
              ancestors={[
                ...ancestors,
                organization.id,
              ]}
            />
          ))}
        </div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
};

const OrganizationTree = ({
  organizations: sourceOrganizations = [],
  onBack,
  onViewOrganization,
}) => {
  const organizations = useMemo(() => {
    const map = new Map(sourceOrganizations.map(item => [item.id, item]));
    return sourceOrganizations.map(item => ({
      ...item, logoUrl: resolveOrganizationLogo(item, map)?.logoUrl,
    }));
  }, [sourceOrganizations]);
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
          className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition hover:text-primary"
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
            <p className="text-sm font-medium text-muted-foreground">
              Independent Organisations
            </p>

            <p className="mt-2 text-2xl font-semibold text-foreground">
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
            <p className="text-sm font-medium text-muted-foreground">
              Affiliated Organisations
            </p>

            <p className="mt-2 text-2xl font-semibold text-foreground">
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
        <div className="space-y-4 border-b border-border p-5 sm:p-6">
          <div>
            <h2 className="section-heading">
              Organisation Structure
            </h2>

            <p className="mt-1 text-sm text-muted-foreground">
              Expand an organisation to view its
              affiliated organisations.
            </p>
          </div>

          {/* Search */}

          <div className="relative">
            <Search
              size={17}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />

            <input
              type="search"
              aria-label="Search organisation hierarchy"
              placeholder="Search organisations..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              className="h-11 w-full rounded-lg border border-input bg-background pl-10 pr-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10"
            />
          </div>

          {/* Tree controls */}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSearching}
                onClick={handleExpandAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground transition hover:bg-muted disabled:opacity-40"
              >
                <ChevronsDown size={15} />
                Expand All
              </button>

              <button
                type="button"
                disabled={isSearching}
                onClick={handleCollapseAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground transition hover:bg-muted disabled:opacity-40"
              >
                <ChevronsUp size={15} />
                Collapse All
              </button>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground">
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
          <div className="overflow-x-auto bg-background/40 p-4 sm:p-6">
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
                  isSearching={isSearching}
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

            <h3 className="font-semibold text-foreground">
              {isSearching
                ? "No matching organisations"
                : "No organisations to display"}
            </h3>

            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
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

        <div className="border-t border-border px-5 py-4 text-sm text-muted-foreground">
          Hierarchy includes {visibleIds.size} of{" "}
          {organizations.length} organisations
        </div>
      </section>
    </div>
  );
};

export default OrganizationTree;