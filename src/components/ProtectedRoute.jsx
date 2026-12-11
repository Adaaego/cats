import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "../firebase/firebase";

// Default dashboard for each supported role
const ROLE_ROUTES = {
  platform_owner: "/platform",
  admin: "/dashboard",
  attendance: "/attendance",
};

const DEFAULT_ROLES = ["platform_owner", "admin", "attendance"];

const ProtectedRoute = ({
  children,
  allowedRoles = DEFAULT_ROLES,
}) => {
  const [state, setState] = useState({
    loading: true,
    isAllowed: false,
    redirectTo: "/",
  });

  const rolesKey = allowedRoles.join(",");

  useEffect(() => {
    let unsubscribeProfile = null;
    let active = true;

    const denyAccess = (redirectTo = "/") => {
      if (!active) return;

      setState({
        loading: false,
        isAllowed: false,
        redirectTo,
      });
    };

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      unsubscribeProfile?.();
      unsubscribeProfile = null;

      if (!active) return;

      setState({
        loading: true,
        isAllowed: false,
        redirectTo: "/",
      });

      if (!user || !user.emailVerified) {
        denyAccess("/");
        return;
      }

      // Monitor the user profile for permission changes
      const userRef = doc(db, "users", user.uid);

      unsubscribeProfile = onSnapshot(
        userRef,
        (snapshot) => {
          if (!active) return;

          if (!snapshot.exists()) {
            denyAccess("/access-pending");
            return;
          }

          const data = snapshot.data();

          const hasAccess =
            data.access === true || data.access === "true";

          const role = data.role;
          const status = data.status;

          const isRestricted = [
            "suspended",
            "disabled",
            "inactive",
            "revoked",
          ].includes(status);

          if (!hasAccess || isRestricted) {
            denyAccess("/access-pending");
            return;
          }

          // Reject unsupported roles
          if (!Object.hasOwn(ROLE_ROUTES, role)) {
            denyAccess("/access-pending");
            return;
          }

          // Redirect users to their assigned dashboard
          if (!rolesKey.split(",").includes(role)) {
            denyAccess(ROLE_ROUTES[role]);
            return;
          }

          setState({
            loading: false,
            isAllowed: true,
            redirectTo: "",
          });
        },
        (error) => {
          console.error("Error checking user permissions:", error);
          denyAccess("/access-pending");
        }
      );
    });

    return () => {
      active = false;
      unsubscribeAuth();
      unsubscribeProfile?.();
    };
  }, [rolesKey]);

  if (state.loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />

          <p className="text-sm text-muted-foreground">
            Checking access...
          </p>
        </div>
      </div>
    );
  }

  if (!state.isAllowed) {
    return <Navigate to={state.redirectTo} replace />;
  }

  return children;
};

export default ProtectedRoute;