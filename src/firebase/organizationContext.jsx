import { createContext, useContext, useEffect, useState } from "react";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "./firebase.js";
import { useAuth } from "./authContext";
import { ROLES, ACCESS_SCOPE } from "../Lib/accessConfig";
import { getWorkspaceType, getPermissions, WORKSPACE_TYPES } from "../Lib/permissions";

const OrganizationContext = createContext(null);

export function useOrganization() {
  const context = useContext(OrganizationContext);
  if (!context) throw new Error("useOrganization requires an OrganizationProvider.");
  return context;
}

// The provider must sit inside AuthProvider so subscriptions use the
// authenticated account assignment rather than a route or form value.
export function OrganizationProvider({ children }) {
  const auth = useAuth();
  const { hasAccess, authUser, tenantId, organizationId, role, accessLevel, accessScope } = auth;
  const uid = authUser?.uid;
  const membershipId = auth.userProfile?.membershipId;
  const scoped = Boolean(hasAccess && uid && tenantId && organizationId && role !== ROLES.PLATFORM_OWNER);
  const key = scoped ? JSON.stringify([uid, tenantId, organizationId, role, accessLevel, accessScope, membershipId]) : null;
  const [state, setState] = useState(null);

  useEffect(() => {
    if (!key) return;
    let active = true;
    let organization = null;
    let membership = null;
    let orgReady = false;
    let memberReady = false;
    let failed = false;
    const publish = () => {
      if (active && !failed) setState({ key, organization, membership, ready: orgReady && memberReady, error: null });
    };
    const fail = (error) => {
      failed = true;
      if (active) setState({ key, organization: null, membership: null, ready: true, error });
    };
    const stopOrg = onSnapshot(doc(db, "organizations", organizationId), { includeMetadataChanges: true }, (snapshot) => {
      organization = !snapshot.metadata.fromCache && snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } : null;
      orgReady = !snapshot.metadata.fromCache;
      publish();
    }, fail);
    const stopMember = onSnapshot(query(collection(db, "memberships"), where("userId", "==", uid)), { includeMetadataChanges: true }, (snapshot) => {
      // Match the server-managed membership pointer used by the rules.
      const matches = snapshot.docs.filter((item) => item.id === membershipId && item.data().organizationId === organizationId);
      membership = !snapshot.metadata.fromCache && matches.length === 1 ? matches[0].data() : null;
      memberReady = !snapshot.metadata.fromCache;
      publish();
    }, fail);
    return () => {
      active = false;
      try { stopOrg(); } finally { stopMember(); }
    };
  }, [key, uid, organizationId, membershipId]);

  const current = key && state?.key === key ? state : null;
  const organization = current?.organization ?? null;
  const membership = current?.membership ?? null;
  const workspaceType = auth.isPlatformOwner ? WORKSPACE_TYPES.PLATFORM : getWorkspaceType(organization?.type);
  const validScope = workspaceType === WORKSPACE_TYPES.MONITORING ? accessScope === ACCESS_SCOPE.SUBTREE && role === ROLES.ADMIN : workspaceType === WORKSPACE_TYPES.OPERATIONAL && accessScope === ACCESS_SCOPE.OWN;
  const authorized = Boolean(scoped && current?.ready && !current.error && organization?.status === "active" && organization.tenantId === tenantId && membership?.status === "active" && membership.userId === uid && membership.tenantId === tenantId && membership.organizationId === organizationId && membership.role === role && membership.accessLevel === accessLevel && membership.accessScope === accessScope && validScope);
  const permissions = authorized ? getPermissions({ role, accessLevel, workspaceType, accessScope }) : [];
  const [branding, setBranding] = useState(null);
  useEffect(() => {
    if (!authorized || organization?.logoUrl) return;
    let active = true;
    // Branding failures must not block an otherwise authorised dashboard.
    httpsCallable(functions, "resolveWorkspaceLogo")().then(({data}) => {
      if (active) setBranding({key, ...data});
    }).catch(error => console.warn("Unable to resolve inherited logo:", error));
    return () => { active = false; };
  }, [authorized, key, organization?.logoUrl, organization?.parentId]);
  const logoUrl = authorized ? organization?.logoUrl || (branding?.key === key ? branding.logoUrl : null) : null;
  const value = { logoUrl, organization: authorized ? organization : null, workspaceType: authorized || auth.isPlatformOwner ? workspaceType : null, tenantId: authorized ? tenantId : null, organizationId: authorized ? organizationId : null, isLoading: Boolean(auth.isLoading || (scoped && !current?.ready)), error: current?.error ?? null, authorized, permissions, can: (permission) => permissions.includes(permission) };
  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}
