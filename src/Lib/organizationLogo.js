// Resolve branding from the authorised directory without changing stored logos.
export function resolveOrganizationLogo(organization, organizationMap) {
  let source = organization;
  const visited = new Set();
  while (source && !visited.has(source.id)) {
    visited.add(source.id);
    if (typeof source.logoUrl === "string" && source.logoUrl.trim()) return source;
    const parent = organizationMap.get(source.parentId);
    source = parent && parent.tenantId === organization.tenantId &&
      parent.status === "active" ? parent : null;
  }
  return null;
}
