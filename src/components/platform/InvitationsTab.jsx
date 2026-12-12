import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Mail,
  Clock,
  CheckCircle2,
  XCircle,
  Ban,
  Search,
  Copy,
  Check,
  RefreshCw,
  Loader2,
  AlertCircle,
  Link2,
} from "lucide-react";

import {
  getInvitations,
  getOrganizationInvitations,
  getInvitationLink,
  getInvitationStatus,
  getInvitationStatusLabel,
  canRetrieveInvitationLink,
  revokeInvitation,
  replaceInvitation,
  canRevokeInvitation,
  canReplaceInvitation,
} from "../../Lib/invitationService";

import {
  getRoleLabel,
  getAccessLevelLabel,
} from "../../Lib/accessConfig";

const CONTROL =
  "w-full min-w-0 rounded-xl border border-input bg-background px-3 py-2.5 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15";

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "used", label: "Used" },
  { value: "expired", label: "Expired" },
  { value: "revoked", label: "Revoked" },
];

const STATUS_STYLES = {
  active: "bg-success/10 text-success",
  used: "bg-info/10 text-info",
  expired: "bg-warning/10 text-warning",
  revoked: "bg-destructive/10 text-destructive",
  unknown: "bg-muted text-muted-foreground",
};

// Format timestamps returned by the invitation service.

function formatDate(timestamp) {
  if (!Number.isFinite(timestamp)) return "—";

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(timestamp));
}

// Invitation summary card.

function SummaryCard({ label, value, icon: Icon, iconClass }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-muted-foreground">
          {label}
        </span>

        <div
          className={`flex h-9 w-9 items-center justify-center rounded-lg ${iconClass}`}
        >
          <Icon size={17} />
        </div>
      </div>

      <p className="mt-3 text-2xl font-semibold tabular-nums text-foreground">
        {value}
      </p>
    </div>
  );
}

// Invitation status badge.

function InvitationStatus({ invitation }) {
  const status = getInvitationStatus(invitation);

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
        STATUS_STYLES[status] || STATUS_STYLES.unknown
      }`}
    >
      {getInvitationStatusLabel(invitation)}
    </span>
  );
}

// Reusable invitation management workspace.

export default function InvitationsTab({
  organization = null,
  organizations = [],
}) {
  const organizationId = organization?.id ?? null;
  const isScoped = Boolean(organizationId);

  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [organizationFilter, setOrganizationFilter] =
    useState("all");

  const [refreshVersion, setRefreshVersion] = useState(0);
  const [clockVersion, setClockVersion] = useState(0);

  const [retrievingId, setRetrievingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [linkPreview, setLinkPreview] = useState(null);
  const [actionError, setActionError] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  const [changing, setChanging] = useState(false);
  const [copying, setCopying] = useState(false);
  const busy = changing || copying || Boolean(retrievingId);

  // Load invitations whenever the organisation or refresh changes.

  useEffect(() => {
    let cancelled = false;

    async function loadInvitations() {
      setLoading(true);
      setError("");
      setInvitations([]);
      setLinkPreview(null);
      setActionError("");

      try {
        const records = organizationId
          ? await getOrganizationInvitations(organizationId)
          : await getInvitations();

        if (!cancelled) {
          setInvitations(records);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err.message || "Unable to load invitations."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadInvitations();

    return () => {
      cancelled = true;
    };
  }, [organizationId, refreshVersion]);

  // Reset filters when the organisation context changes.

  useEffect(() => {
    setSearch("");
    setStatusFilter("all");
    setRoleFilter("all");
    setOrganizationFilter("all");
    setLinkPreview(null);
    setCopiedId(null);
  }, [organizationId]);

  // Recalculate expiry statuses every minute.

  useEffect(() => {
    const interval = window.setInterval(() => {
      setClockVersion((previous) => previous + 1);
    }, 60000);

    return () => window.clearInterval(interval);
  }, []);

  // Clear copy confirmation after a short delay.

  useEffect(() => {
    if (!copiedId) return;

    const timeout = window.setTimeout(() => {
      setCopiedId(null);
    }, 2500);

    return () => window.clearTimeout(timeout);
  }, [copiedId]);

  // Build an organisation lookup for current organisation names.

  const organizationLookup = useMemo(() => {
    return new Map(
      organizations.map((item) => [item.id, item.name])
    );
  }, [organizations]);

  const getOrganizationName = useCallback(
    (invitation) => {
      return (
        organizationLookup.get(invitation.organizationId) ||
        invitation.organizationName ||
        "Unknown organisation"
      );
    },
    [organizationLookup]
  );

  // Restrict organisation-level results to direct assignments.

  const scopedInvitations = useMemo(() => {
    if (!organizationId) return invitations;

    return invitations.filter(
      (invitation) =>
        invitation.organizationId === organizationId
    );
  }, [invitations, organizationId]);

  // Calculate the invitation summary.

  const summary = useMemo(() => {
    const counts = {
      total: scopedInvitations.length,
      active: 0,
      used: 0,
      expired: 0,
      revoked: 0,
    };

    scopedInvitations.forEach((invitation) => {
      const status = getInvitationStatus(invitation);

      if (status !== "unknown" && status in counts) {
        counts[status] += 1;
      }
    });

    return counts;
  }, [scopedInvitations, clockVersion]);

  // Build available role filters.

  const roleOptions = useMemo(() => {
    const roles = new Set(
      scopedInvitations
        .map((invitation) => invitation.role)
        .filter(Boolean)
    );

    return Array.from(roles)
      .map((role) => ({
        value: role,
        label: getRoleLabel(role),
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [scopedInvitations]);

  // Include organisations with existing invitations.

  const organizationOptions = useMemo(() => {
    const records = new Map();

    scopedInvitations.forEach((invitation) => {
      if (invitation.organizationId) {
        records.set(
          invitation.organizationId,
          getOrganizationName(invitation)
        );
      }
    });

    return Array.from(records, ([value, label]) => ({
      value,
      label,
    })).sort((a, b) => a.label.localeCompare(b.label));
  }, [scopedInvitations, getOrganizationName]);

  // Apply search and selected filters.

  const filteredInvitations = useMemo(() => {
    const query = search.trim().toLowerCase();

    return scopedInvitations.filter((invitation) => {
      const status = getInvitationStatus(invitation);

      const searchableText = [
        invitation.email,
        getOrganizationName(invitation),
        getRoleLabel(invitation.role),
        getAccessLevelLabel(invitation.accessLevel),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesSearch =
        !query || searchableText.includes(query);

      const matchesStatus =
        statusFilter === "all" || status === statusFilter;

      const matchesRole =
        roleFilter === "all" ||
        invitation.role === roleFilter;

      const matchesOrganization =
        isScoped ||
        organizationFilter === "all" ||
        invitation.organizationId === organizationFilter;

      return (
        matchesSearch &&
        matchesStatus &&
        matchesRole &&
        matchesOrganization
      );
    });
  }, [
    scopedInvitations,
    search,
    statusFilter,
    roleFilter,
    organizationFilter,
    isScoped,
    getOrganizationName,
    clockVersion,
  ]);

  const hasFilters =
    Boolean(search.trim()) ||
    statusFilter !== "all" ||
    roleFilter !== "all" ||
    organizationFilter !== "all";

  function clearFilters() {
    setSearch("");
    setStatusFilter("all");
    setRoleFilter("all");
    setOrganizationFilter("all");
  }

  function refreshInvitations() {
    setLinkPreview(null);
    setCopiedId(null);
    setRefreshVersion((previous) => previous + 1);
  }

  // Retrieve the invitation link only when requested.

  async function handleRetrieveLink(invitation) {
    if (busy) return;

    if (!canRetrieveInvitationLink(invitation)) {
      setActionError(
        "This invitation link is no longer available."
      );
      return;
    }

    setRetrievingId(invitation.invitationId);
    setActionError("");
    setLinkPreview(null);
    setCopiedId(null);

    try {
      const result = await getInvitationLink(
        invitation.invitationId
      );

      setLinkPreview({
        invitationId: invitation.invitationId,
        email: invitation.email,
        invitationUrl: result.invitationUrl,
        expiresAt: result.expiresAt,
      });
    } catch (err) {
      setActionError(
        err.message || "Unable to retrieve the invitation link."
      );
    } finally {
      setRetrievingId(null);
    }
  }

  // Copy a retrieved link to the clipboard.

  async function handleCopyLink() {
    if (!linkPreview || busy) return;

    setActionError("");

    if (linkPreview.expiresAt <= Date.now()) {
      setLinkPreview(null);
      setActionError("This invitation has expired.");
      return;
    }

    setCopying(true);
    try {
      // Recheck the invitation before copying the link.

      const result = await getInvitationLink(
        linkPreview.invitationId
      );

      await navigator.clipboard.writeText(
        result.invitationUrl
      );

      setCopiedId(linkPreview.invitationId);
    } catch (err) {
      setActionError(
        err.message || "Unable to copy the invitation link."
      );
    } finally {
      setCopying(false);
    }
  }

  // Apply a confirmed lifecycle change and reload authoritative records.
  async function handleConfirmChange() {
    if (!confirmation || busy) return;
    const { invitation, action } = confirmation;
    setChanging(true);
    setActionError("");
    setLinkPreview(null);
    setCopiedId(null);
    try {
      const result = await (action === "replace"
        ? replaceInvitation(invitation.invitationId)
        : revokeInvitation(invitation.invitationId));
      setConfirmation(null);
      // Remove stale actions even if the subsequent reload fails.
      setInvitations((records) => records.filter(
        (item) => item.invitationId !== invitation.invitationId
      ));
      if (action === "replace") {
        setLinkPreview({ ...result, email: invitation.email });
      }
      try {
        const records = organizationId
          ? await getOrganizationInvitations(organizationId)
          : await getInvitations();
        setInvitations(records);
      } catch {
        setActionError("Change saved. Refresh to reload invitations.");
      }
    } catch (err) {
      setActionError(err.message || "Unable to update invitation.");
      setConfirmation(null);
    } finally {
      setChanging(false);
    }
  }

  const visibleLinkPreview =
    linkPreview &&
    linkPreview.expiresAt > Date.now()
      ? linkPreview
      : null;

  // Loading state.

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2
            size={26}
            className="animate-spin text-primary"
          />

          <p className="text-sm text-muted-foreground">
            Loading invitations...
          </p>
        </div>
      </div>
    );
  }

  // Error state.

  if (error) {
    return (
      <div className="rounded-xl border border-border bg-card p-8">
        <div className="flex flex-col items-center text-center">
          <AlertCircle
            size={28}
            className="text-destructive"
          />

          <h3 className="mt-3 font-semibold text-foreground">
            Unable to load invitations
          </h3>

          <p className="mt-2 text-sm text-muted-foreground">
            {error}
          </p>

          <button
            type="button"
            onClick={refreshInvitations}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
          >
            <RefreshCw size={15} />
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">

      {/* Page heading */}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            Invitations
          </h2>

          <p className="mt-1 text-sm text-muted-foreground">
            {isScoped
              ? `Manage invitations assigned to ${organization.name}.`
              : "Manage invitations across all organisations."}
          </p>
        </div>

        <button
          type="button"
          onClick={refreshInvitations}
          disabled={busy || Boolean(confirmation)}
          className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      {/* Invitation summary */}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <SummaryCard
          label="Total invitations"
          value={summary.total}
          icon={Mail}
          iconClass="bg-primary/10 text-primary"
        />

        <SummaryCard
          label="Active"
          value={summary.active}
          icon={Clock}
          iconClass="bg-success/10 text-success"
        />

        <SummaryCard
          label="Used"
          value={summary.used}
          icon={CheckCircle2}
          iconClass="bg-info/10 text-info"
        />

        <SummaryCard
          label="Expired"
          value={summary.expired}
          icon={XCircle}
          iconClass="bg-warning/10 text-warning"
        />

        <SummaryCard
          label="Revoked"
          value={summary.revoked}
          icon={Ban}
          iconClass="bg-destructive/10 text-destructive"
        />
      </div>

      {/* Invitation link preview */}

      {visibleLinkPreview && (
        <div className="rounded-xl border border-primary/20 bg-card p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-primary/10 p-2.5 text-primary">
                <Link2 size={20} />
              </div>

              <div>
                <h3 className="font-semibold text-foreground">
                  Invitation link
                </h3>

                <p className="mt-1 break-all text-sm text-muted-foreground">
                  {visibleLinkPreview.email}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setLinkPreview(null)}
              className="text-sm text-muted-foreground transition hover:text-foreground"
            >
              Close
            </button>
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              aria-label="Invitation link"
              readOnly
              value={visibleLinkPreview.invitationUrl}
              onFocus={(event) => event.target.select()}
              className={`${CONTROL} flex-1`}
            />

            <button
              type="button"
              onClick={handleCopyLink}
              disabled={busy || Boolean(confirmation)}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
            >
              {copiedId === visibleLinkPreview.invitationId ? (
                <>
                  <Check size={16} />
                  Copied
                </>
              ) : (
                <>
                  <Copy size={16} />
                  Copy link
                </>
              )}
            </button>
          </div>

          <p className="mt-3 text-xs text-muted-foreground">
            Share this link privately with the intended recipient.
            Expires on {formatDate(visibleLinkPreview.expiresAt)}.
          </p>
        </div>
      )}

      {/* Invitation action errors */}

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive"
        >
          <AlertCircle size={18} className="shrink-0" />

          <p className="flex-1">{actionError}</p>

          <button
            type="button"
            onClick={() => setActionError("")}
            className="font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Confirm invitation lifecycle changes. */}
      {confirmation && (
        <div role="alertdialog" aria-label="Confirm invitation change"
          className="rounded-xl border border-border bg-card p-5">
          <h3 className="font-semibold text-foreground">
            {confirmation.action === "replace" ? "Replace invitation?" : "Revoke invitation?"}
          </h3>
          <p className="mt-2 break-all text-sm text-muted-foreground">
            {confirmation.invitation.email}: the old link will no longer be usable.
            {confirmation.action === "replace" && " A new link valid for seven days will be generated."}
          </p>
          <div className="mt-4 flex gap-2">
            <button type="button" disabled={changing}
              onClick={() => setConfirmation(null)}
              className="rounded-lg border border-border px-4 py-2 text-sm">Cancel</button>
            <button type="button" disabled={busy} onClick={handleConfirmChange}
              className="rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
              {changing ? "Saving..." : "Confirm"}
            </button>
          </div>
        </div>
      )}

      {/* Invitation directory */}

      <div className="overflow-hidden rounded-xl border border-border bg-card">

        {/* Search and filters */}

        <div className="border-b border-border p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-48 flex-1">
              <Search
                size={17}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />

              <input
                type="search"
                aria-label="Search invitations"
                placeholder={
                  isScoped
                    ? "Search by email..."
                    : "Search invitations..."
                }
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
                className={`${CONTROL} pl-10`}
              />
            </div>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value)
              }
              className={`${CONTROL} sm:w-auto`}
            >
              {STATUS_OPTIONS.map((option) => (
                <option
                  key={option.value}
                  value={option.value}
                >
                  {option.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(event) =>
                setRoleFilter(event.target.value)
              }
              className={`${CONTROL} sm:w-auto`}
            >
              <option value="all">All roles</option>

              {roleOptions.map((option) => (
                <option
                  key={option.value}
                  value={option.value}
                >
                  {option.label}
                </option>
              ))}
            </select>

            {!isScoped && (
              <select
                aria-label="Filter by organisation"
                value={organizationFilter}
                onChange={(event) =>
                  setOrganizationFilter(event.target.value)
                }
                className={`${CONTROL} sm:w-auto sm:max-w-56`}
              >
                <option value="all">
                  All organisations
                </option>

                {organizationOptions.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            )}

            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="px-2 text-sm font-medium text-primary"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        {/* Empty state */}

        {filteredInvitations.length === 0 ? (
          <div className="flex min-h-64 flex-col items-center justify-center px-6 py-10 text-center">
            <div className="rounded-xl bg-muted p-4 text-muted-foreground">
              <Mail size={26} />
            </div>

            <h3 className="mt-4 font-semibold text-foreground">
              {hasFilters
                ? "No matching invitations"
                : "No invitations yet"}
            </h3>

            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              {hasFilters
                ? "Try adjusting your search or filters."
                : "Invitations generated from the Users tab will appear here."}
            </p>

            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 text-sm font-medium text-primary"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Recipient
                  </th>

                  {!isScoped && (
                    <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                      Organisation
                    </th>
                  )}

                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Role
                  </th>

                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Access level
                  </th>

                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Status
                  </th>

                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Created
                  </th>

                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Expires
                  </th>

                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Invitation link
                  </th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-border">
                {filteredInvitations.map((invitation) => {
                  const status =
                    getInvitationStatus(invitation);

                  const canRetrieve =
                    canRetrieveInvitationLink(invitation);

                  const isRetrieving =
                    retrievingId === invitation.invitationId;

                  return (
                    <tr
                      key={invitation.invitationId}
                      className="transition hover:bg-muted/20"
                    >
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <Mail size={16} />
                          </div>

                          <span className="whitespace-nowrap font-medium text-foreground">
                            {invitation.email}
                          </span>
                        </div>
                      </td>

                      {!isScoped && (
                        <td className="whitespace-nowrap px-4 py-4 text-foreground">
                          {getOrganizationName(invitation)}
                        </td>
                      )}

                      <td className="whitespace-nowrap px-4 py-4 text-foreground">
                        {getRoleLabel(invitation.role)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 text-muted-foreground">
                        {getAccessLevelLabel(
                          invitation.accessLevel
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4">
                        <InvitationStatus
                          invitation={invitation}
                        />
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 text-muted-foreground">
                        {formatDate(invitation.createdAt)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 text-muted-foreground">
                        {formatDate(invitation.expiresAt)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4">
                        {canRetrieve ? (
                          <button
                            type="button"
                            disabled={busy || Boolean(confirmation)}
                            onClick={() =>
                              handleRetrieveLink(invitation)
                            }
                            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-primary transition hover:border-primary/30 hover:bg-primary/5 disabled:opacity-50"
                          >
                            {isRetrieving ? (
                              <Loader2
                                size={14}
                                className="animate-spin"
                              />
                            ) : (
                              <Link2 size={14} />
                            )}

                            {isRetrieving
                              ? "Retrieving..."
                              : "View link"}
                          </button>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {status === "active"
                              ? "Not recoverable"
                              : "Unavailable"}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4">
                        <div className="flex gap-2">
                          {canRevokeInvitation(invitation) && (
                            <button type="button" disabled={busy || Boolean(confirmation)}
                              onClick={() => setConfirmation({ invitation, action: "revoke" })}
                              className="rounded-lg border border-border px-3 py-2 text-xs text-destructive disabled:opacity-50">Revoke</button>
                          )}
                          {canReplaceInvitation(invitation) && (
                            <button type="button" disabled={busy || Boolean(confirmation)}
                              onClick={() => setConfirmation({ invitation, action: "replace" })}
                              className="rounded-lg border border-border px-3 py-2 text-xs text-primary disabled:opacity-50">Replace</button>
                          )}
                          {invitation.replacedByInvitationId && <span className="text-xs text-muted-foreground">Replaced</span>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Directory footer */}

        <div className="border-t border-border px-4 py-3">
          <p className="text-xs text-muted-foreground">
            Showing {filteredInvitations.length} of{" "}
            {scopedInvitations.length} invitations
          </p>
        </div>
      </div>
    </div>
  );
}