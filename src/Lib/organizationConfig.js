// Supported countries and their geographical terminology

export const COUNTRIES = [
  {
    value: "GH",
    label: "Ghana",
    administrativeAreaLabel: "Region",
    administrativeAreaType: "region",
  },
];

// Administrative areas grouped by country

export const ADMINISTRATIVE_AREAS = {
  GH: [
    {
      value: "greater-accra",
      label: "Greater Accra",
    },
  ],
};

// Supported denominations

export const DENOMINATIONS = [
  {
    value: "anglican",
    label: "Anglican",
  },
];

// Ecclesiastical areas grouped by country and denomination

export const ECCLESIASTICAL_AREAS = {
  GH: {
    anglican: [
      {
        value: "tema",
        label: "Tema",
        type: "diocese",
      },
    ],
  },
};

// Supported organisation types

export const ORGANIZATION_TYPES = [
  { value: "global", label: "Global" },
  { value: "continental", label: "Continental" },
  { value: "regional", label: "Regional" },
  { value: "national", label: "National" },
  { value: "province", label: "Province" },
  { value: "diocese", label: "Diocese" },
  { value: "district", label: "District" },
  { value: "parish", label: "Parish" },
  { value: "church", label: "Church" },
  { value: "branch", label: "Branch" },
  { value: "other", label: "Other" },
];

// Organisation size classifications

export const ORGANIZATION_SIZES = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

// Organisation lifecycle statuses

export const ORGANIZATION_STATUS = Object.freeze({
  ACTIVE: "active",
  INACTIVE: "inactive",
  ARCHIVED: "archived",
});

export const ORGANIZATION_STATUS_OPTIONS = [
  {
    value: ORGANIZATION_STATUS.ACTIVE,
    label: "Active",
  },
  {
    value: ORGANIZATION_STATUS.INACTIVE,
    label: "Inactive",
  },
  {
    value: ORGANIZATION_STATUS.ARCHIVED,
    label: "Archived",
  },
];

// Default form requirements for organisation types

const DEFAULT_TYPE_CONFIG = Object.freeze({
  requiresSize: false,
  requiresChurchCount: false,
  requiresCountry: true,
  requiresAdministrativeArea: false,
  ecclesiasticalAreaType: null,
});

// Organisation-specific form requirements

export const ORGANIZATION_TYPE_CONFIG = {
  global: {
    requiresCountry: false,
  },

  continental: {
    requiresCountry: false,
  },

  regional: {},

  national: {},

  province: {},

  diocese: {
    requiresAdministrativeArea: true,
    requiresChurchCount: true,
    ecclesiasticalAreaType: "diocese",
  },

  district: {
    requiresAdministrativeArea: true,
    requiresChurchCount: true,
  },

  parish: {
    requiresAdministrativeArea: true,
    requiresSize: true,
    ecclesiasticalAreaType: "diocese",
  },

  church: {
    requiresAdministrativeArea: true,
    requiresSize: true,
  },

  branch: {
    requiresAdministrativeArea: true,
    requiresSize: true,
  },

  other: {},
};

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

export const getOrganizationTypeConfig = (type) => ({
  ...DEFAULT_TYPE_CONFIG,
  ...ORGANIZATION_TYPE_CONFIG[type],
});

export const isValidOrganizationType = (type) =>
  ORGANIZATION_TYPES.some(
    (organizationType) => organizationType.value === type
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