import config from "../../functions/config/organizationConfig.json";

// Shared organisation configuration

export const {
  COUNTRIES,
  ADMINISTRATIVE_AREAS,
  DENOMINATIONS,
  DENOMINATION_CONFIG,
  ECCLESIASTICAL_AREAS,
  ORGANIZATION_TYPES,
  ORGANIZATION_SIZES,
  ORGANIZATION_STATUS_OPTIONS,
  ORGANIZATION_TYPE_CONFIG,
  ORGANIZATION_HIERARCHY,
  DENOMINATION_HIERARCHY,
} = config;

export const ORGANIZATION_STATUS = Object.freeze(
  config.ORGANIZATION_STATUS
);

const DEFAULT_TYPE_CONFIG = Object.freeze(
  config.DEFAULT_TYPE_CONFIG
);

// Default values for organisation creation

export const DEFAULT_ORGANIZATION_VALUES = Object.freeze({
  name: "",
  denomination: "",
  type: "",
  countryCode: "",
  administrativeArea: "",
  ecclesiasticalArea: "",
  parentId: null,
  size: "",
  declaredChurchCount: "",
  contactEmail: "",
  contactPhone: "",
  status: ORGANIZATION_STATUS.ACTIVE,
});

// Country helpers

export const getCountry = (countryCode) =>
  COUNTRIES.find(
    (country) => country.value === countryCode
  ) ?? null;

export const getCountryLabel = (countryCode) =>
  getCountry(countryCode)?.label ?? countryCode ?? "";

export const getAdministrativeAreaLabel = (countryCode) =>
  getCountry(countryCode)?.administrativeAreaLabel ??
  "Administrative Area";

export const getAdministrativeAreaType = (countryCode) =>
  getCountry(countryCode)?.administrativeAreaType ?? null;

export const getAdministrativeAreas = (countryCode) =>
  ADMINISTRATIVE_AREAS[countryCode] ?? [];

export const getAdministrativeAreaName = (
  countryCode,
  areaValue
) =>
  getAdministrativeAreas(countryCode).find(
    (area) => area.value === areaValue
  )?.label ?? areaValue ?? "";

// Denomination helpers

export const getDenominationLabel = (value) =>
  DENOMINATIONS.find(
    (denomination) => denomination.value === value
  )?.label ?? value ?? "";

// Ecclesiastical area helpers

export const getEcclesiasticalAreas = (
  countryCode,
  denomination,
  type = null
) => {
  const areas =
    ECCLESIASTICAL_AREAS[countryCode]?.[denomination] ?? [];

  return type
    ? areas.filter((area) => area.type === type)
    : areas;
};

export const getEcclesiasticalAreaLabel = (
  countryCode,
  denomination,
  areaValue
) =>
  getEcclesiasticalAreas(countryCode, denomination).find(
    (area) => area.value === areaValue
  )?.label ?? areaValue ?? "";

// Organisation type helpers

export const getOrganizationTypeLabel = (type) =>
  ORGANIZATION_TYPES.find(
    (organizationType) => organizationType.value === type
  )?.label ?? type ?? "";

// Merge default, organisation and denomination requirements

export const getOrganizationTypeConfig = (
  type,
  denomination
) => ({
  ...DEFAULT_TYPE_CONFIG,
  ...ORGANIZATION_TYPE_CONFIG[type],
  ...DENOMINATION_CONFIG[denomination]?.[type],
});

export const isValidOrganizationType = (type) =>
  ORGANIZATION_TYPES.some(
    (organizationType) => organizationType.value === type
  );

// Organisation hierarchy helpers

// Denomination-specific hierarchy rules take precedence.

export const getAllowedChildTypes = (
  parentType,
  denomination
) => {
  if (!isValidOrganizationType(parentType)) return [];

  const allowedTypes =
    DENOMINATION_HIERARCHY?.[denomination]?.[parentType] ??
    ORGANIZATION_HIERARCHY?.[parentType] ??
    [];

  return allowedTypes.filter(isValidOrganizationType);
};

// Return child type options for form controls.

export const getChildOrganizationTypeOptions = (
  parentType,
  denomination
) => {
  const allowedTypes = getAllowedChildTypes(
    parentType,
    denomination
  );

  return ORGANIZATION_TYPES.filter((type) =>
    allowedTypes.includes(type.value)
  );
};

// Check whether a parent can contain a specific child type.

export const isValidChildOrganizationType = (
  parentType,
  childType,
  denomination
) =>
  getAllowedChildTypes(
    parentType,
    denomination
  ).includes(childType);

// Check whether an organisation can register affiliates.

export const canHaveChildOrganizations = (organization) => {
  if (!organization) return false;

  return (
    getAllowedChildTypes(
      organization.type,
      organization.denomination
    ).length > 0
  );
};

// Check whether an organisation can currently add affiliates.

export const canAddChildOrganization = (organization) =>
  organization?.status === ORGANIZATION_STATUS.ACTIVE &&
  canHaveChildOrganizations(organization);

// Check whether two organisations can form a relationship.

export const isValidOrganizationRelationship = (
  parent,
  child
) => {
  if (!parent || !child) return false;

  if (
    parent.id &&
    child.id &&
    parent.id === child.id
  ) {
    return false;
  }

  if (
    child.id &&
    parent.ancestorIds?.includes(child.id)
  ) {
    return false;
  }

  if (parent.denomination !== child.denomination) {
    return false;
  }

  return isValidChildOrganizationType(
    parent.type,
    child.type,
    parent.denomination
  );
};

// Organisation inheritance helpers

// Identify information already defined by the parent.

export const getInheritedOrganizationFields = (parent) => {
  if (!parent) return {};

  const fields = {
    denomination: parent.denomination,
    countryCode: parent.countryCode,
    administrativeArea: parent.administrativeArea,
    ecclesiasticalArea: parent.ecclesiasticalArea,
  };

  return Object.fromEntries(
    Object.entries(fields).filter(
      ([, value]) =>
        typeof value === "string" && value.trim() !== ""
    )
  );
};

// Prepare default values for child organisation creation.

export const getChildOrganizationDefaults = (parent) => {
  if (!parent?.id) {
    return { ...DEFAULT_ORGANIZATION_VALUES };
  }

  return {
    ...DEFAULT_ORGANIZATION_VALUES,
    ...getInheritedOrganizationFields(parent),
    parentId: parent.id,
  };
};

// Check whether a field is inherited from the parent.

export const isInheritedOrganizationField = (
  parent,
  field
) =>
  Object.hasOwn(
    getInheritedOrganizationFields(parent),
    field
  );

// Organisation size helpers

export const getOrganizationSizeLabel = (size) =>
  ORGANIZATION_SIZES.find(
    (organizationSize) => organizationSize.value === size
  )?.label ?? size ?? "";

export const isValidOrganizationSize = (size) =>
  ORGANIZATION_SIZES.some(
    (organizationSize) => organizationSize.value === size
  );

// Organisation status helpers

export const getOrganizationStatusLabel = (status) =>
  ORGANIZATION_STATUS_OPTIONS.find(
    (option) => option.value === status
  )?.label ?? status ?? "";

export const isValidOrganizationStatus = (status) =>
  Object.values(ORGANIZATION_STATUS).includes(status);