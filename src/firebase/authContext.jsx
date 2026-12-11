import { auth, db } from "./firebase.js";

import {
  useState,
  useEffect,
  createContext,
  useContext,
} from "react";

import { onIdTokenChanged } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";

import {
  ROLES,
  ACCOUNT_STATUS,
  ACCESS_SCOPE,
  isValidRole,
  isPlatformOwner as validatePlatformOwner,
} from "../Lib/accessConfig";

const AuthContext = createContext(null);

// Access authentication state throughout the application

export const useAuth = () => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }

  return context;
};

export function AuthProvider({ children }) {
  const [authUser, setAuthUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  // Monitor Firebase authentication and user profile changes

  useEffect(() => {
    let unsubscribeProfile = null;
    let active = true;
    let authVersion = 0;

    const unsubscribeAuth = onIdTokenChanged(
      auth,
      (user) => {
        const currentVersion = ++authVersion;

        unsubscribeProfile?.();
        unsubscribeProfile = null;

        const isCurrent = () =>
          active && currentVersion === authVersion;

        if (!isCurrent()) return;

        setAuthUser(user);
        setUserProfile(null);
        setAuthError(null);
        setIsLoading(true);

        if (!user) {
          setIsLoading(false);
          return;
        }

        const userRef = doc(db, "users", user.uid);

        unsubscribeProfile = onSnapshot(
          userRef,
          (snapshot) => {
            if (!isCurrent()) return;

            if (!snapshot.exists()) {
              setUserProfile(null);
              setIsLoading(false);
              return;
            }

            setUserProfile(snapshot.data());
            setAuthError(null);
            setIsLoading(false);
          },
          (error) => {
            if (!isCurrent()) return;

            console.error("Error loading user profile:", error);

            setUserProfile(null);
            setAuthError(error);
            setIsLoading(false);
          }
        );
      },
      (error) => {
        if (!active) return;

        authVersion++;

        unsubscribeProfile?.();
        unsubscribeProfile = null;

        setAuthUser(null);
        setUserProfile(null);
        setAuthError(error);
        setIsLoading(false);
      }
    );

    return () => {
      active = false;
      authVersion++;

      unsubscribeAuth();
      unsubscribeProfile?.();
    };
  }, []);

  // Resolve account permissions

  const role = userProfile?.role ?? null;

  const status =
    userProfile?.status ?? ACCOUNT_STATUS.PENDING;

  const tenantId = userProfile?.tenantId ?? null;

  const organizationId =
    userProfile?.organizationId ?? null;

  const accessScope =
    userProfile?.accessScope ?? ACCESS_SCOPE.OWN;

  const isLoggedIn = Boolean(authUser);

  const isEmailVerified =
    authUser?.emailVerified === true;

  const isActiveAccount =
    status === ACCOUNT_STATUS.ACTIVE;

  // Validate the designated platform owner

  const hasValidOwnerIdentity = validatePlatformOwner(
    authUser,
    userProfile
  );

  // Validate account access and permissions

  const hasAccess = Boolean(
    authUser &&
    isEmailVerified &&
    userProfile &&
    !authError &&
    isValidRole(role) &&
    isActiveAccount &&
    userProfile.access === true &&
    (
      role !== ROLES.PLATFORM_OWNER ||
      hasValidOwnerIdentity
    )
  );

  // Resolve authorised account roles

  const isPlatformOwner =
    hasAccess &&
    role === ROLES.PLATFORM_OWNER &&
    hasValidOwnerIdentity;

  const isAdmin =
    hasAccess &&
    role === ROLES.ADMIN;

  const isAttendanceOfficer =
    hasAccess &&
    role === ROLES.ATTENDANCE;

  // Check whether the account has organisational metadata

  const hasOrganization = Boolean(
    tenantId && organizationId
  );

  // Preserve compatibility with existing components

  const currentUser = authUser
    ? {
        ...authUser,
        ...userProfile,
        uid: authUser.uid,
        email: authUser.email,
        emailVerified: authUser.emailVerified,
      }
    : null;

  // Check whether the user has an authorised role

  const hasRole = (...allowedRoles) => {
    return hasAccess && allowedRoles.includes(role);
  };

  const value = {
    // Authentication
    currentUser,
    authUser,
    userProfile,
    isLoggedIn,
    isEmailVerified,
    isLoading,
    authError,

    // Account permissions
    role,
    status,
    hasAccess,
    hasRole,
    isPlatformOwner,
    isAdmin,
    isAttendanceOfficer,

    // Organisational context
    tenantId,
    organizationId,
    accessScope,
    hasOrganization,
  };

  return (
    <AuthContext.Provider value={value}>
      {!isLoading && children}
    </AuthContext.Provider>
  );
}