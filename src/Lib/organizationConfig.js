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