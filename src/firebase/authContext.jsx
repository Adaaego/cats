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
    let session = 0;
    let uid = null;
    let stopProfile;
    let profile = null;
    let profileReady = false;
    let verified = false;
    let tokenReady = false;
    let currentUser = null;
    let disposed = false;

    // Keep one profile listener per signed-in user. A routine token refresh
    // should not tear down the dashboard and all of its live subscriptions.
    function clearProfile() {
      session++;
      const unsubscribe = stopProfile;
      stopProfile = undefined;
      profile = null;
      profileReady = false;
      unsubscribe?.();
    }

    function publish() {
      if (disposed || !tokenReady || !profileReady) return;
      setState({ authUser: currentUser, userProfile: profile,
        isLoading: false, authError: null, verified });
    }

    function fail(authError) {
      clearProfile();
      tokenReady = false;
      verified = false;
      setState({ authUser: currentUser, userProfile: null,
        isLoading: false, authError, verified: false });
    }

    const stop = onIdTokenChanged(auth, async (user) => {
      if (disposed) return;
      const v = ++version;
      const nextUid = user?.uid ?? null;
      const changed = nextUid !== uid;
      currentUser = user;
      if (changed || !user) {
        clearProfile();
        uid = nextUid;
        verified = false;
        tokenReady = false;
        // Never carry a previous account's profile into a new session.
        setState({ authUser: user, userProfile: null,
          isLoading: !!user, authError: null, verified: false });
      }
      if (!user) return;
      try {
        const token = await getIdTokenResult(user);
        if (disposed || v !== version) return;
        verified = token.claims.email_verified === true && user.emailVerified === true;
        tokenReady = true;
        if (!verified) {
          clearProfile();
          setState({ authUser: user, userProfile: null,
            isLoading: false, authError: null, verified: false });
          return;
        }
        if (stopProfile) {
          publish();
          return;
        }
        const activeSession = session;
        stopProfile = onSnapshot(doc(db, "users", user.uid),
          { includeMetadataChanges: true }, (snapshot) => {
            if (disposed || activeSession !== session) return;
            // Wait for server confirmation before granting a new session access.
            if (snapshot.metadata.fromCache) return;
            profile = snapshot.data() ?? null;
            profileReady = true;
            publish();
          }, (error) => {
            if (!disposed && activeSession === session) fail(error);
          });
      } catch (error) {
        if (!disposed && v === version) fail(error);
      }
    }, (error) => {
      if (disposed) return;
      version++;
      currentUser = null;
      uid = null;
      fail(error);
    });
    return () => {
      disposed = true;
      version++;
      try { stop(); } finally { clearProfile(); }
    };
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
