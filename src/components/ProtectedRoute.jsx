import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { onIdTokenChanged, getIdTokenResult } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";

import { auth, db } from "../firebase/firebase";

import {
  ROLES,
  ROLE_ROUTES,
  ACCOUNT_STATUS,
  isValidRole,
} from "../Lib/accessConfig";

const DEFAULT_ROLES = Object.values(ROLES);

const INITIAL_STATE = {
  loading: true,
  isAllowed: false,
  redirectTo: "/",
};

const ProtectedRoute = ({
  children,
  allowedRoles = DEFAULT_ROLES,
}) => {
  const [state, setState] = useState(INITIAL_STATE);

  const rolesKey = allowedRoles.join(",");

  useEffect(() => {
    let unsubscribeProfile = null;
    let active = true;
    let authVersion = 0;

    // Deny access and redirect the user

    const denyAccess = (redirectTo = "/") => {
      if (!active) return;

      setState({
        loading: false,
        isAllowed: false,
        redirectTo,
      });
    };

    // Monitor authentication and custom claim changes

    const unsubscribeAuth = onIdTokenChanged(
      auth,
      async (user) => {
        const currentVersion = ++authVersion;

        unsubscribeProfile?.();
        unsubscribeProfile = null;

        const isCurrent = () =>
          active && currentVersion === authVersion;

        if (!isCurrent()) return;

        setState(INITIAL_STATE);

        // Require an authenticated and verified user

        if (!user || !user.emailVerified) {
          denyAccess("/");
          return;
        }

        try {
          // Retrieve trusted Firebase Authentication claims

          const tokenResult = await getIdTokenResult(user);

          if (!isCurrent()) return;

          if (tokenResult.claims.email_verified !== true) {
            denyAccess("/");
            return;
          }

          const hasPlatformOwnerClaim =
            tokenResult.claims.platform_owner === true;

          // Monitor the user's Firestore profile

          const userRef = doc(db, "users", user.uid);

          unsubscribeProfile = onSnapshot(
            userRef,
            (snapshot) => {
              if (!isCurrent()) return;

              if (!snapshot.exists()) {
                denyAccess("/access-pending");
                return;
              }

              const profile = snapshot.data();

              const role = profile.role;

              const hasAccess = profile.access === true;

              const isActive =
                profile.status === ACCOUNT_STATUS.ACTIVE;

              // Require an active account and supported role

              if (
                !hasAccess ||
                !isActive ||
                !isValidRole(role)
              ) {
                denyAccess("/access-pending");
                return;
              }

              // Platform Owner requires both the Firestore role
              // and a trusted Firebase Authentication claim

              if (
                role === ROLES.PLATFORM_OWNER &&
                !hasPlatformOwnerClaim
              ) {
                denyAccess("/access-pending");
                return;
              }

              // Redirect users to their assigned dashboard

              if (!rolesKey.split(",").includes(role)) {
                denyAccess(ROLE_ROUTES[role]);
                return;
              }

              // Grant access to the requested dashboard

              setState({
                loading: false,
                isAllowed: true,
                redirectTo: "",
              });
            },
            (error) => {
              if (!isCurrent()) return;

              console.error(
                "Error checking user permissions:",
                error
              );

              denyAccess("/access-pending");
            }
          );
        } catch (error) {
          if (!isCurrent()) return;

          console.error(
            "Error checking authentication claims:",
            error
          );

          denyAccess("/access-pending");
        }
      }
    );

    // Clean up authentication and profile listeners

    return () => {
      active = false;
      authVersion++;

      unsubscribeAuth();
      unsubscribeProfile?.();
    };
  }, [rolesKey]);

  // Display loading state while permissions are checked

  if (state.loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />

          <p className="text-sm text-muted-foreground">
            Checking access...
          </p>
        </div>
      </div>
    );
  }

  // Redirect unauthorized users

  if (!state.isAllowed) {
    return (
      <Navigate
        to={state.redirectTo}
        replace
      />
    );
  }

  return children;
};

export default ProtectedRoute;