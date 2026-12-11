import { auth, db } from "./firebase.js";

import {
  useState,
  useEffect,
  createContext,
  useContext,
} from "react";

import { onAuthStateChanged } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";

import {
  ROLES,
  ACCOUNT_STATUS,
  ACCESS_SCOPE,
  isValidRole,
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

    const unsubscribeAuth = onAuthStateChanged(
      auth,
      (user) => {
        unsubscribeProfile?.();
        unsubscribeProfile = null;

        if (!active) return;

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
            if (!active) return;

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
            if (!active) return;

            console.error("Error loading user profile:", error);

            setUserProfile(null);
            setAuthError(error);
            setIsLoading(false);
          }
        );
      },
      (error) => {
        if (!active) return;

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

  const isPlatformOwner =
    role === ROLES.PLATFORM_OWNER;

  const isAdmin =
    role === ROLES.ADMIN;

  const isAttendanceOfficer =
    role === ROLES.ATTENDANCE;

  // Temporarily support existing user profiles

  const isActiveAccount =
    status === ACCOUNT_STATUS.ACTIVE ||
    status === "offline";

  const hasAccess = Boolean(
    authUser &&
    isEmailVerified &&
    userProfile &&
    !authError &&
    isValidRole(role) &&
    isActiveAccount &&
    (
      userProfile.access === true ||
      userProfile.access === "true"
    )
  );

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