import { signOut } from "firebase/auth";
import { auth } from "../firebase/firebase.js";
import { Navigate } from "react-router-dom";
import { useAuth } from "../firebase/authContext";
import { ROLES, getRoleRoute } from "../Lib/accessConfig";

export default function ProtectedRoute({ children, allowedRoles = Object.values(ROLES) }) {
  const { isLoading, isLoggedIn, isEmailVerified, hasAccess, role, userProfile } = useAuth();

  if (isLoading) return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <p className="text-sm text-muted-foreground">Checking access...</p>
      </div>
    </div>
  );

  if (!isLoggedIn || !isEmailVerified) return <Navigate to="/" replace />;
  if (!hasAccess) return <Navigate to="/access-pending" replace />;
  if (!allowedRoles.includes(role)) return <Navigate to={getRoleRoute(role)} replace />;

  // The current parish dashboards still read legacy root collections.
  // Keep newly invited users out until their scoped workspace is ready.
  if ([ROLES.ADMIN, ROLES.ATTENDANCE].includes(role) && userProfile?.legacyAccess !== true) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="max-w-md rounded-xl border bg-card p-6 text-center">
          <h1 className="text-xl font-semibold">Your account is active</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Your organisation workspace is not available yet. Your account has been activated successfully.
          </p>
          <button
            type="button"
            className="mt-6 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground"
            onClick={() => signOut(auth)}
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return children;
}