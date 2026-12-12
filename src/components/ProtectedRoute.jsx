import { Navigate } from "react-router-dom";

import { useAuth } from "../firebase/authContext";
import { ROLES, getRoleRoute } from "../Lib/accessConfig";

export default function ProtectedRoute({
  children,
  allowedRoles = Object.values(ROLES),
}) {
  const {
    isLoading,
    isLoggedIn,
    isEmailVerified,
    hasAccess,
    role,
  } = useAuth();

  // Display loading state while permissions are checked

  if (isLoading) {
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

  // Require an authenticated and verified user

  if (!isLoggedIn || !isEmailVerified) {
    return <Navigate to="/" replace />;
  }

  // Require an active account with valid permissions

  if (!hasAccess) {
    return <Navigate to="/access-pending" replace />;
  }

  // Redirect users to their assigned dashboard

  if (!allowedRoles.includes(role)) {
    return (
      <Navigate
        to={getRoleRoute(role)}
        replace
      />
    );
  }

  // Grant access to the requested page

  return children;
}