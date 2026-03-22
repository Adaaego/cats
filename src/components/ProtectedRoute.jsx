import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "../firebase/firebase";

const ProtectedRoute = ({ children, allowedRoles = [] }) => {
  const [state, setState] = useState({
    loading: true,
    isAllowed: false,
    redirectTo: "/",
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setState({
          loading: false,
          isAllowed: false,
          redirectTo: "/",
        });
        return;
      }

      const userSnap = await getDoc(doc(db, "users", user.uid));
      const data = userSnap.exists() ? userSnap.data() : {};
      const hasAccess = data?.access === true || data?.access === "true";
      const role = data?.role || "member";

      if (!hasAccess) {
        setState({
          loading: false,
          isAllowed: false,
          redirectTo: "/access-pending",
        });
        return;
      }

      if (allowedRoles.length > 0 && !allowedRoles.includes(role)) {
        const redirectTo = role === "attendance" ? "/attendance" : "/dashboard";

        setState({
          loading: false,
          isAllowed: false,
          redirectTo,
        });
        return;
      }

      setState({
        loading: false,
        isAllowed: true,
        redirectTo: "",
      });
    });

    return () => unsubscribe();
  }, [allowedRoles]);

  if (state.loading) return null;

  if (!state.isAllowed) {
    return <Navigate to={state.redirectTo} replace />;
  }

  return children;
};

export default ProtectedRoute;