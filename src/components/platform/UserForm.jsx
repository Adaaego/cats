import { useState } from "react";
import {
  ArrowLeft,
  Building2,
  ChevronDown,
  Check,
  UserPlus,
  Loader2,
  ShieldCheck,
} from "lucide-react";

import {
  ORGANIZATION_ROLE_OPTIONS,
  ACCESS_LEVEL_OPTIONS,
  isValidOrganizationRole,
  isValidAccessLevel,
} from "../../Lib/accessConfig";

import {
  ORGANIZATION_STATUS,
  getOrganizationTypeLabel,
  getDenominationLabel,
} from "../../Lib/organizationConfig";

const CONTROL =
  "w-full min-w-0 rounded-xl border border-input bg-background px-4 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:opacity-60";

// Default form values

const DEFAULT_VALUES = {
  email: "",
  organizationId: "",
  role: "",
  accessLevel: "",
};

// Reusable form section

const Section = ({ title, description, children }) => (
  <section className="grid gap-6 border-b border-border px-5 py-8 sm:px-8 lg:grid-cols-[minmax(200px,1fr)_minmax(0,2fr)] lg:gap-12">
    <div className="space-y-2">
      <h2 className="text-base font-semibold text-foreground">
        {title}
      </h2>

      <p className="text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>
    </div>

    <div className="min-w-0 space-y-5">
      {children}
    </div>
  </section>
);

// Reusable field wrapper

const Field = ({ label, required, children }) => (
  <label className="grid gap-2 text-sm font-medium">
    <span>
      {label}
      {required && (
        <span className="text-destructive"> *</span>
      )}
    </span>

    {children}
  </label>
);

// Selectable role and access cards

const OptionCards = ({
  label,
  options,
  value,
  onChange,
}) => (
  <div
    role="group"
    aria-label={label}
    className="grid gap-3"
  >
    {options.map((option) => {
      const selected = value === option.value;

      return (
        <button
          key={option.value}
          type="button"
          aria-pressed={selected}
          onClick={() => onChange(option.value)}
          className={`flex w-full items-start gap-4 rounded-xl border p-5 text-left transition-all ${
            selected
              ? "border-primary bg-secondary ring-1 ring-primary"
              : "border-input bg-card hover:border-primary/50 hover:bg-muted/30"
          }`}
        >
          <span
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
              selected
                ? "border-primary bg-primary text-primary-foreground"
                : "border-input"
            }`}
          >
            {selected && <Check size={12} />}
          </span>

          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-foreground">
              {option.label}
            </span>

            <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">
              {option.description}
            </span>
          </span>
        </button>
      );
    })}
  </div>
);

// Selected organisation summary

const OrganizationSummary = ({ organization }) => {
  const [failedLogo, setFailedLogo] = useState(null);

  if (!organization) return null;

  const showLogo =
    organization.logoUrl &&
    organization.logoUrl !== failedLogo;

  const description = [
    getDenominationLabel(organization.denomination),
    getOrganizationTypeLabel(organization.type),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex items-center gap-4 rounded-xl border border-border bg-secondary/50 p-5">
      <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-card text-primary">
        {showLogo ? (
          <img
            src={organization.logoUrl}
            alt={`${organization.name} logo`}
            onError={() =>
              setFailedLogo(organization.logoUrl)
            }
            className="h-full w-full object-contain p-1.5"
          />
        ) : (
          <Building2 size={24} />
        )}
      </div>

      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">
          Assigned organisation
        </p>

        <p className="mt-1 font-semibold text-foreground">
          {organization.name}
        </p>

        {description && (
          <p className="mt-1 text-sm text-muted-foreground">
            {description}
          </p>
        )}
      </div>
    </div>
  );
};

// User creation form

const UserForm = ({
  organization = null,
  organizations = [],
  onClose,
  onSubmit,
}) => {
  const [values, setValues] = useState({
    ...DEFAULT_VALUES,
    organizationId: organization?.id ?? "",
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const activeOrganizations = organizations
    .filter(
      (item) =>
        item.status === ORGANIZATION_STATUS.ACTIVE
    )
    .sort((a, b) =>
      (a.name ?? "").localeCompare(b.name ?? "")
    );

  const selectedOrganization =
    organization ??
    activeOrganizations.find(
      (item) => item.id === values.organizationId
    );

  const change = (field, value) => {
    setError("");

    setValues((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  // Validate the form before handing it to the parent component.

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (saving) return;

    setError("");

    const email = values.email.trim().toLowerCase();

    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter a valid email address.");
      return;
    }

    if (!selectedOrganization?.id) {
      setError("Select an organisation.");
      return;
    }

    if (
      selectedOrganization.status !==
      ORGANIZATION_STATUS.ACTIVE
    ) {
      setError("Select an active organisation.");
      return;
    }

    if (!isValidOrganizationRole(values.role)) {
      setError("Select a valid role.");
      return;
    }

    if (!isValidAccessLevel(values.accessLevel)) {
      setError("Select an access level.");
      return;
    }

    if (typeof onSubmit !== "function") {
      setError("Invitation generation is not connected yet.");
      return;
    }

    const payload = {
      email,
      organizationId: selectedOrganization.id,
      role: values.role,
      accessLevel: values.accessLevel,
    };

    setSaving(true);

    try {
      await onSubmit(payload);
    } catch (err) {
      setError(
        err.message || "Unable to generate invitation."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full min-w-0 space-y-6">
      {onClose && (
        <button
          type="button"
          disabled={saving}
          onClick={onClose}
          className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition hover:text-primary disabled:opacity-50"
        >
          <ArrowLeft size={17} />
          Back to users
        </button>
      )}

      {/* Page heading */}

      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="page-heading">
            Add user
          </h1>

          <p className="page-description">
            {organization
              ? `Invite a new user to ${organization.name}.`
              : "Invite a user to an organisation and configure their permissions."}
          </p>
        </div>
      </header>

      <form
        onSubmit={handleSubmit}
        className="surface-card w-full overflow-hidden"
      >
        <fieldset
          disabled={saving}
          className="min-w-0"
        >
          {/* Organisation assignment */}

          <Section
            title="Organisation"
            description="Select the organisation this user will be assigned to."
          >
            {!organization && (
              <Field label="Organisation" required>
                <span className="relative block">
                  <select
                    required
                    value={values.organizationId}
                    onChange={(event) =>
                      change(
                        "organizationId",
                        event.target.value
                      )
                    }
                    className={`${CONTROL} appearance-none`}
                    style={{ paddingRight: "2.5rem" }}
                  >
                    <option value="">
                      Select organisation
                    </option>

                    {activeOrganizations.map((item) => (
                      <option
                        key={item.id}
                        value={item.id}
                      >
                        {item.name} —{" "}
                        {getOrganizationTypeLabel(
                          item.type
                        )}
                      </option>
                    ))}
                  </select>

                  <ChevronDown
                    size={16}
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                </span>
              </Field>
            )}

            {selectedOrganization && (
              <OrganizationSummary
                organization={selectedOrganization}
              />
            )}

            {!organization &&
              activeOrganizations.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No active organisations are available.
                </p>
              )}
          </Section>

          {/* User information */}

          <Section
            title="User information"
            description="Provide the email address associated with the user's account."
          >
            <Field label="Email address" required>
              <input
                type="email"
                required
                autoComplete="email"
                className={CONTROL}
                value={values.email}
                onChange={(event) =>
                  change("email", event.target.value)
                }
                placeholder="e.g. name@example.com"
              />
            </Field>
          </Section>

          {/* Role assignment */}

          <Section
            title="Role"
            description="Determine which workspace and features the user will have access to."
          >
            <OptionCards
              label="User role"
              options={ORGANIZATION_ROLE_OPTIONS}
              value={values.role}
              onChange={(value) =>
                change("role", value)
              }
            />
          </Section>

          {/* Access level */}

          <Section
            title="Access level"
            description="Determine what the user can do within their assigned role."
          >
            <OptionCards
              label="Access level"
              options={ACCESS_LEVEL_OPTIONS}
              value={values.accessLevel}
              onChange={(value) =>
                change("accessLevel", value)
              }
            />

            <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-4">
              <ShieldCheck
                size={20}
                className="mt-0.5 shrink-0 text-primary"
              />

              <div>
                <p className="text-sm font-medium">
                  Organisation-level access
                </p>

                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  Permissions will be limited to the
                  assigned organisation and selected role.
                  Access to affiliated organisations will
                  be configured separately.
                </p>
              </div>
            </div>
          </Section>
        </fieldset>

        {/* Validation errors */}

        {error && (
          <p
            role="alert"
            className="mx-5 mt-5 rounded-xl bg-destructive-soft p-4 text-sm text-destructive sm:mx-8"
          >
            {error}
          </p>
        )}

        {/* Form actions */}

        <footer className="flex flex-wrap items-center justify-between gap-4 px-5 py-6 sm:px-8">
          <p className="text-sm text-muted-foreground">
            * Required fields
          </p>

          <div className="flex flex-wrap gap-3">
            {onClose && (
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="rounded-xl border border-input px-5 py-3 text-sm font-medium transition hover:bg-muted disabled:opacity-50"
              >
                Cancel
              </button>
            )}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
            >
              {saving ? (
                <Loader2
                  size={17}
                  className="animate-spin"
                />
              ) : (
                <UserPlus size={17} />
              )}

              {saving ? "Generating…" : "Generate invitation"}
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
};

export default UserForm;