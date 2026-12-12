import { auth, db } from "./firebase.js";
import { useState, useEffect, useRef, createContext, useContext } from "react";
import { onIdTokenChanged, getIdTokenResult } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { ROLES, ACCOUNT_STATUS, ACCESS_SCOPE, isValidRole, isPlatformOwner as validatePlatformOwner } from "../Lib/accessConfig";
const AuthContext = createContext(null);
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider.");
  return context;
};
export function AuthProvider({ children }) {
  const initialized = useRef(false);
  const [state, setState] = useState({ authUser: null, userProfile: null, isLoading: true, authError: null, verified: false });
  useEffect(() => {
    let version = 0;
    let stopProfile;
    const stop = onIdTokenChanged(auth, async (user) => {
      const v = ++version;
      stopProfile?.();
      setState({ authUser: user, userProfile: null, isLoading: !!user, authError: null, verified: false });
      if (!user) return;
      try {
        const token = await getIdTokenResult(user);
        if (v !== version) return;
        const verified = token.claims.email_verified === true && user.emailVerified === true;
        stopProfile = onSnapshot(doc(db, "users", user.uid), (snapshot) => {
          if (v === version) setState({ authUser: user, userProfile: snapshot.data() ?? null, isLoading: false, authError: null, verified });
        }, (authError) => {
          if (v === version) setState({ authUser: user, userProfile: null, isLoading: false, authError, verified: false });
        });
      } catch (authError) {
        if (v === version) setState({ authUser: user, userProfile: null, isLoading: false, authError, verified: false });
      }
    }, (authError) => {
      version++; stopProfile?.();
      setState({ authUser: null, userProfile: null, isLoading: false, authError, verified: false });
    });
    return () => { version++; stop(); stopProfile?.(); };
  }, []);
  const { authUser, userProfile, isLoading, authError, verified } = state;
  if (!isLoading) initialized.current = true;
  const role = userProfile?.role ?? null;
  const status = userProfile?.status ?? ACCOUNT_STATUS.PENDING;
  const tenantId = userProfile?.tenantId ?? null;
  const organizationId = userProfile?.organizationId ?? null;
  const accessScope = userProfile?.accessScope ?? ACCESS_SCOPE.OWN;
  const hasAccess = Boolean(!isLoading && authUser && verified && !authError && isValidRole(role) && status === ACCOUNT_STATUS.ACTIVE && userProfile?.access === true && (role !== ROLES.PLATFORM_OWNER || validatePlatformOwner(authUser, userProfile)));
  const currentUser = authUser ? { ...authUser, ...userProfile, uid: authUser.uid, email: authUser.email, emailVerified: verified } : null;
  return <AuthContext.Provider value={{ currentUser, authUser, userProfile, isLoading, authError, isLoggedIn: !!authUser, isEmailVerified: verified, role, status, hasAccess, hasRole: (...roles) => hasAccess && roles.includes(role), isPlatformOwner: hasAccess && role === ROLES.PLATFORM_OWNER, isAdmin: hasAccess && role === ROLES.ADMIN, isAttendanceOfficer: hasAccess && role === ROLES.ATTENDANCE, isDataEntryOfficer: hasAccess && role === ROLES.DATA_ENTRY, tenantId, organizationId, accessScope, accessLevel: userProfile?.accessLevel ?? null, hasOrganization: !!(tenantId && organizationId) }}>{initialized.current && children}</AuthContext.Provider>;
}
