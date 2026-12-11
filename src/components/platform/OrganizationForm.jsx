import { useState } from "react";
import { Building2, Loader2, X } from "lucide-react";

import {
  COUNTRIES,
  DENOMINATIONS,
  ORGANIZATION_TYPES,
  ORGANIZATION_SIZES,
  ORGANIZATION_STATUS,
  ORGANIZATION_STATUS_OPTIONS,
  DEFAULT_ORGANIZATION_VALUES,
  getAdministrativeAreas,
  getAdministrativeAreaLabel,
  getEcclesiasticalAreas,
  getOrganizationTypeConfig,
} from "../../Lib/organizationConfig";

import {
  createOrganization,
  updateOrganization,
} from "../../Lib/organizationService";

const FIELD_CLASS =
  "w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10 disabled:cursor-not-allowed disabled:bg-gray-100";

const FormField = ({
  label,
  required,
  description,
  children,
}) => (
  <div className="space-y-1.5">
    <label className="block text-sm font-medium text-gray-700">
      {label}
      {required && (
        <span className="ml-1 text-red-500">*</span>
      )}
    </label>

    {children}

    {description && (
      <p className="text-xs text-gray-500">
        {description}
      </p>
    )}
  </div>
);

const SelectField = ({
  options,
  placeholder = "Select an option",
  ...props
}) => (
  <select className={FIELD_CLASS} {...props}>
    <option value="">{placeholder}</option>

    {options.map((option) => (
      <option key={option.value} value={option.value}>
        {option.label}
      </option>
    ))}
  </select>
);

const getInitialValues = (organization) => {
  if (!organization) {
    return { ...DEFAULT_ORGANIZATION_VALUES };
  }

  return Object.fromEntries(
    Object.entries(DEFAULT_ORGANIZATION_VALUES).map(
      ([key, defaultValue]) => [
        key,
        organization[key] ?? defaultValue,
      ]
    )
  );
};

const OrganizationForm = ({
  organization = null,
  organizations = [],
  onClose,
  onSuccess,
}) => {
  const isEditing = Boolean(organization?.id);

  const [values, setValues] = useState(() =>
    getInitialValues(organization)
  );

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Resolve organisation-specific form requirements

  const typeConfig = getOrganizationTypeConfig(
    values.type
  );

  const administrativeAreas = getAdministrativeAreas(
    values.countryCode
  );

  const administrativeAreaLabel =
    getAdministrativeAreaLabel(values.countryCode);

  const ecclesiasticalAreas = getEcclesiasticalAreas(
    values.countryCode,
    values.denomination,
    typeConfig.ecclesiasticalAreaType
  );

  const requiresEcclesiasticalArea =
    values.denomination === "anglican" &&
    ["diocese", "parish"].includes(values.type);

  const ecclesiasticalAreaLabel =
    typeConfig.ecclesiasticalAreaType === "diocese"
      ? "Diocese"
      : "Ecclesiastical Area";

  // Only active organisations of the same denomination
  // can be selected as parent organisations

  const parentOptions = organizations
    .filter(
      (item) =>
        item.id !== organization?.id &&
        item.status === ORGANIZATION_STATUS.ACTIVE &&
        item.denomination === values.denomination &&
        !(
          organization?.id &&
          item.ancestorIds?.includes(organization.id)
        )
    )
    .map((item) => ({
      value: item.id,
      label: item.name,
    }));

  // Preserve the existing parent when editing

  const existingParent = organizations.find(
    (item) => item.id === values.parentId
  );

  if (
    isEditing &&
    existingParent &&
    !parentOptions.some(
      (option) => option.value === existingParent.id
    )
  ) {
    parentOptions.push({
      value: existingParent.id,
      label: existingParent.name,
    });
  }

  // Update fields and reset dependent selections

  const handleChange = (field, value) => {
    setError("");

    setValues((previous) => {
      const next = {
        ...previous,
        [field]: value,
      };

      if (field === "countryCode") {
        next.administrativeArea = "";
        next.ecclesiasticalArea = "";
      }

      if (field === "denomination") {
        next.ecclesiasticalArea = "";
        next.parentId = null;
      }

      if (field === "type") {
        next.size = "";
        next.declaredChurchCount = "";
        next.ecclesiasticalArea = "";
      }

      return next;
    });
  };

  // Submit validated organisation details

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    setError("");

    if (!values.name.trim()) {
      setError("Organisation name is required.");
      return;
    }

    if (!values.type || !values.denomination) {
      setError(
        "Select an organisation type and denomination."
      );
      return;
    }

    if (
      typeConfig.requiresCountry &&
      !values.countryCode
    ) {
      setError("Country is required.");
      return;
    }

    if (
      typeConfig.requiresAdministrativeArea &&
      !values.administrativeArea
    ) {
      setError(
        `${administrativeAreaLabel} is required.`
      );
      return;
    }

    if (
      requiresEcclesiasticalArea &&
      !values.ecclesiasticalArea
    ) {
      setError("Diocese is required.");
      return;
    }

    if (typeConfig.requiresSize && !values.size) {
      setError("Organisation size is required.");
      return;
    }

    let declaredChurchCount = null;

    if (typeConfig.requiresChurchCount) {
      declaredChurchCount = Number(
        values.declaredChurchCount
      );

      if (
        values.declaredChurchCount === "" ||
        !Number.isSafeInteger(declaredChurchCount) ||
        declaredChurchCount < 0
      ) {
        setError(
          "Enter a valid number of affiliated churches."
        );
        return;
      }
    }

    const payload = {
      ...values,
      name: values.name.trim(),
      parentId: values.parentId || null,
      size: typeConfig.requiresSize
        ? values.size
        : null,
      declaredChurchCount,
      contactEmail: values.contactEmail.trim(),
      contactPhone: values.contactPhone.trim(),
    };

    setIsSubmitting(true);

    let result;

    try {
      result = isEditing
        ? await updateOrganization(
            organization.id,
            payload
          )
        : await createOrganization(payload);
    } catch (submitError) {
      console.error(
        "Error saving organisation:",
        submitError
      );

      setError(
        submitError.message ||
          "Unable to save organisation. Please try again."
      );

      setIsSubmitting(false);
      return;
    }

    setIsSubmitting(false);
    onSuccess?.(result);
  };

  return (
    <div className="surface-card overflow-hidden">
      {/* Form header */}

      <div className="flex items-start justify-between gap-4 border-b border-gray-100 p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Building2 size={21} />
          </div>

          <div>
            <h2 className="text-lg font-semibold text-gray-900">
              {isEditing
                ? "Edit Organisation"
                : "Create Organisation"}
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              {isEditing
                ? "Update the organisation's details."
                : "Register a new organisation on the platform."}
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close organisation form"
            className="rounded-lg p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50"
          >
            <X size={20} />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit}>
        <fieldset
          disabled={isSubmitting}
          className="space-y-7 p-5 sm:p-6"
        >
          {/* Organisation information */}

          <section className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-gray-900">
                Organisation Information
              </h3>

              <p className="mt-1 text-xs text-gray-500">
                Define the organisation's identity and
                classification.
              </p>
            </div>

            <FormField label="Organisation Name" required>
              <input
                type="text"
                aria-label="Organisation Name"
                value={values.name}
                onChange={(event) =>
                  handleChange("name", event.target.value)
                }
                placeholder="e.g. Tema Diocese"
                className={FIELD_CLASS}
                required
              />
            </FormField>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Denomination" required>
                <SelectField
                  aria-label="Denomination"
                  options={DENOMINATIONS}
                  value={values.denomination}
                  onChange={(event) =>
                    handleChange(
                      "denomination",
                      event.target.value
                    )
                  }
                  placeholder="Select denomination"
                  disabled={isEditing}
                  required
                />
              </FormField>

              <FormField
                label="Organisation Type"
                required
              >
                <SelectField
                  aria-label="Organisation Type"
                  options={ORGANIZATION_TYPES}
                  value={values.type}
                  onChange={(event) =>
                    handleChange(
                      "type",
                      event.target.value
                    )
                  }
                  placeholder="Select organisation type"
                  disabled={isEditing}
                  required
                />
              </FormField>
            </div>
          </section>

          {/* Geographical information */}

          <section className="space-y-4 border-t border-gray-100 pt-6">
            <div>
              <h3 className="text-sm font-semibold text-gray-900">
                Location
              </h3>

              <p className="mt-1 text-xs text-gray-500">
                Specify where the organisation operates.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label="Country"
                required={typeConfig.requiresCountry}
              >
                <SelectField
                  aria-label="Country"
                  options={COUNTRIES}
                  value={values.countryCode}
                  onChange={(event) =>
                    handleChange(
                      "countryCode",
                      event.target.value
                    )
                  }
                  placeholder="Select country"
                  required={typeConfig.requiresCountry}
                />
              </FormField>

              {values.countryCode && (
                <FormField
                  label={administrativeAreaLabel}
                  required={
                    typeConfig.requiresAdministrativeArea
                  }
                >
                  <SelectField
                    aria-label={administrativeAreaLabel}
                    options={administrativeAreas}
                    value={values.administrativeArea}
                    onChange={(event) =>
                      handleChange(
                        "administrativeArea",
                        event.target.value
                      )
                    }
                    placeholder={`Select ${administrativeAreaLabel.toLowerCase()}`}
                    required={
                      typeConfig.requiresAdministrativeArea
                    }
                  />
                </FormField>
              )}
            </div>

            {values.countryCode &&
              values.denomination &&
              (typeConfig.ecclesiasticalAreaType ||
                ecclesiasticalAreas.length > 0) && (
                <FormField
                  label={ecclesiasticalAreaLabel}
                  required={requiresEcclesiasticalArea}
                >
                  <SelectField
                    aria-label={ecclesiasticalAreaLabel}
                    options={ecclesiasticalAreas}
                    value={values.ecclesiasticalArea}
                    onChange={(event) =>
                      handleChange(
                        "ecclesiasticalArea",
                        event.target.value
                      )
                    }
                    placeholder={`Select ${ecclesiasticalAreaLabel.toLowerCase()}`}
                    required={requiresEcclesiasticalArea}
                  />
                </FormField>
              )}
          </section>

          {/* Organisation hierarchy */}

          <section className="space-y-4 border-t border-gray-100 pt-6">
            <div>
              <h3 className="text-sm font-semibold text-gray-900">
                Organisation Structure
              </h3>

              <p className="mt-1 text-xs text-gray-500">
                Define organisational relationships and
                operational size.
              </p>
            </div>

            <FormField
              label="Parent Organisation"
              description={
                isEditing
                  ? "Parent reassignment is not currently supported."
                  : "Leave blank if this is an independent organisation."
              }
            >
              <SelectField
                aria-label="Parent Organisation"
                options={parentOptions}
                value={values.parentId || ""}
                onChange={(event) =>
                  handleChange(
                    "parentId",
                    event.target.value || null
                  )
                }
                placeholder="No parent organisation"
                disabled={
                  isEditing || !values.denomination
                }
              />
            </FormField>

            {typeConfig.requiresSize && (
              <FormField
                label="Organisation Size"
                description="Used for operational and future subscription classifications."
                required
              >
                <SelectField
                  aria-label="Organisation Size"
                  options={ORGANIZATION_SIZES}
                  value={values.size}
                  onChange={(event) =>
                    handleChange(
                      "size",
                      event.target.value
                    )
                  }
                  placeholder="Select organisation size"
                  required
                />
              </FormField>
            )}

            {typeConfig.requiresChurchCount && (
              <FormField
                label="Number of Affiliated Churches"
                description="Total affiliated churches, including those not registered on the platform."
                required
              >
                <input
                  type="number"
                  aria-label="Number of Affiliated Churches"
                  min="0"
                  step="1"
                  value={values.declaredChurchCount}
                  onChange={(event) =>
                    handleChange(
                      "declaredChurchCount",
                      event.target.value
                    )
                  }
                  placeholder="Enter number of churches"
                  className={FIELD_CLASS}
                  required
                />
              </FormField>
            )}
          </section>

          {/* Contact information */}

          <section className="space-y-4 border-t border-gray-100 pt-6">
            <div>
              <h3 className="text-sm font-semibold text-gray-900">
                Contact Information
              </h3>

              <p className="mt-1 text-xs text-gray-500">
                Optional official organisation contact
                details.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Email Address">
                <input
                  type="email"
                  aria-label="Email Address"
                  value={values.contactEmail}
                  onChange={(event) =>
                    handleChange(
                      "contactEmail",
                      event.target.value
                    )
                  }
                  placeholder="office@example.com"
                  className={FIELD_CLASS}
                />
              </FormField>

              <FormField label="Phone Number">
                <input
                  type="tel"
                  aria-label="Phone Number"
                  value={values.contactPhone}
                  onChange={(event) =>
                    handleChange(
                      "contactPhone",
                      event.target.value
                    )
                  }
                  placeholder="+233"
                  className={FIELD_CLASS}
                />
              </FormField>
            </div>
          </section>

          {/* Organisation status */}

          {!isEditing && (
            <section className="space-y-4 border-t border-gray-100 pt-6">
              <FormField label="Status" required>
                <SelectField
                  aria-label="Status"
                  options={ORGANIZATION_STATUS_OPTIONS.filter(
                    (option) =>
                      option.value !==
                      ORGANIZATION_STATUS.ARCHIVED
                  )}
                  value={values.status}
                  onChange={(event) =>
                    handleChange(
                      "status",
                      event.target.value
                    )
                  }
                  required
                />
              </FormField>
            </section>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}
        </fieldset>

        {/* Form actions */}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-gray-100 bg-gray-50/50 p-5 sm:px-6">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
            >
              Cancel
            </button>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting && (
              <Loader2
                size={16}
                className="animate-spin"
              />
            )}

            {isSubmitting
              ? "Saving..."
              : isEditing
                ? "Save Changes"
                : "Create Organisation"}
          </button>
        </div>
      </form>
    </div>
  );
};

export default OrganizationForm;